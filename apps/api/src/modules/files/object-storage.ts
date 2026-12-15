import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { createReadStream } from "node:fs";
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
  if (!isObjectStoragePath(path)) return createReadStream(path);
  if (!client || !bucket) throw new Error("Object storage is not configured");
  const key = path.slice("r2://".length).replace(`${bucket}/`, "");
  const result = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  if (!result.Body) throw new Error("Object storage returned an empty PDF");
  return result.Body as NodeJS.ReadableStream;
}
