import { z } from "zod";
import { queryDatabase } from "../../db/client";
import { createCatalogThemeResponse, isAiProviderConfigured } from "../ai/provider";
import { extractCatalogPreview, mergeStoredAiPreview } from "./catalog-preview";

const responseSchema = z.object({ principalTheme: z.string().max(50).nullable() }).strict();
let active = false;

export async function enrichCatalogPreview(documentId: string) {
  // A paid provider call is initiated only by an explicit admin action or a bounded maintenance command.
  if (active) return { kind: "busy" as const };
  active = true;
  try {
    const result = await queryDatabase<{ extracted_text: string | null; metadata_json: unknown }>(
      "SELECT extracted_text, metadata_json FROM raw_laud_documents WHERE id = $1 AND extraction_status = 'done'",
      [documentId]
    );
    const row = result.rows[0];
    if (!row) return { kind: "not_found" as const };
    const preview = mergeStoredAiPreview(extractCatalogPreview(row.extracted_text ?? ""), row.metadata_json);
    if (preview.aiReviewed) return { kind: "success" as const, preview, reused: true };
    if (!preview.themes.length) return { kind: "no_candidates" as const, preview };
    if (!isAiProviderConfigured()) return { kind: "no_key" as const };
    let choice: string | null;
    try {
      const response = responseSchema.parse(await createCatalogThemeResponse(preview.themes.map(({ id, page }) => ({ id, page }))));
      choice = response.principalTheme;
      // Even a syntactically valid response cannot introduce new, ungrounded content.
      if (choice !== null && !preview.themes.some((theme) => theme.id === choice)) throw new Error("Unsupported theme");
    } catch {
      return { kind: "provider_failed" as const };
    }
    const reviewed = { ...preview, aiReviewed: true, aiTheme: choice };
    const saved = await queryDatabase(
      `UPDATE raw_laud_documents
         SET metadata_json = COALESCE(metadata_json, '{}'::jsonb) || jsonb_build_object('catalogPreview', $2::jsonb),
             updated_at = NOW()
       WHERE id = $1 AND extraction_status = 'done' AND extracted_text IS NOT DISTINCT FROM $3
         AND NOT (COALESCE(metadata_json->'catalogPreview'->>'sourceHash', '') = $4
           AND COALESCE(metadata_json->'catalogPreview'->>'aiReviewed', '') = 'true')`,
      [documentId, JSON.stringify(reviewed), row.extracted_text, preview.sourceHash]
    );
    if (saved.rowCount !== 1) return { kind: "changed" as const };
    return { kind: "success" as const, preview: reviewed, reused: false };
  } finally {
    active = false;
  }
}
