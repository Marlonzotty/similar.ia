import { z } from "zod";
import { extractCatalogPreview } from "./catalog-preview";
import type { ExtractedPage, TextChunk } from "./repository";

export const RECOVERY_VERSION = "docling-2.159.2-por-eng-v1";
const pageSchema = z.object({
  pageNumber: z.number().int().positive(),
  text: z.string().max(500_000),
  characterCount: z.number().int().nonnegative(),
  alphanumericRatio: z.number().min(0).max(1),
  qualityStatus: z.enum(["textual", "sparse", "empty", "low_quality"])
}).strict();

export function parseRecoveryPages(jsonl: string): ExtractedPage[] {
  const pages = jsonl.trim().split(/\r?\n/u).filter(Boolean).map(line => pageSchema.parse(JSON.parse(line)));
  if (!pages.length || pages.some((p, i) => p.pageNumber !== i + 1 || p.text.includes("\0"))) {
    throw new Error("Invalid page sequence");
  }
  // Do not trust counts or blank page claims emitted by the subprocess.
  return pages.map(p => {
    const plain = p.text.replace(/\s+/gu, " ").trim();
    const count = Array.from(plain).length;
    const ratio = Array.from(plain).filter(c => /[\p{L}\p{N}]/u.test(c)).length / Math.max(count, 1);
    return { ...p, characterCount: count, alphanumericRatio: ratio,
      qualityStatus: count === 0 ? "empty" : count < 120 ? "sparse" : ratio < 0.35 ? "low_quality" : "textual" };
  });
}

export function joinRecoveryPages(pages: ExtractedPage[]) {
  return pages.map(p => `--- Página ${p.pageNumber} ---\n${p.text}`).join("\n\n");
}

export function recoveryChunks(pages: ExtractedPage[]): TextChunk[] {
  const chunks: TextChunk[] = [];
  for (const page of pages) {
    for (let offset = 0; offset < page.text.length; offset += 11_900) {
      const text = page.text.slice(offset, offset + 11_900).trim();
      if (text) chunks.push({ index: chunks.length, pageStart: page.pageNumber, pageEnd: page.pageNumber, text });
    }
  }
  return chunks;
}

export function assessRecovery(pages: ExtractedPage[], existing: {
  pageCount: number | null;
  text: string | null;
  oldPages: { pageNumber: number; text: string }[];
}) {
  if (existing.pageCount && pages.length !== existing.pageCount) return { accept: false, reason: "page_count_mismatch" } as const;
  const newText = joinRecoveryPages(pages);
  const useful = pages.reduce((n, p) => n + p.characterCount, 0);
  const oldText = existing.text ?? "";
  const priorExtracted = oldText.replace(/^--- P[áa]gina \d+ ---$/gmu, "").replace(/\s+/gu, " ").trim();
  if (useful < 80 || !pages.some(p => p.qualityStatus === "textual" || (p.characterCount >= 80 && p.alphanumericRatio >= 0.35))) {
    return { accept: false, reason: "insufficient_text" } as const;
  }
  if (useful < priorExtracted.length * 0.85) return { accept: false, reason: "text_regression" } as const;
  for (const old of existing.oldPages) {
    const current = pages[old.pageNumber - 1];
    const oldChars = old.text.replace(/\s+/gu, " ").trim().length;
    if (!current || (oldChars >= 120 && current.characterCount < oldChars * 0.75)) {
      return { accept: false, reason: "page_regression" } as const;
    }
  }
  const preview = extractCatalogPreview(newText);
  const oldPreview = extractCatalogPreview(oldText);
  const fields = ["cboCode", "cnaeCode", "stateCode", "jobTitle", "thesisType", "documentYear"] as const;
  if (fields.some(field => {
    const value = oldPreview[field];
    return value !== "Não informado" && value !== 0 && preview[field] !== value;
  }) || oldPreview.conflicts.some(field => !preview.conflicts.includes(field))) {
    return { accept: false, reason: "evidence_regression" } as const;
  }
  const notes: string[] = [];
  const weak = pages.filter(p => p.qualityStatus !== "textual").length;
  if (weak) notes.push(`${weak} página(s) com texto esparso, vazio ou de baixa qualidade; conferir original.`);
  return { accept: true, text: newText, preview, useful, notes, qualityStatus: notes.length ? "needs_review" : "passed" } as const;
}
