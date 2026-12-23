import assert from "node:assert/strict";
import test from "node:test";
import { legalPrompts, matchesPrompt, promptPreview, promptVariables, savedPrompt } from "./legal-prompts";

test("catálogo jurídico tem identificadores estáveis, campos válidos e revisão profissional", () => {
  assert.equal(legalPrompts.length, 9);
  assert.equal(new Set(legalPrompts.map((prompt) => prompt.id)).size, legalPrompts.length);
  for (const prompt of legalPrompts) {
    assert.ok(promptVariables(prompt.content).length >= 2);
    assert.ok(prompt.content.length <= 5000);
    assert.ok(prompt.source?.startsWith("https://github.com/anthropics/claude-for-legal/blob/"));
    assert.match(prompt.content, /Direito brasileiro/);
    assert.match(prompt.content, /Não invente/);
    assert.match(prompt.content, /advogado habilitado/);
    assert.equal(promptPreview(prompt.content, {}).ready, false);
  }
});

test("prévia exige campos preenchidos, não altera o modelo e substitui texto literalmente", () => {
  const original = "{{fatos}} / {{foro}} / {{fatos}}";
  assert.deepEqual(promptVariables(original), ["fatos", "foro"]);
  assert.deepEqual(promptPreview(original, { fatos: "  relato  ", foro: "  " }), {
    text: "relato / {{foro}} / relato", missing: ["foro"], ready: false
  });
  assert.deepEqual(promptPreview(original, { fatos: "$& {{foro}}", foro: "MG" }), {
    text: "$& {{foro}} / MG / $& {{foro}}", missing: [], ready: true
  });
  assert.equal(original, "{{fatos}} / {{foro}} / {{fatos}}");
  assert.equal(promptPreview("{{constructor}}", {}).ready, false);
  assert.equal(promptPreview("Modelo sem variáveis", {}).ready, true);
  assert.equal(promptPreview("   ", {}).ready, false);
});

test("busca ignora acentos; registro existente continua editável e não é modificado", () => {
  const benefit = legalPrompts.find((prompt) => prompt.category === "previdenciario")!;
  assert.ok(matchesPrompt(benefit, "previdenciario documentos"));
  assert.equal(matchesPrompt(benefit, "contratos aluguel"), false);
  const item = { id: "123", title: "Modelo próprio", purpose: "Redação", content: "Texto {{contexto}}", createdAt: "", updatedAt: "" };
  const saved = savedPrompt(item);
  assert.equal(saved.category, "personalizados");
  assert.equal(saved.savedItem, item);
  assert.equal(saved.content, item.content);
  assert.ok(matchesPrompt(saved, "proprio redacao"));
});
