import {createHash} from "node:crypto";
import {createReadStream} from "node:fs";
import {readdir,stat,readFile,mkdtemp,rm} from "node:fs/promises";
import {basename,resolve,relative} from "node:path";
import {tmpdir} from "node:os";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {z} from "zod";
import {assessRecovery,parseRecoveryPages} from "../modules/ingestion/docling-recovery";
const exec=promisify(execFile);
const MAX=200*1024*1024;
const configSchema=z.object({apiBaseUrl:z.string().url(),token:z.string().regex(/^imp_[a-f0-9]{64}$/u)}).passthrough();
const entrySchema=z.object({path:z.string().min(1),filename:z.string().min(1).max(255),sourceKey:z.string().regex(/^[A-Za-z0-9_-]{1,200}$/u)}).strict();
type Entry=z.infer<typeof entrySchema>;
const argv=process.argv.slice(2);
const has=(s:string)=>argv.includes(s);
const val=(s:string)=>has(s)?argv[argv.indexOf(s)+1]:undefined;
async function walk(root:string,dir=root):Promise<Entry[]>{
  const entries=await readdir(dir,{withFileTypes:true});const out:Entry[]=[];
  for(const e of entries.sort((a,b)=>a.name.localeCompare(b.name))){
    const path=resolve(dir,e.name);
    if(e.isDirectory())out.push(...await walk(root,path));
    else if(e.isFile() && /\.pdf$/iu.test(e.name))out.push({path,filename:e.name,sourceKey:createHash("sha256").update(relative(root,path)).digest("hex")});
  }return out;
}
async function checksum(path:string){
  const h=createHash("sha256");let bytes=0;
  for await(const part of createReadStream(path)){bytes+=part.length;if(bytes>MAX)throw Error("PDF too large");h.update(part);}
  if(!bytes)throw Error("Empty file");
  return {checksum:h.digest("hex"),size:bytes};
}
function sanitizedFilename(name:string){return name.replace(/[/\\\x00-\x1f\x7f]/gu,"_").slice(0,250).replace(/\.pdf$/iu,"")+".pdf";}
async function main(){
  const configPath=val("--config"),source=val("--source"),manifest=val("--manifest");
  if(Number(!!source)+Number(!!manifest)!==1)throw Error("Select source or manifest");
  const entries=source?await walk(resolve(source)):z.array(entrySchema).parse(JSON.parse(await readFile(manifest!,"utf8")));
  const limit=has("--limit")?Number(val("--limit")):undefined;
  if(limit!==undefined&&(!Number.isInteger(limit)||limit<1||limit>1500))throw Error("Limit invalid");
  if(has("--apply")&&(has("--all")===(limit!==undefined)))throw Error("Select --all or --limit");
  const selected=entries.slice(0,limit??entries.length);
  console.log(JSON.stringify({event:"inventory",files:entries.length,selected:selected.length}));
  if(!has("--apply"))return;
  if(!configPath)throw Error("Private authorization file required");
  const config=configSchema.parse(JSON.parse(await readFile(configPath,"utf8")));
  const base=new URL(config.apiBaseUrl);
  if(base.protocol!=="https:"||base.username||base.password||base.pathname!=="/"||base.search||base.hash)throw Error("HTTPS API origin required");
  const python=process.env.DOCLING_PYTHON,artifacts=process.env.DOCLING_ARTIFACTS_PATH;
  if(!python||!artifacts)throw Error("Docling configuration required");
  const root=basename(process.cwd()).toLowerCase()==="api"?resolve(process.cwd(),"../.."):process.cwd();
  const helper=resolve(root,"scripts/docling_extract.py");
  async function post(route:string,body:unknown){
    const response=await fetch(new URL(route,base),{method:"POST",redirect:"error",headers:{authorization:`Bearer ${config.token}`,"content-type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(180_000)});
    if(!response.ok)throw Object.assign(Error("API rejected request"),{status:response.status});
    return response.json() as Promise<any>;
  }
  const counts={imported:0,duplicate:0,ocrFailed:0,failed:0};
  for(const [index,entry] of selected.entries()){
    const temp=await mkdtemp(resolve(tmpdir(),"similar-import-"));
    try{
      const path=resolve(entry.path);
      if(!(await stat(path)).isFile())throw Error("Not a file");
      const input={...await checksum(path),filename:sanitizedFilename(entry.filename),sourceKey:entry.sourceKey};
      let reserve=await post("/api/v1/import-jobs/reserve",input);
      if(reserve.kind==="duplicate"){counts.duplicate++;console.log(JSON.stringify({event:"document",index:index+1,status:"duplicate"}));continue;}
      if(reserve.kind!=="reserved")throw Error("Unexpected reservation");
      let pages:ReturnType<typeof parseRecoveryPages>=[];
      try{
        const output=resolve(temp,"pages.jsonl");
        const childEnv:NodeJS.ProcessEnv={ PYTHONUTF8: "1" };
        for(const k of ["PATH","HOME","SystemRoot","WINDIR","TEMP","TMPDIR","TESSDATA_PREFIX","LANG","LC_ALL"])if(process.env[k])childEnv[k]=process.env[k];
        await exec(python,[helper,path,output,"--artifacts",resolve(artifacts),"--max-pages","500"],{env:childEnv,timeout:30*60_000,maxBuffer:2*1024*1024,windowsHide:true});
        if((await stat(output)).size>18*1024*1024)throw Error("OCR output too large");
        pages=parseRecoveryPages(await readFile(output,"utf8"));
      }catch{ /* retain original as failed/needs review rather than invent text */ }
      // Optional strict mode: keep unreadable documents local for retry, rather than recording an empty extraction.
      if(has("--require-ocr")&&(!pages.length||!assessRecovery(pages,{pageCount:null,text:null,oldPages:[]}).accept)){
        counts.ocrFailed++;console.log(JSON.stringify({event:"document",index:index+1,status:"ocr_pending_retry"}));continue;
      }
      // Refresh expiration after OCR and recheck duplicates before any upload.
      reserve=await post("/api/v1/import-jobs/reserve",input);
      if(reserve.kind==="duplicate"){counts.duplicate++;console.log(JSON.stringify({event:"document",index:index+1,status:"duplicate"}));continue;}
      if(reserve.kind!=="reserved")throw Error("Unexpected reservation");
      const url=new URL(reserve.upload.url);
      if(url.protocol!=="https:" || !url.hostname.endsWith(".r2.cloudflarestorage.com")||url.username||url.password)throw Error("Unexpected storage host");
      const headers=reserve.upload.headers;
      if(headers?.["content-type"]!=="application/pdf"||headers?.["content-length"]!==String(input.size)||headers?.["if-none-match"]!=="*")throw Error("Unexpected upload constraints");
      const put=await fetch(url,{method:"PUT",redirect:"error",headers:{"content-type":"application/pdf","content-length":String(input.size),"if-none-match":"*"},
        body:createReadStream(path) as any,duplex:"half",signal:AbortSignal.timeout(10*60_000)} as RequestInit);
      if(!put.ok&&put.status!==412)throw Error("Storage rejected upload");
      await put.body?.cancel();
      const final=await post("/api/v1/import-jobs/complete",{reservationId:reserve.reservationId,pages});
      if(final.kind==="duplicate")counts.duplicate++;
      else if(final.kind==="imported"){counts.imported++;if(final.ocrStatus!=="done")counts.ocrFailed++;}
      else throw Error("Unexpected completion");
      console.log(JSON.stringify({event:"document",index:index+1,status:final.kind,ocr:final.ocrStatus??null}));
    }catch(error){counts.failed++;console.log(JSON.stringify({event:"document",index:index+1,status:"failed"}));if((error as {status?:number})?.status===401)break;}
    finally{await rm(temp,{recursive:true,force:true});}
  }
  console.log(JSON.stringify({event:"complete",...counts}));
  if(counts.failed||counts.ocrFailed)process.exitCode=2;
}
main().catch(()=>{console.error("Importação não iniciada; confira argumentos, configuração privada e conectividade.");process.exitCode=1;});
