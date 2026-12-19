import assert from "node:assert/strict";
import { test } from "node:test";
import { migrateLaudoFiles } from "./plan-laudo-storage";

const hash = "a".repeat(64);
const original = `r2://fake/originals/aa/${hash}.pdf`;
const derived = `r2://fake/searchable/aa/${hash}.pdf`;
const row = { checksum_sha256: hash, archived_path: "/local/original.pdf", searchable_pdf_path: "/local/derived.pdf" };

test("migrates the original and OCR derivative and then does not upload them again", async () => {
  const files: string[] = [];
  const ops = { exists: async () => true, put: async (_key: string, path: string) => { files.push(path); } };
  const first = await migrateLaudoFiles(row, "fake", ops);
  assert.deepEqual(first, { archivedPath: original, searchablePdfPath: derived });
  assert.deepEqual(files, [row.archived_path, row.searchable_pdf_path]);
  const again = await migrateLaudoFiles({ ...row, archived_path: first.archivedPath, searchable_pdf_path: first.searchablePdfPath }, "fake", ops);
  assert.deepEqual(again, first);
  assert.equal(files.length, 2);
});

test("preserves the OCR reference if it already points to the configured R2 bucket", async () => {
  const files: string[] = [];
  const result = await migrateLaudoFiles({ ...row, searchable_pdf_path: derived }, "fake", {
    exists: async (path) => path === row.archived_path,
    put: async (_key, path) => { files.push(path); }
  });
  assert.equal(result.searchablePdfPath, derived);
  assert.deepEqual(files, [row.archived_path]);
});

test("leaves the plan unsuccessful if either local file is missing or PUT fails", async () => {
  await assert.rejects(migrateLaudoFiles(row, "fake", {
    exists: async (path) => path === row.archived_path,
    put: async () => assert.fail("must preflight both PDFs before writing")
  }), /missing/);
  await assert.rejects(migrateLaudoFiles(row, "fake", {
    exists: async () => true,
    put: async () => { throw new Error("failed"); }
  }), /failed/);
});

test("does not duplicate a shared original and searchable path or accept an unexpected bucket", async () => {
  const files: string[] = [];
  const ops = { exists: async () => true, put: async (_key: string, path: string) => { files.push(path); } };
  const same = await migrateLaudoFiles({ ...row, searchable_pdf_path: row.archived_path }, "fake", ops);
  assert.deepEqual(same, { archivedPath: original, searchablePdfPath: original });
  assert.deepEqual(files, [row.archived_path]);
  await assert.rejects(migrateLaudoFiles({ ...row, searchable_pdf_path: "r2://other/report.pdf" }, "fake", ops), /Invalid R2/);
});
