import { createHash,randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { basename,resolve } from "node:path";
import type { PoolClient } from "pg";
import { queryDatabase,withTransaction } from "../../db/client";
import { assessRecovery,joinRecoveryPages,recoveryChunks,RECOVERY_VERSION } from "./docling-recovery";
import { env } from "../../config/env";
import type {Report} from "@similiaria/domain";
import { extractCatalogPreview,getPreviewTitle } from "./catalog-preview";
import type { ExtractedPage } from "./repository";

export const MAX_IMPORT_DOCS=1500;
export const MAX_IMPORT_TOTAL_BYTES=4*1024*1024*1024;
export const IMPORT_HOURS=48;
const sha=(value:string)=>createHash("sha256").update(value).digest("hex");
let schemaReady:Promise<void>|undefined;
export async function prepareImportSchema(){
  if(!schemaReady) schemaReady=(async()=>{
    const root=basename(process.cwd()).toLowerCase()==="api"?resolve(process.cwd(),"../.."):process.cwd();
    const sql=await readFile(resolve(root,"infra/db/import-jobs.sql"),"utf8");
    await withTransaction(c=>c.query(sql).then(()=>undefined));
  })().catch(e=>{schemaReady=undefined;throw e;});
  return schemaReady;
}
export async function issueImportJob(adminId:string,autoPublishCreditCost:number|null=null){
  await prepareImportSchema();
  const token="imp_"+randomBytes(32).toString("hex");
  return withTransaction(async c=>{
    const admin=await c.query(`SELECT u.id FROM app_users u JOIN app_user_staff s ON s.user_id=u.id
      WHERE u.id=$1 AND u.status='active' AND u.email_verified AND s.role='admin' FOR UPDATE OF u`,[adminId]);
    if(!admin.rowCount)return null;
    await c.query("UPDATE raw_laud_import_jobs SET revoked_at=NOW() WHERE admin_id=$1 AND revoked_at IS NULL",[adminId]);
    const result=await c.query<{id:string;expires_at:string}>(
      `INSERT INTO raw_laud_import_jobs(admin_id,token_hash,expires_at,auto_publish_credit_cost) VALUES($1,$2,NOW()+($3::int * interval '1 hour'),$4) RETURNING id,expires_at::text`,
      [adminId,sha(token),IMPORT_HOURS,autoPublishCreditCost]);
    return {...result.rows[0]!,token,maxDocuments:MAX_IMPORT_DOCS,maxBytes:MAX_IMPORT_TOTAL_BYTES,autoPublishCreditCost};
  });
}
export async function revokeImportJobs(adminId:string){
  await prepareImportSchema();
  await queryDatabase("UPDATE raw_laud_import_jobs SET revoked_at=NOW() WHERE admin_id=$1 AND revoked_at IS NULL",[adminId]);
}
// A publication policy is not an upload credential. It survives token rotation,
// expiry and shutdown, until the authorizing admin explicitly cancels it.
export async function revokeImportPublicationPolicies(adminId:string){
  await prepareImportSchema();
  await queryDatabase("UPDATE raw_laud_import_jobs SET publication_revoked_at=NOW() WHERE admin_id=$1 AND auto_publish_credit_cost IS NOT NULL AND publication_revoked_at IS NULL",[adminId]);
}
export async function authenticateImportJob(authorization:string|undefined){
  const token=authorization?.match(/^Bearer (imp_[a-f0-9]{64})$/u)?.[1];
  if(!token)return null;
  // Only existing jobs, never auto-create schema on unauthenticated requests.
  const result=await queryDatabase<{id:string}>(`SELECT j.id FROM raw_laud_import_jobs j JOIN app_users u ON u.id=j.admin_id
    JOIN app_user_staff s ON s.user_id=u.id WHERE j.token_hash=$1 AND j.revoked_at IS NULL AND j.expires_at>NOW()
    AND u.status='active' AND u.email_verified AND s.role='admin'`,[sha(token)]);
  return result.rows[0]?.id??null;
}
async function lockActiveJob(c:PoolClient,jobId:string){
  const r=await c.query(`SELECT j.id FROM raw_laud_import_jobs j JOIN app_users u ON u.id=j.admin_id
    JOIN app_user_staff s ON s.user_id=u.id WHERE j.id=$1 AND j.revoked_at IS NULL AND j.expires_at>NOW()
    AND u.status='active' AND u.email_verified AND s.role='admin' FOR UPDATE OF j`,[jobId]);
  return !!r.rowCount;
}
export type ImportReservation={id:string;checksum_sha256:string;size_bytes:string;filename:string;source_key:string;document_id:string|null;result:"imported"|"duplicate"|null};
export async function reserveImport(jobId:string,input:{checksum:string;size:number;filename:string;sourceKey:string}){
  return withTransaction(async c=>{
    if(!await lockActiveJob(c,jobId))return {kind:"unauthorized"} as const;
    const duplicate=await c.query<{id:string}>("SELECT id FROM raw_laud_documents WHERE checksum_sha256=$1",[input.checksum]);
    if(duplicate.rowCount)return {kind:"duplicate",documentId:duplicate.rows[0]!.id} as const;
    const existing=await c.query<ImportReservation>("SELECT * FROM raw_laud_import_uploads WHERE job_id=$1 AND checksum_sha256=$2",[jobId,input.checksum]);
    if(existing.rows[0]){
      if(Number(existing.rows[0].size_bytes)!==input.size)return {kind:"conflict"} as const;
      return {kind:"reserved",reservation:existing.rows[0]} as const;
    }
    const totals=await c.query<{count:string;bytes:string}>("SELECT COUNT(*)::text AS count,COALESCE(SUM(size_bytes),0)::text AS bytes FROM raw_laud_import_uploads WHERE job_id=$1",[jobId]);
    if(Number(totals.rows[0]!.count)>=MAX_IMPORT_DOCS || Number(totals.rows[0]!.bytes)+input.size>MAX_IMPORT_TOTAL_BYTES)return {kind:"limit"} as const;
    const r=await c.query<ImportReservation>(`INSERT INTO raw_laud_import_uploads(job_id,checksum_sha256,size_bytes,filename,source_key)
      VALUES($1,$2,$3,$4,$5) RETURNING *`,[jobId,input.checksum,input.size,input.filename,input.sourceKey]);
    return {kind:"reserved",reservation:r.rows[0]!} as const;
  });
}
export async function getImportReservation(jobId:string,id:string){
  const r=await queryDatabase<ImportReservation>("SELECT * FROM raw_laud_import_uploads WHERE id=$1 AND job_id=$2",[id,jobId]);
  return r.rows[0]??null;
}

async function createImportedDraft(c:PoolClient,rawId:string,jobId:string,adminId:string,creditCost:number|null,preview:ReturnType<typeof extractCatalogPreview>){
  const reportId=crypto.randomUUID(),now=new Date().toISOString();
        const draft:Report={id:reportId,title:getPreviewTitle(preview),catalogPreview:preview,jobTitle:preview.jobTitle,cboCode:preview.cboCode,cnaeCode:preview.cnaeCode,
          stateCode:preview.stateCode,regionCode:preview.regionCode,workActivity:"A confirmar na revisão editorial.",documentYear:preview.documentYear,
          documentType:"laudo",thesisType:preview.thesisType,sourceName:"Acervo importado",technicalSummary:"A confirmar na revisão editorial.",conclusionText:"A confirmar na revisão editorial.",
          harmfulAgentIds:[],status:"draft",isSensitive:true,hasPersonalData:true,anonymizationStatus:"pending",createdBy:adminId,reviewedBy:null,
          publishedAt:null,archivedAt:null,reviewNote:"OCR concluído. Anonimizar e revisar antes de publicar.",qualityScore:null,qualityNotes:null,
          ...(creditCost===null?{}:{creditCost}),
          file:{uploaded:false,malwareScanStatus:"pending",id:null,originalFilename:null,mimeType:null,sizeBytes:null},createdAt:now,updatedAt:now};
        await c.query("INSERT INTO editorial_reports(id,snapshot,pdf_object_key) VALUES($1,$2,NULL)",[reportId,JSON.stringify(draft)]);
        await c.query("UPDATE raw_laud_documents SET commercial_report_id=$2,commercial_status='draft' WHERE id=$1",[rawId,reportId]);
        await c.query("INSERT INTO editorial_audit_events(id,actor_user_id,entity_id,action,payload,created_at) VALUES($1,$2,$3,'report.import_draft_created',$4::jsonb,NOW())",
          [crypto.randomUUID(),adminId,reportId,JSON.stringify({rawDocumentId:rawId,importJobId:jobId})]);
}

export async function listImportedBacklogs(adminId:string){
  await prepareImportSchema();
  const result=await queryDatabase<{id:string;createdAt:string;creditCost:number|null;publicationRevoked:boolean;imported:number;pending:number}>(`
    SELECT j.id,j.created_at::text AS "createdAt",j.auto_publish_credit_cost AS "creditCost",
      j.publication_revoked_at IS NOT NULL AS "publicationRevoked",
      COUNT(r.id)::int AS imported,COUNT(r.id) FILTER (WHERE r.commercial_report_id IS NULL AND r.commercial_status='unlinked'
        AND r.ocr_status='done' AND r.extraction_status='done' AND r.quality_status IN ('passed','needs_review'))::int AS pending
      FROM raw_laud_import_jobs j JOIN app_users u ON u.id=j.admin_id JOIN app_user_staff s ON s.user_id=u.id
      LEFT JOIN raw_laud_documents r ON r.metadata_json->>'importJobId'=j.id::text
      WHERE j.admin_id=$1 AND u.status='active' AND u.email_verified AND s.role='admin'
      GROUP BY j.id ORDER BY j.created_at DESC LIMIT 50`,[adminId]);
  return {enabled:env.EDITORIAL_STORE==="database",jobs:result.rows};
}

export async function prepareImportedBacklog(adminId:string,jobId:string,creditCost:number,limit:number){
  if(env.EDITORIAL_STORE!=="database")return {kind:"unavailable"} as const;
  if(!Number.isInteger(creditCost)||creditCost<1||creditCost>100||!Number.isInteger(limit)||limit<1||limit>100)return {kind:"invalid"} as const;
  await prepareImportSchema();
  return withTransaction(async c=>{
    const result=await c.query<{auto_publish_credit_cost:number|null;publication_revoked_at:Date|null}>(`SELECT j.auto_publish_credit_cost,j.publication_revoked_at
      FROM raw_laud_import_jobs j JOIN app_users u ON u.id=j.admin_id JOIN app_user_staff s ON s.user_id=u.id
      WHERE j.id=$1 AND j.admin_id=$2 AND u.status='active' AND u.email_verified AND s.role='admin' FOR UPDATE OF j`,[jobId,adminId]);
    const job=result.rows[0];
    if(!job)return {kind:"not_found"} as const;
    if(job.publication_revoked_at!==null||(job.auto_publish_credit_cost!==null&&job.auto_publish_credit_cost!==creditCost))return {kind:"conflict"} as const;
    if(job.auto_publish_credit_cost===null){
      await c.query("UPDATE raw_laud_import_jobs SET auto_publish_credit_cost=$2 WHERE id=$1",[jobId,creditCost]);
      await c.query("INSERT INTO editorial_audit_events(id,actor_user_id,entity_id,action,payload,created_at) VALUES($1,$2,$3,'import.publication_policy_authorized',$4::jsonb,NOW())",
        [crypto.randomUUID(),adminId,jobId,JSON.stringify({creditCost})]);
    }
    const selected=await c.query<{id:string;extracted_text:string}>(`SELECT id,extracted_text FROM raw_laud_documents
      WHERE metadata_json->>'importJobId'=$1 AND commercial_report_id IS NULL AND commercial_status='unlinked'
        AND ocr_status='done' AND extraction_status='done' AND quality_status IN ('passed','needs_review')
      ORDER BY created_at,id LIMIT $2 FOR UPDATE SKIP LOCKED`,[jobId,limit]);
    for(const row of selected.rows)await createImportedDraft(c,row.id,jobId,adminId,creditCost,extractCatalogPreview(row.extracted_text??""));
    const remaining=await c.query<{n:string}>(`SELECT COUNT(*)::text AS n FROM raw_laud_documents
      WHERE metadata_json->>'importJobId'=$1 AND commercial_report_id IS NULL AND commercial_status='unlinked'
      AND ocr_status='done' AND extraction_status='done' AND quality_status IN ('passed','needs_review')`,[jobId]);
    return {kind:"prepared",created:selected.rowCount??0,remaining:Number(remaining.rows[0]?.n??0)} as const;
  });
}

export async function completeImport(jobId:string,reservationId:string,storagePath:string,pages:ExtractedPage[]){
  return withTransaction(async c=>{
    if(!await lockActiveJob(c,jobId))return {kind:"unauthorized"} as const;
    const locked=await c.query<ImportReservation>("SELECT * FROM raw_laud_import_uploads WHERE id=$1 AND job_id=$2 FOR UPDATE",[reservationId,jobId]);
    const row=locked.rows[0];if(!row)return {kind:"not_found"} as const;
    if(row.document_id)return {kind:row.result!,documentId:row.document_id} as const;
    let assessment=pages.length?assessRecovery(pages,{pageCount:null,text:null,oldPages:[]}):null;
    let accepted=assessment?.accept===true;
    const text=pages.length?joinRecoveryPages(pages):null;
    const preview=accepted&&assessment?.accept?assessment.preview:extractCatalogPreview(text??"");
    const quality=accepted&&assessment?.accept?assessment.qualityStatus:pages.length?"needs_review":"failed";
    const notes=accepted&&assessment?.accept?[...assessment.notes]:["Extração insuficiente; conferir ou repetir o OCR antes de aprovar."];
    const metadata={catalogPreview:preview,doclingRecovery:{version:RECOVERY_VERSION,status:accepted?"done":pages.length?"needs_review":"failed",processedAt:new Date().toISOString()},importJobId:jobId};
    const r=await c.query<{id:string}>(`INSERT INTO raw_laud_documents(checksum_sha256,original_filename,archived_path,size_bytes,page_count,
      detected_text_pages,detected_sparse_pages,ocr_applied,ocr_status,extraction_status,quality_status,quality_notes,extracted_text,text_character_count,metadata_json,
      approval_status,commercial_status,analysis_status,embedding_status)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,'pending','unlinked','pending','pending')
      ON CONFLICT(checksum_sha256) DO NOTHING RETURNING id`,
      [row.checksum_sha256,row.filename,storagePath,row.size_bytes,pages.length||null,
        pages.filter(p=>p.qualityStatus==="textual").length,pages.filter(p=>p.qualityStatus!=="textual").length,accepted,
        accepted?"done":"failed",accepted?"done":"failed",quality,notes,text,pages.reduce((n,p)=>n+p.characterCount,0),JSON.stringify(metadata)]);
    let id=r.rows[0]?.id;const imported=!!id;
    if(!id)id=(await c.query<{id:string}>("SELECT id FROM raw_laud_documents WHERE checksum_sha256=$1",[row.checksum_sha256])).rows[0]?.id;
    if(!id)throw Error("Import record unavailable");
    if(imported){
      for(const p of pages)await c.query("INSERT INTO raw_laud_pages(document_id,page_number,text_content,character_count,alphanumeric_ratio,quality_status) VALUES($1,$2,$3,$4,$5,$6)",[id,p.pageNumber,p.text,p.characterCount,p.alphanumericRatio,p.qualityStatus]);
      for(const ch of recoveryChunks(pages))await c.query("INSERT INTO raw_laud_chunks(document_id,chunk_index,page_start,page_end,text_content) VALUES($1,$2,$3,$4,$5)",[id,ch.index,ch.pageStart,ch.pageEnd,ch.text]);
      await c.query("INSERT INTO raw_laud_sources(document_id,source_path,relative_path) VALUES($1,$2,$3) ON CONFLICT (source_path) DO NOTHING",[id,`import://${row.source_key}/${row.checksum_sha256.trim()}`,row.filename]);
      // A draft with structured, non-identifying fields saves editorial time.
      // Never automatically treat raw PDFs as sanitized, malware-free, or publishable.
      if(accepted && env.EDITORIAL_STORE==="database"){
        const settings=(await c.query<{admin_id:string;auto_publish_credit_cost:number|null}>("SELECT admin_id,auto_publish_credit_cost FROM raw_laud_import_jobs WHERE id=$1",[jobId])).rows[0]!;
        await createImportedDraft(c,id,jobId,settings.admin_id,settings.auto_publish_credit_cost,preview);
      }

    }
    const kind=imported?"imported":"duplicate";
    await c.query("UPDATE raw_laud_import_uploads SET document_id=$2,result=$3 WHERE id=$1",[row.id,id,kind]);
    return {kind,documentId:id,ocrStatus:imported?(accepted?"done":"failed"):null} as const;
  });
}
