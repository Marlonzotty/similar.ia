import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID,createHash} from "node:crypto";
import Fastify from "fastify";
import {registerAuthPlugin} from "../auth/plugin";
import {createSession} from "../auth/store";
import {registerImportRoutesWithStorage} from "./import-routes";
import {queryDatabase,closeDatabase} from "../../db/client";
import {publishEligibleImportedReport} from "./import-auto-publication";
import {listRawLauds} from "./repository";
import type {Report} from "@similiaria/domain";
import {env} from "../../config/env";

test("private batch authorization, duplicate boundary, OCR drafts, failed PDF, only eligible publication",async()=>{
  assert.equal(env.NODE_ENV,"test");
  assert.ok(["localhost","127.0.0.1"].includes(new URL(env.DATABASE_URL).hostname),"disposable local database only");
  assert.equal(env.EDITORIAL_STORE,"database");
  const ids={admin:randomUUID(),reviewer:randomUUID(),client:randomUUID(),other:randomUUID()};
  const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
  const checksums=[hash("fixture-one"),hash("fixture-two"),hash("fixture-three")];
  const app=Fastify();
  registerAuthPlugin(app);
  let verifyAllowed=true;
  await registerImportRoutesWithStorage(app,{
    sign:async (checksum,size)=>({url:"https://fixture.r2.cloudflarestorage.com/fixture.pdf",headers:{"content-type":"application/pdf","content-length":String(size),"if-none-match":"*"}}),
    verify:async (checksum,size)=>{if(!verifyAllowed)throw Error("bad object");return "r2://fixture/"+checksum+".pdf";}
  });
  try{
    for(const [role,id] of Object.entries(ids)){
      await queryDatabase("INSERT INTO app_users(id,name,email,password_hash,email_verified) VALUES($1,'Fixture',$2,'fixture',true)",[id,id+"@fixture.test"]);
      if(role!=="client")await queryDatabase("INSERT INTO app_user_staff(user_id,role) VALUES($1,$2)",[id,role==="reviewer"?"reviewer":"admin"]);
    }
    const bearer=(id:string)=>({authorization:"Bearer "+createSession(id).token});
    const admin=bearer(ids.admin),other=bearer(ids.other),reviewer=bearer(ids.reviewer),client=bearer(ids.client);
    const post=(url:string,headers:Record<string,string>,payload?:unknown)=>app.inject({method:"POST",url,headers,payload:payload as any});
    assert.equal((await post("/api/v1/admin/import-jobs",reviewer,{})).statusCode,403);
    assert.equal((await post("/api/v1/admin/import-jobs",client,{})).statusCode,403);
    assert.equal((await post("/api/v1/admin/import-jobs",admin,{autoPublishCreditCost:0})).statusCode,400);
    const job=(await post("/api/v1/admin/import-jobs",admin,{autoPublishCreditCost:3})).json();
    assert.match(job.token,/^imp_[a-f0-9]{64}$/);
    assert.equal((await queryDatabase("SELECT token_hash FROM raw_laud_import_jobs WHERE id=$1",[job.id])).rows[0].token_hash,hash(job.token));
    const worker={authorization:"Bearer "+job.token};
    const otherWorker={authorization:"Bearer "+(await post("/api/v1/admin/import-jobs",other,{})).json().token};
    const input={checksum:checksums[0]!,size:100,filename:"ficticio.pdf",sourceKey:"fixture1"};
    assert.equal((await post("/api/v1/admin/import-jobs",worker,{})).statusCode,401);
    assert.equal((await post("/api/v1/import-jobs/reserve",admin,input)).statusCode,401);
    const reserved=(await post("/api/v1/import-jobs/reserve",worker,input)).json();
    assert.equal(reserved.kind,"reserved");
    assert.equal((await post("/api/v1/import-jobs/reserve",worker,input)).json().reservationId,reserved.reservationId);
    const text="CBO: 7825-10\nCNAE: 10.11-2/01\nLaudo fictício com texto técnico suficiente para conferência e análise de exposição a ruído. Nenhuma informação pessoal verdadeira.";
    const pages=[{pageNumber:1,text,characterCount:text.length,alphanumericRatio:0.8,qualityStatus:"textual"}];
    const completePayload={reservationId:reserved.reservationId,pages};
    assert.equal((await post("/api/v1/import-jobs/complete",otherWorker,completePayload)).statusCode,404);
    verifyAllowed=false;
    assert.equal((await post("/api/v1/import-jobs/complete",worker,completePayload)).statusCode,409);
    assert.equal((await queryDatabase("SELECT id FROM raw_laud_documents WHERE checksum_sha256=$1",[checksums[0]])).rowCount,0);
    verifyAllowed=true;
    const completed=(await post("/api/v1/import-jobs/complete",worker,completePayload)).json();
    assert.equal(completed.kind,"imported");
    assert.equal(completed.ocrStatus,"done");
    assert.equal((await post("/api/v1/import-jobs/complete",worker,completePayload)).json().documentId,completed.documentId);
    assert.equal((await post("/api/v1/import-jobs/reserve",otherWorker,input)).json().kind,"duplicate");
    const raw=(await queryDatabase("SELECT * FROM raw_laud_documents WHERE id=$1",[completed.documentId])).rows[0];
    assert.equal(raw.approval_status,"pending");assert.equal(raw.commercial_status,"draft");
    assert.equal(raw.metadata_json.catalogPreview.cboCode,"7825-10");
    const draft=(await queryDatabase<{snapshot:Report}>("SELECT snapshot FROM editorial_reports WHERE id=$1",[raw.commercial_report_id])).rows[0]!.snapshot;
    assert.equal(draft.status,"draft");assert.equal(draft.hasPersonalData,true);assert.equal(draft.file.uploaded,false);assert.equal(draft.creditCost,3);
    let publicationCalls=0;
    const publish=async()=>{publicationCalls++;return {kind:"success",report:{...draft,status:"published"}} as any;};
    assert.equal(await publishEligibleImportedReport(draft,publish),null);
    let approved:Report={...draft,status:"approved",hasPersonalData:false,isSensitive:false,anonymizationStatus:"sanitized",file:{...draft.file,uploaded:true,malwareScanStatus:"clean"}};
    assert.equal(await publishEligibleImportedReport(approved,publish),null,"raw approval remains required");
    await queryDatabase("UPDATE raw_laud_documents SET approval_status='approved' WHERE id=$1",[completed.documentId]);
    assert.equal(await publishEligibleImportedReport({...approved,hasPersonalData:true},publish),null);
    assert.equal(await publishEligibleImportedReport({...approved,creditCost:4},publish),null);
    assert.equal((await publishEligibleImportedReport(approved,publish))?.status,"published");
    assert.equal(publicationCalls,1);
    const reserve2=(await post("/api/v1/import-jobs/reserve",worker,{...input,checksum:checksums[1],sourceKey:"fixture2"})).json();
    const failed=(await post("/api/v1/import-jobs/complete",worker,{reservationId:reserve2.reservationId,pages:[]})).json();
    assert.equal(failed.ocrStatus,"failed");
    assert.ok((await listRawLauds({query:"ficticio",page:1,pageSize:50,role:"admin"})).items.some(x=>x.id===failed.documentId&&x.extractionStatus==="failed"));
    assert.ok(!(await listRawLauds({query:"ficticio",page:1,pageSize:50,role:"reviewer"})).items.some(x=>x.id===failed.documentId));
    // Expiry and renewal stop the upload credential, not the approved editorial policy.
    await queryDatabase("UPDATE raw_laud_import_jobs SET expires_at=NOW()-interval '1 minute' WHERE id=$1",[job.id]);
    assert.equal((await post("/api/v1/import-jobs/reserve",worker,input)).statusCode,401);
    assert.equal((await publishEligibleImportedReport(approved,publish))?.status,"published");
    const replacement=(await post("/api/v1/admin/import-jobs",admin,{})).json();
    const replacementWorker={authorization:"Bearer "+replacement.token};
    assert.equal((await post("/api/v1/import-jobs/reserve",replacementWorker,input)).json().kind,"duplicate");
    assert.equal((await publishEligibleImportedReport(approved,publish))?.status,"published");
    // Simulate a document imported before the editorial store was enabled.
    const res3=(await post("/api/v1/import-jobs/reserve",replacementWorker,{...input,checksum:checksums[2],sourceKey:"fixture3"})).json();
    const completed3=(await post("/api/v1/import-jobs/complete",replacementWorker,{reservationId:res3.reservationId,pages})).json();
    const previous=(await queryDatabase("SELECT commercial_report_id FROM raw_laud_documents WHERE id=$1",[completed3.documentId])).rows[0].commercial_report_id;
    await queryDatabase("UPDATE raw_laud_documents SET commercial_report_id=NULL,commercial_status='unlinked' WHERE id=$1",[completed3.documentId]);
    await queryDatabase("DELETE FROM editorial_audit_events WHERE entity_id=$1",[previous]);
    await queryDatabase("DELETE FROM editorial_reports WHERE id=$1",[previous]);
    const route="/api/v1/admin/import-jobs/"+replacement.id+"/prepare-editorial";
    const policy={authorizePublication:true,creditCost:3,limit:10};
    assert.equal((await post(route,client,policy)).statusCode,403);
    assert.equal((await post(route,reviewer,policy)).statusCode,403);
    assert.equal((await post(route,replacementWorker,policy)).statusCode,401);
    assert.equal((await post(route,other,policy)).statusCode,404);
    assert.equal((await post(route,admin,{creditCost:3})).statusCode,400);
    const list=(headers:Record<string,string>)=>app.inject({method:"GET",url:"/api/v1/admin/import-jobs",headers});
    assert.equal((await list(client)).statusCode,403);
    assert.equal((await list(replacementWorker)).statusCode,401);
    const before=(await list(admin)).json();
    assert.equal(before.jobs.find((j:any)=>j.id===replacement.id).pending,1);
    assert.ok(!before.jobs.some((j:any)=>j.token||j.token_hash));
    assert.ok(!(await list(other)).json().jobs.some((j:any)=>j.id===replacement.id));
    assert.equal((await post(route,admin,policy)).json().created,1);
    assert.equal((await post(route,admin,policy)).json().created,0);
    assert.equal((await list(admin)).json().jobs.find((j:any)=>j.id===replacement.id).pending,0);
    assert.equal((await post(route,admin,{...policy,creditCost:4})).statusCode,409);
    const backfilled=(await queryDatabase("SELECT commercial_report_id,approval_status,commercial_status FROM raw_laud_documents WHERE id=$1",[completed3.documentId])).rows[0];
    assert.equal(backfilled.approval_status,"pending");assert.equal(backfilled.commercial_status,"draft");
    const draft3=(await queryDatabase<{snapshot:Report}>("SELECT snapshot FROM editorial_reports WHERE id=$1",[backfilled.commercial_report_id])).rows[0]!.snapshot;
    assert.equal(draft3.status,"draft");assert.equal(draft3.file.uploaded,false);assert.equal(draft3.hasPersonalData,true);
    assert.equal(await publishEligibleImportedReport(draft3,publish),null);
    await queryDatabase("DELETE FROM editorial_audit_events WHERE entity_id=$1",[replacement.id]);
    await post("/api/v1/admin/import-jobs/revoke",admin,{});
    assert.equal((await post("/api/v1/import-jobs/reserve",replacementWorker,input)).statusCode,401);
    assert.equal((await publishEligibleImportedReport(approved,publish))?.status,"published");
    // Policy cancellation is separate, admin-only and scoped to the authorizing account.
    assert.equal((await post("/api/v1/admin/import-jobs/revoke-publication",reviewer,{})).statusCode,403);
    assert.equal((await post("/api/v1/admin/import-jobs/revoke-publication",worker,{})).statusCode,401);
    assert.equal((await post("/api/v1/admin/import-jobs/revoke-publication",other,{})).statusCode,200);
    assert.equal((await publishEligibleImportedReport(approved,publish))?.status,"published");
    const fresh=(await post("/api/v1/admin/import-jobs",admin,{})).json();
    assert.equal((await post("/api/v1/admin/import-jobs/revoke-publication",admin,{})).statusCode,200);
    assert.equal(await publishEligibleImportedReport(approved,publish),null);
    assert.equal((await post(route,admin,policy)).statusCode,409);
    assert.equal((await post("/api/v1/import-jobs/reserve",{authorization:"Bearer "+fresh.token},input)).json().kind,"duplicate");
  }finally{
    await app.close();
    // This suite requires a disposable DB; clean its fixture records without touching anything else.
    const drafts=(await queryDatabase("SELECT commercial_report_id FROM raw_laud_documents WHERE checksum_sha256=ANY($1::text[])",[checksums])).rows.map(x=>x.commercial_report_id).filter(Boolean);
    await queryDatabase("DELETE FROM raw_laud_import_uploads WHERE job_id IN(SELECT id FROM raw_laud_import_jobs WHERE admin_id=ANY($1::uuid[]))",[Object.values(ids)]);
    await queryDatabase("DELETE FROM raw_laud_import_jobs WHERE admin_id=ANY($1::uuid[])",[Object.values(ids)]);
    await queryDatabase("DELETE FROM raw_laud_documents WHERE checksum_sha256=ANY($1::text[])",[checksums]);
    await queryDatabase("DELETE FROM editorial_audit_events WHERE entity_id=ANY($1::text[])",[drafts]);
    await queryDatabase("DELETE FROM editorial_reports WHERE id=ANY($1::text[])",[drafts]);
    await queryDatabase("DELETE FROM credit_wallets WHERE user_id=ANY($1::text[])",[Object.values(ids)]);
    await queryDatabase("DELETE FROM app_users WHERE id=ANY($1::uuid[])",[Object.values(ids)]);
    await closeDatabase();
  }
});
