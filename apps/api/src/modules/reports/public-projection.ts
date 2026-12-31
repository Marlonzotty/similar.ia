import type { Report } from "@similiaria/domain";

// Only public content, never the internal review note or identifying input filenames.
// Previously published/imported documents may have raw OCR in the text fields; keep the
// listing intact but don't send unreviewed excerpts to the browser or legal assistant.
const LEGACY_TEXT = "Texto não disponibilizado nesta prévia; a revisão editorial está pendente.";
export const CLIENT_PDF_FILENAME = "laudo.pdf";

export function clientVisibleReport(report: Report): Report {
  const hideRawText = Boolean(report.catalogPreview) && report.anonymizationStatus !== "sanitized";
  return {
    ...report,
    sourceName: "Acervo SimilarIA",
    reviewNote: null,
    ...(hideRawText ? { workActivity: LEGACY_TEXT, technicalSummary: LEGACY_TEXT, conclusionText: LEGACY_TEXT } : {}),
    file: { ...report.file, originalFilename: report.file.uploaded ? CLIENT_PDF_FILENAME : null }
  };
}

export function importedEditorialMetadataReady(report: Report) {
  if (!report.catalogPreview) return true;
  const placeholder = /^a confirmar na revis[aã]o editorial\.?$/iu;
  return [report.workActivity, report.technicalSummary, report.conclusionText].every((value) =>
    typeof value === "string" && value.trim().length >= 10 && !placeholder.test(value.trim()));
}
