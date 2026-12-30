import type { FastifyInstance,FastifyRequest,FastifyReply } from "fastify";
import { z } from "zod";
import { parseRecoveryPages } from "./docling-recovery";
import { authenticateImportJob,completeImport,getImportReservation,issueImportJob,listImportedBacklogs,prepareImportedBacklog,reserveImport,revokeImportJobs,revokeImportPublicationPolicies } from "./import-repository";
import { MAX_IMPORT_BYTES,signImportPdf,verifyImportedPdf } from "./import-storage";

const uuid=z.string().uuid();
const reserveSchema=z.object({
  checksum:z.string().regex(/^[a-f0-9]{64}$/u),
  size:z.number().int().min(1).max(MAX_IMPORT_BYTES),
  filename:z.string().trim().min(1).max(255).regex(/^[^/\\\x00-\x1f\x7f]+\.pdf$/iu),
  sourceKey:z.string().min(1).max(200).regex(/^[a-zA-Z0-9_-]+$/u)
}).strict();
const completeSchema=z.object({
  reservationId:uuid,
  pages:z.array(z.object({
    pageNumber:z.number().int().min(1).max(500),
    text:z.string().max(500_000),
    characterCount:z.number().int().nonnegative(),alphanumericRatio:z.number().min(0).max(1),
    qualityStatus:z.enum(["textual","sparse","empty","low_quality"])
  }).strict()).max(500)
}).strict();

export async function registerImportRoutes(app:FastifyInstance) {
  return registerImportRoutesWithStorage(app,{sign:signImportPdf,verify:verifyImportedPdf});
}
export async function registerImportRoutesWithStorage(app:FastifyInstance,storage:{sign:typeof signImportPdf;verify:typeof verifyImportedPdf}) {
  app.post("/api/v1/admin/import-jobs",{preHandler:app.requireRole({allow:["admin"]})},async(request,reply)=>{
    if(!uuid.safeParse(request.currentUser?.id).success)return reply.code(403).send({message:"Use uma conta administrativa verificada."});
    const body=z.object({autoPublishCreditCost:z.number().int().min(1).max(100).nullable().optional()}).strict().safeParse(request.body??{});
    if(!body.success)return reply.code(400).send({message:"O custo de publicação precisa ser de 1 a 100 créditos."});
    try{
      const job=await issueImportJob(request.currentUser!.id,body.data.autoPublishCreditCost??null);
      if(!job)return reply.code(403).send({message:"Conta administrativa verificada obrigatória."});
      return reply.header("cache-control","no-store").code(201).send(job);
    }catch{return reply.code(503).send({message:"Importador indisponível. Verifique a migração e configuração."});}
  });
  app.get("/api/v1/admin/import-jobs",{preHandler:app.requireRole({allow:["admin"]})},async(request,reply)=>{
    if(!uuid.safeParse(request.currentUser?.id).success)return reply.code(403).send({message:"Conta administrativa verificada obrigatória."});
    try{return reply.header("cache-control","no-store").send(await listImportedBacklogs(request.currentUser!.id));}
    catch{return reply.code(503).send({message:"Não foi possível consultar lotes."});}
  });
  app.post("/api/v1/admin/import-jobs/:id/prepare-editorial",{preHandler:app.requireRole({allow:["admin"]})},async(request,reply)=>{
    if(!uuid.safeParse(request.currentUser?.id).success)return reply.code(403).send({message:"Conta administrativa verificada obrigatória."});
    const params=z.object({id:uuid}).safeParse(request.params);
    const body=z.object({authorizePublication:z.literal(true),creditCost:z.number().int().min(1).max(100),limit:z.number().int().min(1).max(100).default(100)}).strict().safeParse(request.body);
    if(!params.success||!body.success)return reply.code(400).send({message:"Lote ou custo inválido."});
    try{
      const result=await prepareImportedBacklog(request.currentUser!.id,params.data.id,body.data.creditCost,body.data.limit);
      if(result.kind==="unavailable")return reply.code(503).send({message:"Configure armazenamento editorial persistente."});
      if(result.kind==="not_found")return reply.code(404).send({message:"Lote não encontrado."});
      if(result.kind==="conflict")return reply.code(409).send({message:"Política revogada ou custo diferente."});
      if(result.kind==="invalid")return reply.code(400).send({message:"Custo ou limite inválido."});
      return result;
    }catch{return reply.code(503).send({message:"Não foi possível preparar a fila editorial."});}
  });
  app.post("/api/v1/admin/import-jobs/revoke",{preHandler:app.requireRole({allow:["admin"]})},async(request,reply)=>{
    if(!uuid.safeParse(request.currentUser?.id).success)return reply.code(403).send({message:"Conta administrativa obrigatória."});
    try{await revokeImportJobs(request.currentUser!.id);return {revoked:true};}
    catch{return reply.code(503).send({message:"Não foi possível revogar o lote."});}
  });
  app.post("/api/v1/admin/import-jobs/revoke-publication",{preHandler:app.requireRole({allow:["admin"]})},async(request,reply)=>{
    if(!uuid.safeParse(request.currentUser?.id).success)return reply.code(403).send({message:"Conta administrativa obrigatória."});
    try{await revokeImportPublicationPolicies(request.currentUser!.id);return {revoked:true};}
    catch{return reply.code(503).send({message:"Não foi possível cancelar a publicação automática."});}
  });
  const jobs=new WeakMap<FastifyRequest,string>();
  const authorize=async(request:FastifyRequest,reply:FastifyReply)=>{
    try{
      const job=await authenticateImportJob(request.headers.authorization);
      if(!job){await reply.code(401).send({message:"Autorização de importação inválida ou vencida."});return;}
      jobs.set(request,job);
    }catch{await reply.code(503).send({message:"Importador indisponível."});}
  };
  app.post("/api/v1/import-jobs/reserve",{onRequest:authorize,bodyLimit:4096},async(request,reply)=>{
    try{
      const job=jobs.get(request);
      if(!job)return reply.code(401).send({message:"Autorização de importação inválida ou vencida."});
      const input=reserveSchema.safeParse(request.body);
      if(!input.success)return reply.code(400).send({message:"Dados do PDF inválidos."});
      const result=await reserveImport(job,input.data);
      if(result.kind==="unauthorized")return reply.code(401).send({message:"Autorização vencida."});
      if(result.kind==="limit")return reply.code(409).send({message:"Limite de documentos/tamanho do lote atingido."});
      if(result.kind==="conflict")return reply.code(409).send({message:"Reserva do PDF não corresponde."});
      if(result.kind==="duplicate")return {kind:"duplicate",documentId:result.documentId};
      const upload=await storage.sign(input.data.checksum,input.data.size);
      return reply.header("cache-control","no-store").send({kind:"reserved",reservationId:result.reservation.id,upload});
    }catch{return reply.code(503).send({message:"Não foi possível preparar a importação."});}
  });
  app.post("/api/v1/import-jobs/complete",{onRequest:authorize,bodyLimit:20*1024*1024},async(request,reply)=>{
    try{
      const job=jobs.get(request);
      if(!job)return reply.code(401).send({message:"Autorização de importação inválida ou vencida."});
      const parsed=completeSchema.safeParse(request.body);
      if(!parsed.success)return reply.code(400).send({message:"Extração inválida."});
      let pages;
      try{pages=parsed.data.pages.length?parseRecoveryPages(parsed.data.pages.map(p=>JSON.stringify(p)).join("\n")):[];}
      catch{return reply.code(400).send({message:"Páginas inválidas."});}
      const reservation=await getImportReservation(job,parsed.data.reservationId);
      if(!reservation)return reply.code(404).send({message:"Reserva não encontrada."});
      if(reservation.document_id)return {kind:reservation.result,documentId:reservation.document_id};
      let path;
      try{path=await storage.verify(reservation.checksum_sha256.trim(),Number(reservation.size_bytes));}
      catch{return reply.code(409).send({message:"O PDF no armazenamento não corresponde ao original informado."});}
      const result=await completeImport(job,reservation.id,path,pages);
      if(result.kind==="unauthorized")return reply.code(401).send({message:"Autorização vencida."});
      if(result.kind==="not_found")return reply.code(404).send({message:"Reserva não encontrada."});
      return result;
    }catch{return reply.code(503).send({message:"Não foi possível concluir a importação."});}
  });
}
