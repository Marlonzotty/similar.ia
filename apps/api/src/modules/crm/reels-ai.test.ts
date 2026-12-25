import test from "node:test";
import assert from "node:assert/strict";
import Fastify from "fastify";
import { ZodError } from "zod";
import { env } from "../../config/env";
import { registerReelAiRoutes, createReelRateLimiter, reelBrief, reelCaptionBrief } from "./reels-ai";

test("limites por conta e janela global",()=>{
  const allow=createReelRateLimiter();
  for(let i=0;i<12;i++)assert.ok(allow("a",1000));
  assert.equal(allow("a",1000),false);assert.equal(allow("b",1000),true);
  assert.equal(allow("a",601000),true);
});
test("rotas exigem login e enviam somente briefing textual ao provedor configurado",async()=>{
  const oldFetch=globalThis.fetch, oldKey=env.AI_PROVIDER_API_KEY, oldModel=env.REELS_AI_MODEL;
  const app=Fastify();
  app.decorateRequest("currentUser",null);
  app.decorate("authenticate",async (req,reply)=>{
    if(req.headers.authorization!=="Bearer fake-test")return reply.code(401).send({message:"Authentication required"});
    req.currentUser={id:"local-fixture",name:"Fixture",role:"client"} as NonNullable<typeof req.currentUser>;
  });
  app.setErrorHandler((err,_req,reply)=>reply.code(err instanceof ZodError?400:500).send({message:"error"}));
  app.register(registerReelAiRoutes);await app.ready();
  const brief={niche:"Advocacia",topic:"Organização de documentos",audience:"Pessoas antes da primeira consulta",context:"Focar em documentos públicos e na organização por data",goal:"practical",language:"pt-BR",format:"list"};
  const headers={authorization:"Bearer fake-test"};
  const calls: Array<Record<string,unknown>>=[];
  try{
    env.AI_PROVIDER_API_KEY="test-key";
    env.REELS_AI_MODEL="gpt-6-luna";
    globalThis.fetch=async (_url,init)=>{
      const body=JSON.parse(String(init?.body));calls.push(body);
      const result=calls.length===1?{hooks:["Organize documentos antes de começar","Entenda o que reunir","Três passos para organizar documentos"]}:{caption:"Organize documentos e confira as informações.",items:["Separe os arquivos","Confira se estão completos","Organize por data"]};
      return new Response(JSON.stringify({output:[{type:"message",content:[{type:"output_text",text:JSON.stringify(result)}]}]}),{status:200});
    };
    const url="/api/v1/crm/reels/hooks";
    assert.equal((await app.inject({method:"POST",url,payload:brief})).statusCode,401);
    assert.equal((await app.inject({method:"POST",url,headers,payload:{...brief,video:"not permitted"}})).statusCode,400);
    assert.equal((await app.inject({method:"POST",url,headers,payload:{...brief,context:"a".repeat(701)}})).statusCode,400);
    assert.equal((await app.inject({method:"POST",url,headers,payload:{...brief,goal:"inventado"}})).statusCode,400);
    assert.equal(calls.length,0);
    const response=await app.inject({method:"POST",url,headers,payload:brief});
    assert.equal(response.statusCode,200);assert.equal(response.json().hooks.length,3);
    const caption=await app.inject({method:"POST",url:"/api/v1/crm/reels/caption",headers,payload:{...brief,hook:response.json().hooks[2]}});
    assert.equal(caption.statusCode,200);assert.equal(caption.json().items.length,3);
    assert.deepEqual(calls.map(body=>body.max_output_tokens),[100,400]);
    const prompts = calls.map(call=>(call.input as [{content:string},{content:[{text:string}]}]));
    assert.deepEqual(JSON.parse(prompts[0]![1].content[0].text),brief);
    assert.deepEqual(JSON.parse(prompts[1]![1].content[0].text),{...brief,hook:response.json().hooks[2]});
    assert.ok(prompts.every(prompt=>prompt[0].content.includes("Não troque de tema") && prompt[0].content.includes("nem alegue ter pesquisado na web")));
    for(const body of calls){assert.equal(body.store,false);assert.equal(body.model,"gpt-6-luna");assert.deepEqual(body.reasoning,{effort:"none"});assert.equal(JSON.stringify(body).includes("local-fixture"),false);assert.equal(JSON.stringify(body).includes("input_file"),false);}
    env.AI_PROVIDER_API_KEY=undefined;
    assert.equal((await app.inject({method:"POST",url,headers,payload:brief})).statusCode,503);
  }finally{globalThis.fetch=oldFetch;env.AI_PROVIDER_API_KEY=oldKey;env.REELS_AI_MODEL=oldModel;await app.close();}
});

test("briefing antigo continua válido; contexto novo possui limites explícitos",()=>{
  const legacy={niche:"Advocacia",topic:"Documentos",language:"pt-BR",format:"list"};
  assert.equal(reelBrief.safeParse(legacy).success,true);
  assert.equal(reelCaptionBrief.safeParse({...legacy,hook:"Organize seus documentos"}).success,true);
  assert.equal(reelBrief.safeParse({...legacy,audience:"a".repeat(121)}).success,false);
  assert.equal(reelBrief.safeParse({...legacy,context:"a".repeat(701)}).success,false);
  assert.equal(reelBrief.safeParse({...legacy,context:"a".repeat(700),audience:"a".repeat(120),goal:"educate"}).success,true);
});
