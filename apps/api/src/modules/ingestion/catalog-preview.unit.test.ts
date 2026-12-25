import test from "node:test";
import assert from "node:assert/strict";
import { extractCatalogPreview, getPreviewTitle, mergeStoredAiPreview, splitOcrPages } from "./catalog-preview";

const fictional = `--- Página 1 ---
Processo fictício; Joana de Testes CPF 000.111.222-33
Data de emissão: 12/03/2021
UF: MG
Cargo: Auxiliar de produção
--- Página 2 ---
CBO: 848505
Exposição avaliada: ruído; ausência de calor.
--- Página 3 ---
CNAE: 10.11-2/01
Objeto da perícia: insalubridade`;

test("reads labelled codes and dates on later OCR pages, no filename or raw snippet", () => {
  const preview = extractCatalogPreview(fictional);
  assert.equal(preview.cboCode, "8485-05");
  assert.equal(preview.cnaeCode, "10.11-2/01");
  assert.equal(preview.stateCode, "MG");
  assert.equal(preview.documentYear, 2021);
  assert.equal(preview.jobTitle, "Auxiliar de produção");
  assert.equal(preview.evidence.cboCode, 2);
  assert.equal(preview.evidence.cnaeCode, 3);
  assert.equal(preview.thesisType, "adicional_insalubridade");
  assert.equal(getPreviewTitle(preview), "Laudo — Auxiliar de produção");
  assert.deepEqual(preview.themes.map((theme) => theme.id), ["noise", "heat", "insalubridade"]);
  assert.doesNotMatch(JSON.stringify(preview), /Joana|000\.111|ausência de calor/);
});

test("does not infer from similar codes, private occupation, years or ambiguous fields", () => {
  const preview = extractCatalogPreview("CBO: 1234-56\nCBO: 9999-99\nCPF: 12345678910\nR$ 1234567\nCargo: Nome de Pessoa\n2024\nCNAE: 12345678");
  assert.equal(preview.cboCode, "Não informado");
  assert.equal(preview.cnaeCode, "Não informado");
  assert.equal(preview.jobTitle, "Não informado");
  assert.equal(preview.documentYear, 0);
  assert.deepEqual(preview.conflicts, ["cboCode"]);
  assert.equal(getPreviewTitle(preview), "Laudo importado");
  assert.equal(splitOcrPages("Documento sem marcador")[0]?.pageNumber, null);
});

test("only a current grounded AI selection can contribute to the preview; stored code cannot override OCR", () => {
  const preview = extractCatalogPreview(fictional);
  const invalid = mergeStoredAiPreview(preview, { catalogPreview: { ...preview, aiReviewed: true, aiTheme: "private name", cboCode: "1111-11" } });
  assert.equal(invalid.aiTheme, null);
  assert.equal(invalid.cboCode, "8485-05");
  const valid = mergeStoredAiPreview(preview, { catalogPreview: { ...preview, aiReviewed: true, aiTheme: "noise" } });
  assert.equal(valid.aiTheme, "noise");
  const changed = mergeStoredAiPreview(extractCatalogPreview(fictional + "\nchanged"), { catalogPreview: valid });
  assert.equal(changed.aiReviewed, false);
});

test("extracts marked table cells from the flattened text of a fictional PPP PDF and OCR layer", () => {
  const text = `--- Página 1 ---
PPP FICTÍCIO
3 - CNAE
4 - Nome empresarial
10.11-2/01
Empresa fictícia de teste
--- Página 2 ---
13.1 - Período
13.6 - CBO
13.7 - Cód. GFIP
01/2020 - 12/2021
411005
01`;
  const ocr = `--- Página 1 ---
PPP FICTICIO
3 -CNAE  4  - Nome  empresarial
10.11-2/01  Empresa  ficticia de  teste
--- Página 2 ---
13.1  - Periodo 13.6  -  CBO 13.7  - Céd.  GFIP
01/2020  - 12/2021 411005 01`;
  for (const input of [text, ocr]) {
    const preview = extractCatalogPreview(input);
    assert.equal(preview.cboCode, "4110-05");
    assert.equal(preview.cnaeCode, "10.11-2/01");
    assert.equal(preview.evidence.cboCode, 2);
    assert.equal(preview.evidence.cnaeCode, 1);
    assert.doesNotMatch(JSON.stringify(preview), /Empresa fictícia|Empresa  ficticia/);
  }
});

test("accepts explicitly marked principal CNAE and CBO 2002 variants", () => {
  const preview = extractCatalogPreview("Código CBO (2002): 411005\nCNAE principal: 10.11-2/01");
  assert.equal(preview.cboCode, "4110-05");
  assert.equal(preview.cnaeCode, "10.11-2/01");
});

test("preserves separate period codes without choosing one; rejects collapsed or missing cells", () => {
  const twoPeriods = extractCatalogPreview(`--- Página 4 ---
13.1 - Período | 13.2 - Identificação | 13.6 - CBO | 13.7 - Cód. GFIP
01/2020 - 12/2021 | 12345678901234 | 411005 | 01
01/2022 - 12/2023 | 12345678901234 | 848505 | 01`);
  assert.equal(twoPeriods.cboCode, "Não informado");
  assert.deepEqual(twoPeriods.conflicts, ["cboCode"]);
  assert.equal(twoPeriods.evidence.cboCode, undefined);
  const ambiguous = extractCatalogPreview(`3 - CNAE | 4 - Nome empresarial
| 1234567
13.1 - Período | 13.2 - Identificação | 13.6 - CBO | 13.7 - Cód. GFIP
01/2020 - 12/2021 | 411005 | 01`);
  assert.equal(ambiguous.cboCode, "Não informado");
  assert.equal(ambiguous.cnaeCode, "Não informado");
  const pair = extractCatalogPreview("13.6 - CBO | 13.7 - Cód. GFIP\n411005 | 01\n3 - CNAE | 4 - Nome empresarial\n10.11-2/01 | Empresa fictícia");
  assert.equal(pair.cboCode, "4110-05");
  assert.equal(pair.cnaeCode, "10.11-2/01");
});
