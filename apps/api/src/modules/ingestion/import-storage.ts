import { createHash } from "node:crypto";
import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const endpoint = process.env.STORAGE_ENDPOINT;
const bucket = process.env.STORAGE_BUCKET;
const client = endpoint && bucket && process.env.STORAGE_ACCESS_KEY && process.env.STORAGE_SECRET_KEY
  ? new S3Client({ region: process.env.STORAGE_REGION ?? "auto", endpoint, requestChecksumCalculation:"WHEN_REQUIRED",
      credentials:{accessKeyId:process.env.STORAGE_ACCESS_KEY,secretAccessKey:process.env.STORAGE_SECRET_KEY} })
  : null;

export const MAX_IMPORT_BYTES = 200 * 1024 * 1024;
export function importObjectKey(checksum: string) {
  if (!/^[a-f0-9]{64}$/u.test(checksum)) throw new Error("Invalid checksum");
  return `imported-docling/${checksum.slice(0,2)}/${checksum}.pdf`;
}
function config() {
  if (!client || !bucket || !endpoint || new URL(endpoint).protocol !== "https:") throw new Error("Import storage is unavailable");
  return {client,bucket};
}
export async function signImportPdf(checksum: string, size: number) {
  if (!Number.isSafeInteger(size) || size < 1 || size > MAX_IMPORT_BYTES) throw new Error("Invalid PDF size");
  const s=config();
  const headers={"content-type":"application/pdf","content-length":String(size),"if-none-match":"*"};
  const url=await getSignedUrl(s.client,new PutObjectCommand({
    Bucket:s.bucket,Key:importObjectKey(checksum),ContentType:headers["content-type"],ContentLength:size,IfNoneMatch:"*"
  }),{expiresIn:900,signableHeaders:new Set(Object.keys(headers))});
  const signed=new Set(new URL(url).searchParams.get("X-Amz-SignedHeaders")?.split(";") ?? []);
  if(Object.keys(headers).some(h=>!signed.has(h))) throw new Error("Upload constraints were not signed");
  return {url,headers};
}
export async function verifyImportedPdf(checksum: string, size: number) {
  if (!Number.isSafeInteger(size) || size<1 || size>MAX_IMPORT_BYTES) throw new Error("Invalid PDF size");
  const s=config();
  const key=importObjectKey(checksum);
  const response=await s.client.send(new GetObjectCommand({Bucket:s.bucket,Key:key}));
  if (!response.Body || response.ContentLength!==size || response.ContentType!=="application/pdf") {
    (response.Body as {destroy?:()=>void}|undefined)?.destroy?.();
    throw new Error("Object does not match reservation");
  }
  const hash=createHash("sha256");
  let received=0;
  let prefix=Buffer.alloc(0);
  for await(const part of response.Body as AsyncIterable<Uint8Array>) {
    received+=part.length;
    if(received>size) throw new Error("Object exceeds reserved size");
    if(prefix.length<1024)prefix=Buffer.concat([prefix,Buffer.from(part).subarray(0,1024-prefix.length)]);
    hash.update(part);
  }
  if(received!==size || hash.digest("hex")!==checksum || !prefix.includes(Buffer.from("%PDF-"))) throw new Error("Object checksum or PDF header is invalid");
  return `r2://${s.bucket}/${key}`;
}
