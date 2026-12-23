import {openStore} from "./d1-store.mjs";
const reply=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
async function authorized(request,env){
 const secret=env.TASK_API_TOKEN;
 const header=request.headers.get("Authorization")||"";
 if(typeof secret!=="string"||secret.length<32||secret.length>256||header.length>263||!header.startsWith("Bearer "))return false;
 const enc=new TextEncoder();
 const [a,b]=await Promise.all([crypto.subtle.digest("SHA-256",enc.encode(secret)),crypto.subtle.digest("SHA-256",enc.encode(header.slice(7)))]);
 let diff=0;const x=new Uint8Array(a),y=new Uint8Array(b);for(let i=0;i<x.length;i++)diff|=x[i]^y[i];return diff===0;
}
async function readBody(request){
 if(!request.body||!/^application\/json(?:;|$)/i.test(request.headers.get("content-type")||""))throw Error("invalid body");
 const reader=request.body.getReader();let size=0,text="";const decoder=new TextDecoder();
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>16384)throw Error("too large");text+=decoder.decode(value,{stream:true});}return JSON.parse(text+decoder.decode());}finally{await reader.cancel().catch(()=>{});}
}
export async function taskApi(request,env){
 if(!await authorized(request,env))return reply({error:"unauthorized"},401);
 const path=new URL(request.url).pathname;
 if(!env.DB)return reply({error:"unavailable"},503);
 const store=openStore(env.DB);
 try{
 if(request.method==="POST"&&path==="/api/tasks/discovery"){
  let body;try{body=await readBody(request);}catch{return reply({error:"invalid body"},400);}
  if(!body||typeof body.id!=="string"||!/^[A-Za-z0-9_-]{1,64}$/.test(body.id)||typeof body.keyword!=="string"||body.keyword.trim().length<3||body.keyword.length>80)return reply({error:"invalid discovery task"},400);
  if(body.country!==undefined&&(typeof body.country!=="string"||!/^[A-Z]{2}$/.test(body.country)))return reply({error:"invalid country"},400);
  const created=await store.createDiscovery(body.id,body.keyword,body.country);
  return reply({id:body.id,created},created?201:409);
 }
 if(request.method==="POST"&&path==="/api/tasks/trade"){
  let body;try{body=await readBody(request);}catch{return reply({error:"invalid body"},400);}
  if(!body||typeof body.id!=="string"||!/^[A-Za-z0-9_-]{1,64}$/.test(body.id)||!body.query)return reply({error:"invalid trade task"},400);
  const q=body.query;
  if(!Number.isInteger(q.year)||q.year<2001||q.year>new Date().getUTCFullYear()||!Number.isInteger(q.reporter)||q.reporter<1||q.reporter>999||!Number.isInteger(q.partner)||q.partner<0||q.partner>999||typeof q.hs!=="string"||!/^\d{4}(\d{2})?$/.test(q.hs)||!["M","X"].includes(q.flow))return reply({error:"invalid trade query"},400);
  const created=await store.createTrade(body.id,q);
  return reply({id:body.id,created},created?201:409);
 }
 if(request.method==="POST"&&path==="/api/tasks"){
  let body;try{body=await readBody(request);}catch{return reply({error:"invalid body"},400);}
  if(!body||typeof body.id!=="string"||!/^[A-Za-z0-9_-]{1,64}$/.test(body.id)||typeof body.prompt!=="string"||!body.prompt.trim()||body.prompt.length>4000)return reply({error:"invalid task"},400);
  const created=await store.create(body.id,body.prompt);
  return reply({id:body.id,created},created?201:409);
 }
 const match=path.match(/^\/api\/tasks\/([A-Za-z0-9_-]{1,64})$/);
 if(request.method==="GET"&&match){
  const t=await store.load(match[1]);
  if(!t)return reply({error:"not found"},404);
  return reply({id:match[1],state:t.state,revision:t.revision,report:t.report||null});
 }
 return reply({error:"not found"},404);
 }catch{return reply({error:"unavailable"},503);}
}
