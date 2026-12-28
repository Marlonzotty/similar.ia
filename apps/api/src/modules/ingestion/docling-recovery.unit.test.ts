import test from "node:test";
import assert from "node:assert/strict";
import { assessRecovery, joinRecoveryPages, parseRecoveryPages, recoveryChunks } from "./docling-recovery";
import { extractCatalogPreview } from "./catalog-preview";
const page = (pageNumber: number, text: string) => ({ pageNumber,text,characterCount: 999,alphanumericRatio: 1,qualityStatus:"textual" });
const parse = (...p: ReturnType<typeof page>[]) => parseRecoveryPages(p.map(x=>JSON.stringify(x)).join("\n"));
const text = "Laudo fictício sobre atividade ocupacional. Demonstração de campos e análise de exposição a ruído. Cargo: Motorista\nCBO: 7825-10\n";
test("page numbers and quality do not trust output", () => {
  assert.throws(()=>parse(page(2,text)));
  assert.throws(()=>parse(page(1,text),page(1,text)));
  assert.equal(parse(page(1,""))[0]!.qualityStatus,"empty");
  assert.equal(parse(page(1,text))[0]!.characterCount,text.trim().length);
});
test("reject empty, wrong pages, prior text/evidence regression", () => {
  assert.equal(assessRecovery(parse(page(1,"")), {pageCount:1,text:null,oldPages:[]}).accept,false);
  assert.equal(assessRecovery(parse(page(1,text)), {pageCount:2,text:null,oldPages:[]}).accept,false);
  assert.equal(assessRecovery(parse(page(1,text)), {pageCount:1,text:text.repeat(4),oldPages:[]}).accept,false);
  assert.equal(assessRecovery(parse(page(1,text.replace("7825-10","7825-11"))), {pageCount:1,text,oldPages:[]}).accept,false);
});
test("Markdown table preserves exact evidence and source page", () => {
  const p1 = "| 3 - CNAE | 4 - Nome empresarial |\n| --- | --- |\n| 12.34-5/67 | Empresa fictícia |";
  const p2 = "| 13.1 - Período | 13.6 - CBO | 13.7 - Cód. GFIP |\n| --- | --- | --- |\n| 01/01/2000 a 31/12/2005 | 7825-10 | 04 |";
  const combined=joinRecoveryPages(parse(page(1,p1),page(2,p2)));
  const preview=extractCatalogPreview(combined);
  assert.equal(preview.cnaeCode,"12.34-5/67"); assert.equal(preview.evidence.cnaeCode,1);
  assert.equal(preview.cboCode,"7825-10"); assert.equal(preview.evidence.cboCode,2);
  const malformed=extractCatalogPreview(p2.replace("7825-10","1234"));
  assert.equal(malformed.cboCode,"Não informado");
});
test("new extraction accepted with page-bound chunks", () => {
  const pages=parse(page(1,text),page(2,"CNAE: 12.34-5/67\n"+text));
  const result=assessRecovery(pages,{pageCount:2,text:"",oldPages:[]});
  assert.equal(result.accept,true);
  if(result.accept){ assert.equal(result.preview.cboCode,"7825-10"); assert.equal(result.preview.evidence.cnaeCode,2); }
  assert.deepEqual(recoveryChunks(pages).map(c=>[c.pageStart,c.pageEnd]),[[1,1],[2,2]]);
});
