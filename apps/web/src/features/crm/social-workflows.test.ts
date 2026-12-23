import assert from "node:assert/strict";
import test from "node:test";
import { socialAgenda, socialCalendarDays, socialDate, socialDayCounts, socialDraftTemplates, socialIsOverdue, socialMatches, socialMonth, shiftSocialMonth } from "./social-workflows";
import { hasDraftPlaceholders } from "./workflows";

test("calendário usa dia civil de Brasília, segunda-feira primeiro e fevereiro bissexto", () => {
  assert.equal(socialMonth(new Date("2027-01-01T01:00:00Z")), "2026-12");
  assert.equal(shiftSocialMonth("2026-12", 1), "2027-01");
  assert.equal(shiftSocialMonth("2027-01", -1), "2026-12");
  const days = socialCalendarDays("2028-02");
  assert.equal(days[0], null);
  assert.equal(days[1], "2028-02-01");
  assert.ok(days.includes("2028-02-29"));
  assert.equal(days.length % 7, 0);
  assert.equal(socialDate("2026-02-29"), null);
});

test("agenda e contagens preservam datas, estados e pautas sem data", () => {
  const items = [
    { title: "A", scheduledFor: "2026-12-20", status: "publicado" },
    { title: "B", scheduledFor: null, status: "nao_iniciada" },
    { title: "C", scheduledFor: "2026-12-22", status: "a_postar" },
    { title: "D", scheduledFor: "2026-12-20", status: "a_postar" }
  ];
  const today = "2026-12-22";
  assert.equal(socialIsOverdue(items[0], today), false);
  assert.equal(socialIsOverdue(items[3], today), true);
  assert.deepEqual(socialAgenda(items, today).map(item => item.title), ["D","C","B","A"]);
  assert.deepEqual(socialDayCounts(items), {"2026-12-20":2,"2026-12-22":1});
  assert.equal(items[0].title, "A", "ordenação não altera registros");
});

test("busca aceita acentos omitidos e modelos exigem revisão antes da cópia", () => {
  assert.ok(socialMatches({ title: "Audição" }, "audicao"));
  assert.equal(socialMatches({ centralTheme: "Previdência" }, "outro"), false);
  for (const template of socialDraftTemplates) assert.ok(hasDraftPlaceholders(template.caption));
  assert.equal(hasDraftPlaceholders("Texto conferido"), false);
});
