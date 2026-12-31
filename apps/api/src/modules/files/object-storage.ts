import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { createReadStream } from "node:fs";
import { open } from "node:fs/promises";
import { EDITORIAL_PDF_MAX_BYTES, pdfDigest } from "./editorial-scan-receipt";
const endpoint = process.env.STORAGE_ENDPOINT;
const bucket = process.env.STORAGE_BUCKET;
const client = endpoint && bucket && process.env.STORAGE_ACCESS_KEY && process.env.STORAGE_SECRET_KEY
  ? new S3Client({
      region: process.env.STORAGE_REGION ?? "auto",
      endpoint,
      credentials: { accessKeyId: process.env.STORAGE_ACCESS_KEY, secretAccessKey: process.env.STORAGE_SECRET_KEY }
    })
  : null;

export function isObjectStoragePath(path: string) {
  return path.startsWith("r2://");
}

export async function putPdf(key: string, path: string) {
  if (!client || !bucket) throw new Error("Object storage is not configured");
  await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: createReadStream(path), ContentType: "application/pdf" }));
}

export async function getPdfStream(path: string) {
  if (!isObjectStoragePath(path)) return (await open(path, "r")).createReadStream();
  if (!client || !bucket) throw new Error("Object storage is not configured");
  const bucketPrefix = `r2://${bucket}/`;
  if (!path.startsWith(bucketPrefix)) throw new Error("Unexpected storage bucket");
  const result = await client.send(new GetObjectCommand({ Bucket: bucket, Key: path.slice(bucketPrefix.length) }));
  if (!result.Body) throw new Error("Object storage returned an empty object");
  return result.Body as NodeJS.ReadableStream;
}

export function verifyEditorialStorageConfig() {
  if (!client || !bucket || !endpoint) throw new Error("Configure the private laudos storage before enabling editorial persistence.");
  if (process.env.NODE_ENV === "production" && new URL(endpoint).protocol !== "https:") {
    throw new Error("Production editorial storage requires HTTPS.");
  }
  return { client, bucket };
}

export async function putEditorialPdf(reportId: string, fileId: string, bytes: Buffer) {
  const storage = verifyEditorialStorageConfig();
  const key = `editorial/${reportId}/${fileId}.pdf`;
  await storage.client.send(new PutObjectCommand({
    Bucket: storage.bucket, Key: key, Body: bytes, ContentType: "application/pdf",
    CacheControl: "private, no-store"
  }));
  return key;
}

function validateEditorialKey(reportId: string, fileId: string, key: string) {
  if (key !== `editorial/${reportId}/${fileId}.pdf`) throw new Error("Unexpected editorial storage reference");
}

export async function verifyEditorialPdf(reportId: string, fileId: string, key: string, expectedBytes: number | null | undefined) {
  validateEditorialKey(reportId, fileId, key);
  const storage = verifyEditorialStorageConfig();
  const object = await storage.client.send(new HeadObjectCommand({ Bucket: storage.bucket, Key: key }));
  if (object.ContentLength !== expectedBytes || object.ContentType !== "application/pdf") {
    throw new Error("Editorial PDF does not match its stored metadata");
  }
}

export async function getEditorialPdfStream(reportId: string, fileId: string, key: string) {
  validateEditorialKey(reportId, fileId, key);
  const storage = verifyEditorialStorageConfig();
  return getPdfStream(`r2://${storage.bucket}/${key}`);
}

// Buffer at most the normal editorial upload limit before returning any bytes.
export async function getVerifiedEditorialPdf(reportId: string, fileId: string, key: string, expectedBytes: number | null | undefined, sha256: string) {
  if (!expectedBytes || expectedBytes > EDITORIAL_PDF_MAX_BYTES || !/^[a-f0-9]{64}$/u.test(sha256)) {
    throw new Error("Invalid editorial file integrity metadata");
  }
  const stream = await getEditorialPdfStream(reportId, fileId, key);
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const data of stream) {
    const chunk = Buffer.from(data);
    total += chunk.byteLength;
    if (total > expectedBytes) {
      throw new Error("Editorial file exceeds its verified size");
    }
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks, total);
  if (total !== expectedBytes || pdfDigest(bytes) !== sha256) throw new Error("Editorial file integrity mismatch");
  return bytes;
}

// Dedicated CRM bucket and credentials. Never reuse the laudos configuration.
const crmEndpoint = process.env.CRM_STORAGE_ENDPOINT;
const crmBucket = process.env.CRM_STORAGE_BUCKET;
const crmAccessKey = process.env.CRM_STORAGE_ACCESS_KEY;
const crmSecretKey = process.env.CRM_STORAGE_SECRET_KEY;
const crmClient = crmEndpoint && crmBucket && crmAccessKey && crmSecretKey
  ? new S3Client({
      region: "auto",
      endpoint: crmEndpoint,
      credentials: { accessKeyId: crmAccessKey, secretAccessKey: crmSecretKey }
    })
  : null;

// With no CRM storage settings, attachment routes fail closed while the CRM can boot.
// A partial configuration is an error, rather than silently disabling uploads.
export function verifyOptionalCrmStorageConfig() {
  if ([crmEndpoint, crmBucket, crmAccessKey, crmSecretKey].some(Boolean)) {
    verifyCrmStorageConfig();
  }
}

export function verifyCrmStorageConfig() {
  if (!crmClient || !crmBucket) throw new Error("CRM object storage is not configured");
  if (process.env.NODE_ENV === "production" && (new URL(crmEndpoint!).protocol !== "https:" || crmBucket === bucket)) {
    throw new Error("Production CRM requires a dedicated bucket and an HTTPS storage endpoint.");
  }
  return { client: crmClient, bucket: crmBucket };
}

export async function putCrmObject(key: string, body: Buffer, contentType: string) {
  const storage = verifyCrmStorageConfig();
  await storage.client.send(new PutObjectCommand({ Bucket: storage.bucket, Key: key, Body: body, ContentType: contentType }));
  return `r2://${storage.bucket}/${key}`;
}

export async function deleteUnattachedCrmObject(key: string) {
  const storage = verifyCrmStorageConfig();
  await storage.client.send(new DeleteObjectCommand({ Bucket: storage.bucket, Key: key }));
}

export async function getCrmObjectStream(path: string, requiredPrefix: string) {
  const storage = verifyCrmStorageConfig();
  const bucketPrefix = `r2://${storage.bucket}/`;
  if (!path.startsWith(bucketPrefix + requiredPrefix)) throw new Error("Unexpected CRM storage path");
  const result = await storage.client.send(new GetObjectCommand({ Bucket: storage.bucket, Key: path.slice(bucketPrefix.length) }));
  if (!result.Body) throw new Error("CRM object storage returned an empty object");
  return result.Body as NodeJS.ReadableStream;
}
