import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import test from "node:test";
import { freshScanDefinitions, parseClamVersion, pdfDigest, signCleanReceipt, verifyCleanReceipt, type ScanReceiptBody } from "./editorial-scan-receipt";

const keyPair = generateKeyPairSync("ed25519");
const privateKey = Buffer.from(keyPair.privateKey.export({ type: "pkcs8", format: "pem" }));
const publicKey = keyPair.publicKey.export({ type: "spki", format: "der" }).toString("base64url");
const anotherKey = generateKeyPairSync("ed25519").publicKey.export({ type: "spki", format: "der" }).toString("base64url");
const bytes = Buffer.from("%PDF-1.7\nsynthetic safe fixture");
const now = Date.parse("2026-12-31T12:00:00.000Z");
const body: ScanReceiptBody = {
  version: 1, receiptId: randomUUID(), reportId: "report-fixture", sha256: pdfDigest(bytes), sizeBytes: bytes.byteLength,
  scannedAt: new Date(now - 3000).toISOString(), definitionsAt: new Date(now - 3600000).toISOString(),
  definitionsVersion: 123, engineVersion: "1.5.5", result: "clean"
};

test("trusted signed receipt validates only for the exact report and bytes", () => {
  const proof = signCleanReceipt(body, privateKey);
  assert.deepEqual(verifyCleanReceipt(proof, body.reportId, bytes, publicKey, now), proof);
  assert.equal(verifyCleanReceipt(proof, body.reportId, Buffer.from(bytes.toString().replace("safe", "fake")), publicKey, now), null);
  assert.equal(verifyCleanReceipt(proof, "other-report", bytes, publicKey, now), null);
  assert.equal(verifyCleanReceipt(proof, body.reportId, bytes, anotherKey, now), null);
  assert.equal(verifyCleanReceipt(proof, body.reportId, bytes, undefined, now), null);
  assert.equal(verifyCleanReceipt(proof, body.reportId, bytes, "wrongkey", now), null);
  assert.equal(verifyCleanReceipt({ ...proof, receiptId: randomUUID() }, body.reportId, bytes, publicKey, now), null);
  assert.equal(verifyCleanReceipt({ ...proof, scanStatus: "clean" }, body.reportId, bytes, publicKey, now), null);
  assert.equal(verifyCleanReceipt({ ...proof, signature: sign(null, Buffer.from("arbitrary"), keyPair.privateKey).toString("base64url") },
    body.reportId, bytes, publicKey, now), null);
});

test("fresh scanner definitions and date windows are checked even for valid signatures", () => {
  const invalidDates = [
    { scannedAt: new Date(now - 25 * 3600000).toISOString(), definitionsAt: new Date(now - 26 * 3600000).toISOString() },
    { scannedAt: new Date(now + 120000).toISOString() },
    { definitionsAt: new Date(now - 49 * 3600000).toISOString() },
    { definitionsAt: new Date(now + 300000).toISOString() }
  ];
  for (const invalid of invalidDates) {
    assert.equal(verifyCleanReceipt(signCleanReceipt({ ...body, ...invalid }, privateKey), body.reportId, bytes, publicKey, now), null);
  }
  assert.equal(freshScanDefinitions("bad date", now), false);
});

test("actual ClamAV version shape requires daily definitions and a parseable timestamp", () => {
  assert.deepEqual(parseClamVersion("ClamAV 1.5.5/30001/Thu Dec 31 10:00:00 2026\r\n"), {
    engineVersion: "1.5.5", definitionsVersion: 30001, definitionsAt: "2026-12-31T10:00:00.000Z"
  });
  assert.equal(parseClamVersion("ClamAV 1.5.5"), null);
  assert.equal(parseClamVersion("ClamAV 1.5.5/0/Thu Dec 31 10:00:00 2026"), null);
});
