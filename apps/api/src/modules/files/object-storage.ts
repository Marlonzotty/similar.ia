import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { createReadStream } from "node:fs";
import { open } from "node:fs/promises";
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
