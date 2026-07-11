import test from "node:test";
import assert from "node:assert/strict";
import type { Report } from "@similiaria/domain";
import { buildLegalAnalysisPrompt, LEGAL_ANALYSIS_SYSTEM_PROMPT } from "./prompt";

const report: Report = {
  id: "report-prompt",
  title: "LTCAT de teste",
  jobTitle: "Operador de máquinas",
  cboCode: "0000-00",
  cnaeCode: "00.00-0-00",
  stateCode: "SP",
  regionCode: "sudeste",
  workActivity: "Operação habitual de máquinas em ambiente industrial.",
  documentYear: 2024,
  documentType: "LTCAT",
  thesisType: "aposentadoria especial",
  sourceName: "Teste",
  technicalSummary: "Exposição ocupacional informada no documento.",
  conclusionText: "Conclusão sujeita à análise.",
  harmfulAgentIds: ["noise"],
  status: "published",
  isSensitive: false,
  hasPersonalData: false,
  anonymizationStatus: "sanitized",
  createdBy: "admin",
  reviewedBy: "reviewer",
  publishedAt: new Date().toISOString(),
  archivedAt: null,
  reviewNote: null,
  qualityScore: 9,
  qualityNotes: null,
  file: { uploaded: true, malwareScanStatus: "clean" },
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString()
};

test("legal prompt enforces evidence boundaries and period-specific analysis", () => {
  assert.match(LEGAL_ANALYSIS_SYSTEM_PROMPT, /não identificado/u);
  assert.match(LEGAL_ANALYSIS_SYSTEM_PROMPT, /Até 05\/03\/1997: superior a 80 dB/u);
  assert.match(LEGAL_ANALYSIS_SYSTEM_PROMPT, /Probabilidade de êxito/u);

  const prompt = buildLegalAnalysisPrompt(report, "Avaliar tempo especial", true);
  assert.match(prompt, /Avaliar tempo especial/u);
  assert.match(prompt, /"cbo": "0000-00"/u);
  assert.match(prompt, /PDF anexado é a fonte documental principal/u);
});
