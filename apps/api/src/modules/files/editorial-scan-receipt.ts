import { createHash, createPrivateKey, createPublicKey, sign, verify, type KeyObject } from "node:crypto";
import { z } from "zod";
import type { EditorialScanReceipt } from "@similiaria/domain";

export const EDITORIAL_PDF_MAX_BYTES = 15 * 1024 * 1024;
const MAX_RECEIPT_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_DEFINITIONS_AGE_MS = 48 * 60 * 60 * 1000;
const MAX_CLOCK_SKEW_MS = 60 * 1000;

export const editorialScanReceiptSchema = z.object({
  version: z.literal(1),
  receiptId: z.string().uuid(),
  reportId: z.string().min(1).max(128),
  sha256: z.string().regex(/^[0-9a-f]{64}$/u),
  sizeBytes: z.number().int().positive().max(EDITORIAL_PDF_MAX_BYTES),
  scannedAt: z.string().datetime(),
  definitionsAt: z.string().datetime(),
  definitionsVersion: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  engineVersion: z.string().regex(/^\d+\.\d+\.\d+(?:[-.][\w.-]+)?$/u).max(48),
  result: z.literal("clean"),
  signature: z.string().regex(/^[A-Za-z0-9_-]{86}$/u)
}).strict();

export type ScanReceiptBody = Omit<EditorialScanReceipt, "signature">;
export type ScanDefinition = Pick<ScanReceiptBody, "definitionsAt" | "definitionsVersion" | "engineVersion">;

export function pdfDigest(bytes: Buffer) {
  return createHash("sha256").update(bytes).digest("hex");
}

// Use an ordered array with a protocol-specific domain tag rather than input JSON key order.
function receiptMessage(receipt: ScanReceiptBody) {
  return Buffer.from(JSON.stringify([
    "similaria:editorial:clamav:receipt:v1", receipt.version, receipt.receiptId, receipt.reportId,
    receipt.sha256, receipt.sizeBytes, receipt.scannedAt, receipt.definitionsAt,
    receipt.definitionsVersion, receipt.engineVersion, receipt.result
  ]), "utf8");
}

export function parseTrustedScanKey(publicKey: string): KeyObject {
  if (!/^[A-Za-z0-9_-]+$/u.test(publicKey)) throw new Error("Invalid scan public key");
  const der = Buffer.from(publicKey, "base64url");
  if (der.toString("base64url") !== publicKey) throw new Error("Invalid scan public key");
  const key = createPublicKey({ key: der, type: "spki", format: "der" });
  if (key.asymmetricKeyType !== "ed25519") throw new Error("Invalid scan public key type");
  return key;
}

export function freshScanDefinitions(definitionsAt: string, nowMs: number) {
  const timestamp = Date.parse(definitionsAt);
  return Number.isFinite(timestamp) && timestamp <= nowMs + MAX_CLOCK_SKEW_MS && nowMs - timestamp <= MAX_DEFINITIONS_AGE_MS;
}

export function signCleanReceipt(body: ScanReceiptBody, privateKeyPem: Buffer): EditorialScanReceipt {
  const key = createPrivateKey(privateKeyPem);
  if (key.asymmetricKeyType !== "ed25519") throw new Error("The scanner key must be Ed25519.");
  return editorialScanReceiptSchema.parse({
    ...body, signature: sign(null, receiptMessage(body), key).toString("base64url")
  });
}

export function verifyCleanReceipt(receipt: unknown, reportId: string, bytes: Buffer, publicKey: string | undefined, nowMs = Date.now()): EditorialScanReceipt | null {
  if (!publicKey) return null;
  const parsed = editorialScanReceiptSchema.safeParse(receipt);
  if (!parsed.success) return null;
  const proof = parsed.data;
  const scannedAt = Date.parse(proof.scannedAt);
  const definitionsAt = Date.parse(proof.definitionsAt);
  if (proof.reportId !== reportId || proof.sizeBytes !== bytes.byteLength || proof.sha256 !== pdfDigest(bytes) ||
      !Number.isFinite(scannedAt) || scannedAt > nowMs + MAX_CLOCK_SKEW_MS || nowMs - scannedAt > MAX_RECEIPT_AGE_MS ||
      !freshScanDefinitions(proof.definitionsAt, nowMs) || definitionsAt > scannedAt + MAX_CLOCK_SKEW_MS) return null;
  try {
    const signature = Buffer.from(proof.signature, "base64url");
    if (signature.toString("base64url") !== proof.signature) return null;
    return verify(null, receiptMessage(proof), parseTrustedScanKey(publicKey), signature) ? proof : null;
  } catch { return null; }
}

// ClamAV --version with LC_ALL=C and TZ=UTC: ClamAV x.y.z/<daily version>/<date>.
export function parseClamVersion(output: string): ScanDefinition | null {
  const version = output.trim().match(/^ClamAV (\d+\.\d+\.\d+(?:[-.][\w.-]+)?)\/(\d+)\/(\w{3} \w{3} +\d{1,2} \d{2}:\d{2}:\d{2} \d{4})$/u);
  if (!version) return null;
  const date = new Date(version[3] + " UTC");
  if (Number.isNaN(date.getTime())) return null;
  const definitionsVersion = Number(version[2]);
  if (!Number.isSafeInteger(definitionsVersion) || definitionsVersion < 1) return null;
  return { engineVersion: version[1]!, definitionsVersion, definitionsAt: date.toISOString() };
}
