import test from "node:test";
import assert from "node:assert/strict";
import { canTransitionReport, type Report } from "@similiaria/domain";
import { clientVisibleReport, importedEditorialMetadataReady } from "./public-projection";
import { extractCatalogPreview } from "../ingestion/catalog-preview";

function buildBaseReport(): Report {
  return {
    id: "report-test",
    title: "Laudo teste",
    jobTitle: "Auxiliar",
    cboCode: "1111-11",
    cnaeCode: "11.11-1-11",
    stateCode: "SP",
    regionCode: "sudeste",
    workActivity: "Atividade em ambiente com exposicao ocupacional.",
    documentYear: 2024,
    documentType: "laudo",
    thesisType: "insalubridade",
    sourceName: "Base teste",
    technicalSummary: "Resumo tecnico.",
    conclusionText: "Conclusao tecnica.",
    harmfulAgentIds: ["noise"],
    status: "approved",
    isSensitive: false,
    hasPersonalData: false,
    anonymizationStatus: "sanitized",
    createdBy: "seed-admin",
    reviewedBy: "seed-reviewer",
    publishedAt: null,
    archivedAt: null,
    reviewNote: null,
    qualityScore: 9,
    qualityNotes: null,
    file: {
      uploaded: true,
      malwareScanStatus: "clean",
      id: "file-1",
      originalFilename: "teste.pdf",
      mimeType: "application/pdf",
      sizeBytes: 1024
    },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
}

test("canTransitionReport blocks publish for reviewer", () => {
  const result = canTransitionReport(buildBaseReport(), "publish", "reviewer");

  assert.equal(result.ok, false);
  assert.match(result.reason, /Only admin can publish/i);
});

test("canTransitionReport blocks publish when anonymization is pending", () => {
  const report = {
    ...buildBaseReport(),
    anonymizationStatus: "pending" as const
  };

  const result = canTransitionReport(report, "publish", "admin");

  assert.equal(result.ok, false);
  assert.match(result.reason, /sanitized reports/i);
});

test("canTransitionReport allows publish when report is eligible", () => {
  const result = canTransitionReport({ ...buildBaseReport(), creditCost: 2 }, "publish", "admin");

  assert.deepEqual(result, { ok: true });
});

test("canTransitionReport blocks publish when credit cost is missing", () => {
  const result = canTransitionReport(buildBaseReport(), "publish", "admin");

  assert.equal(result.ok, false);
  assert.match(result.reason, /credit cost/i);
});

test("client projection masks private metadata and old raw OCR without changing publication status", () => {
  const report = {
    ...buildBaseReport(), status: "published" as const, anonymizationStatus: "pending" as const,
    sourceName: "private-institution-marker", reviewNote: "private-review-marker",
    technicalSummary: "raw-secret-marker", conclusionText: "raw-secret-marker", workActivity: "raw-secret-marker",
    catalogPreview: extractCatalogPreview("Cargo: Motorista"), file: { ...buildBaseReport().file, originalFilename: "private-filename-marker.pdf" }
  };
  const projection = clientVisibleReport(report);
  assert.equal(projection.status, "published");
  assert.equal(projection.file.originalFilename, "laudo.pdf");
  assert.equal(projection.reviewNote, null);
  assert.ok(!JSON.stringify(projection).includes("marker"));
  assert.equal(report.reviewNote, "private-review-marker");
});

test("imported publication must replace known editorial placeholders", () => {
  const report = { ...buildBaseReport(), catalogPreview: extractCatalogPreview("Cargo: Motorista") };
  assert.equal(importedEditorialMetadataReady(report), true);
  assert.equal(importedEditorialMetadataReady({ ...report, technicalSummary: "A confirmar na revisão editorial." }), false);
  assert.equal(importedEditorialMetadataReady({ ...report, workActivity: "" }), false);
});
