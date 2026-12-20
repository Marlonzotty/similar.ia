import assert from "node:assert/strict";
import test from "node:test";
import { brasiliaDay, displayCrmDate, hasDraftPlaceholders, messageDrafts, processDeadline } from "./workflows";
import { crmDocumentMimeForFilename } from "@similiaria/domain";

test("classifica datas cadastradas no dia de Brasília, sem adiantar à meia-noite UTC", () => {
  const today = brasiliaDay(new Date("2026-12-20T01:00:00Z"));
  assert.equal(today, "2026-12-19");
  assert.equal(processDeadline("2026-12-18", "em_andamento", today), "overdue");
  assert.equal(processDeadline("2026-12-19", "fase_recursal", today), "today");
  assert.equal(processDeadline("2026-12-26", "em_andamento", today), "week");
  assert.equal(processDeadline("2026-12-27", "em_andamento", today), "fortnight");
  assert.equal(processDeadline("2027-01-02", "em_andamento", today), "fortnight");
  assert.equal(processDeadline("2027-01-03", "em_andamento", today), "later");
  assert.equal(processDeadline("2026-12-18", "concluido", today), "closed");
});

test("processos sem data ou com valor inválido não geram um alerta de vencimento", () => {
  assert.equal(processDeadline(null, "em_andamento", "2026-12-19"), "unscheduled");
  assert.equal(processDeadline("2026-02-29", "em_andamento", "2026-12-19"), "unscheduled");
  assert.equal(displayCrmDate("2026-12-19"), "19/12/2026");
  assert.equal(displayCrmDate(null), "—");
});

test("modelos iniciam com campos pendentes e texto revisado é copiável", () => {
  assert.equal(messageDrafts.length, 3);
  for (const draft of messageDrafts) assert.ok(hasDraftPlaceholders(draft.content));
  assert.equal(hasDraftPlaceholders("Olá, Joana. Seu atendimento está confirmado para as 9h."), false);
});

test("formatos de anexo têm uma extensão suportada, sem depender de capitalização", () => {
  assert.equal(crmDocumentMimeForFilename("Laudo.PDF"), "application/pdf");
  assert.equal(crmDocumentMimeForFilename("frente.jpeg"), "image/jpeg");
  assert.equal(crmDocumentMimeForFilename("documento"), null);
  assert.equal(crmDocumentMimeForFilename("documento.pdf.txt"), null);
});
