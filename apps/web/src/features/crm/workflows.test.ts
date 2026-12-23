import assert from "node:assert/strict";
import test from "node:test";
import { brasiliaDay, displayCrmDate, hasDraftPlaceholders, messageDrafts, processDeadline, leadDashboard, leadMatches, leadQueue, clientHasPendingDocuments } from "./workflows";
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

test("triagem ordena atrasados, hoje, sem data, futuros e concluídos", () => {
  const today = "2026-12-22";
  const dashboard = leadDashboard([
    { name: "Concluído", followUpStage: "concluido", nextContactAt: "2026-12-20" },
    { name: "Futuro", followUpStage: "follow_up_2", nextContactAt: "2026-12-23" },
    { name: "Sem data", followUpStage: "follow_up_1", nextContactAt: null },
    { name: "Hoje", followUpStage: "follow_up_3", nextContactAt: today },
    { name: "Atrasado", followUpStage: "follow_up_1", nextContactAt: "2026-12-21" },
  ], today);
  assert.deepEqual(dashboard.rows.map(({ group }) => group), ["overdue", "today", "unscheduled", "upcoming", "closed"]);
  assert.equal(dashboard.counts.overdue, 1);
  assert.equal(dashboard.stageCounts.follow_up_1, 2);
  assert.equal(leadQueue({ nextContactAt: "2026-02-30" }, today), "unscheduled");
});
test("busca por nome, área, origem, próxima ação ou telefone sem acentos e formatação", () => {
  const lead = { name: "João", phone: "(32) 99999-1234", practiceArea: "Previdenciário", source: "Indicação", nextAction: "Confirmar reunião" };
  for (const query of ["joao", "32999991234", "previdenciario", "indicacao", "reuniao", ""]) assert.ok(leadMatches(lead, query));
  assert.equal(leadMatches(lead, "inexistente"), false);
});

test("pendências documentais usam status explícito e anotações, não quantidade de anexos", () => {
  assert.ok(clientHasPendingDocuments({ status: "aguardando_documentacao" }));
  assert.ok(clientHasPendingDocuments({ status: "cobrar_documentacao", pendingDocuments: "" }));
  assert.ok(clientHasPendingDocuments({ status: "ativo", pendingDocuments: "Procuração" }));
  assert.equal(clientHasPendingDocuments({ status: "documentacao_completa", pendingDocuments: "  " }), false);
});
