import {advanceTradeMirror} from "./trade-mirror-task.mjs";
import {advanceBusinessPage} from "./business-page-queue.mjs";
import {advanceProfile} from "./profile-queue.mjs";
import {runDiscoveryTask} from "./discovery-task.mjs";
import {runTradeTask} from "./trade-task.mjs";
import {verifyRegistry} from "./registry-queue.mjs";
import {persistReport} from "./report.mjs";
import {verifyQueue} from "./source-queue.mjs";
import {persistPriority} from "./lead-priority.mjs";
import {processLeadExtraction} from "./lead-extraction.mjs";
import {persistDossier} from "./dossier.mjs";
import {openStore} from "./d1-store.mjs";
import {control} from "./control.mjs";
import {guardedRequest} from "./guarded-ai.mjs";
import runner from "../server/research-runner.cjs";
import loop from "../server/research-loop.cjs";
import "../scheduler.js";
import "../evidence.js";
export async function tick(env,{transport=globalThis.fetch,signal=AbortSignal.timeout(20000),now=new Date()}={}){
 if(!env.DB||env.RESEARCH_ENABLED!=="true")return {state:"STOP"};
 const gate=control(env.DB);
 if(await gate.stopped()||signal.aborted)return {state:"STOP"};
 const pending=await env.DB.prepare("SELECT id FROM tasks WHERE json_extract(body,'$.state')='ready_for_synthesis' ORDER BY id LIMIT 1").first();
 if(pending)return persistDossier(openStore(env.DB),pending.id);
 const extraction=await env.DB.prepare("SELECT id FROM tasks WHERE json_extract(body,'$.state')='awaiting_source_verification' AND COALESCE(json_extract(body,'$.leadExtractionAttempted'),0)=0 ORDER BY id LIMIT 1").first();
 if(extraction)return processLeadExtraction(openStore(env.DB),extraction.id);
 const priority=await env.DB.prepare("SELECT id FROM tasks WHERE json_extract(body,'$.state')='lead_review_pending' AND COALESCE(json_extract(body,'$.priorityPrepared'),0)=0 ORDER BY id LIMIT 1").first();
 if(priority)return persistPriority(openStore(env.DB),priority.id);
 if(env.SOURCE_FETCH_ENABLED==="true"){
  let allowedUrls=[];try{allowedUrls=JSON.parse(env.SOURCE_URL_ALLOWLIST||"[]");}catch{}
  if(Array.isArray(allowedUrls)&&allowedUrls.length){
   const source=await env.DB.prepare("SELECT id FROM tasks WHERE json_extract(body,'$.state')='lead_review_pending' AND json_extract(body,'$.priorityPrepared')=1 AND json_extract(body,'$.sourceAttempt') IS NULL AND COALESCE(json_extract(body,'$.registryAttempt'),'')!='inflight' ORDER BY id LIMIT 1").first();
   if(source)return verifyQueue(openStore(env.DB),source.id,{allowedUrls,transport,signal,stopped:()=>gate.stopped()});
  }
 }
 if(env.REGISTRY_LOOKUP_ENABLED==="true"){
  const registry=await env.DB.prepare("SELECT id FROM tasks WHERE json_extract(body,'$.state')='lead_review_pending' AND json_extract(body,'$.priorityPrepared')=1 AND json_extract(body,'$.registryAttempt') IS NULL AND COALESCE(json_extract(body,'$.sourceAttempt'),'')!='inflight' ORDER BY id LIMIT 1").first();
  if(registry)return verifyRegistry(openStore(env.DB),registry.id,{transport,signal,stopped:()=>gate.stopped(),reserve:()=>gate.reserve("gleif",now.toISOString().slice(0,10))});
 }
 const report=await env.DB.prepare("SELECT id FROM tasks WHERE json_extract(body,'$.state')='lead_review_pending' AND json_extract(body,'$.priorityPrepared')=1 AND json_extract(body,'$.report') IS NULL AND COALESCE(json_extract(body,'$.sourceAttempt'),'')!='inflight' AND COALESCE(json_extract(body,'$.registryAttempt'),'')!='inflight' ORDER BY id LIMIT 1").first();
 if(report)return persistReport(openStore(env.DB),report.id);
 if(env.TRADE_LOOKUP_ENABLED==="true"){
  const trade=await env.DB.prepare("SELECT id FROM tasks WHERE json_extract(body,'$.state')='trade_ready' AND COALESCE(json_extract(body,'$.tradeNotBefore'),0)<=? ORDER BY id LIMIT 1").bind(now.getTime()).first();
  if(trade)return runTradeTask(openStore(env.DB),trade.id,{transport,signal,stopped:()=>gate.stopped(),now:now.getTime(),reserve:()=>gate.reserve("comtrade",now.toISOString().slice(0,10))});
 }
 if(env.TRADE_MIRROR_ENABLED==="true"){
  const mirror=await env.DB.prepare("SELECT id FROM tasks WHERE json_extract(body,'$.state')='trade_report_ready' AND json_extract(body,'$.tradeQuery.partner')>0 AND COALESCE(json_extract(body,'$.mirrorAttempt'),'') NOT IN ('inflight','finished') AND EXISTS (SELECT 1 FROM quota WHERE provider='comtrade' AND period=? AND remaining>0) ORDER BY id LIMIT 1").bind(now.toISOString().slice(0,10)).first();
  if(mirror)return advanceTradeMirror(openStore(env.DB),mirror.id,{transport,signal,stopped:()=>gate.stopped(),reserve:()=>gate.reserve("comtrade",now.toISOString().slice(0,10))});
 }
 if(env.COMPANY_DISCOVERY_ENABLED==="true"){
  const discovery=await env.DB.prepare("SELECT id FROM tasks WHERE json_extract(body,'$.state') IN ('discovery_ready','discovery_registry_ready') AND EXISTS (SELECT 1 FROM quota WHERE provider='gleif' AND period=? AND remaining>0) ORDER BY id LIMIT 1").bind(now.toISOString().slice(0,10)).first();
  if(discovery)return runDiscoveryTask(openStore(env.DB),discovery.id,{transport,signal,stopped:()=>gate.stopped(),reserve:()=>gate.reserve("gleif",now.toISOString().slice(0,10))});
 }
 if(env.COMPANY_PROFILE_ENABLED==="true"){
  const profile=await env.DB.prepare("SELECT id FROM tasks WHERE json_extract(body,'$.state')='discovery_report_ready' AND COALESCE(json_extract(body,'$.profileAttempt'),'') NOT IN ('inflight','finished') AND EXISTS (SELECT 1 FROM quota WHERE provider='wikidata' AND period=? AND remaining>0) ORDER BY id LIMIT 1").bind(now.toISOString().slice(0,10)).first();
  if(profile)return advanceProfile(openStore(env.DB),profile.id,{transport,signal,stopped:()=>gate.stopped(),reserve:()=>gate.reserve("wikidata",now.toISOString().slice(0,10))});
 }
 if(env.BUSINESS_PAGE_ENABLED==="true"){
  let allowedUrls=[];try{allowedUrls=JSON.parse(env.SOURCE_URL_ALLOWLIST||"[]");}catch{}
  if(Array.isArray(allowedUrls)&&allowedUrls.length){
   const page=await env.DB.prepare("SELECT id FROM tasks WHERE json_extract(body,'$.state')='discovery_report_ready' AND json_extract(body,'$.profileAttempt')='finished' AND COALESCE(json_extract(body,'$.businessPageAttempt'),'') NOT IN ('inflight','finished') AND EXISTS (SELECT 1 FROM quota WHERE provider='business_page' AND period=? AND remaining>0) ORDER BY id LIMIT 1").bind(now.toISOString().slice(0,10)).first();
   if(page)return advanceBusinessPage(openStore(env.DB),page.id,{allowedUrls,transport,signal,stopped:()=>gate.stopped(),reserve:()=>gate.reserve("business_page",now.toISOString().slice(0,10))});
  }
 }
 const row=await env.DB.prepare("SELECT id FROM tasks WHERE json_extract(body,'$.state')='ready' ORDER BY id LIMIT 1").first();
 if(await gate.stopped()||signal.aborted)return {state:"STOP"};
 if(!row){
  // Read-only reconciliation when no ready research task remains.
  if(env.RC12_RESULT_RECEIPTS_ENABLED==="true"){
   const pending=await env.DB.prepare("SELECT id FROM tasks WHERE json_extract(body,'$.state')='inflight' AND json_type(body,'$.resultExecutionId')='text' AND json_type(body,'$.resultRevisionBefore')='integer' ORDER BY id LIMIT 1").first();
   if(await gate.stopped()||signal.aborted)return {state:"STOP"};
   if(pending){
    const store=openStore(env.DB);
    store.receiptResultEnabled=true;
    return runner.advance({id:pending.id,store,providers:[],scheduler:globalThis.TRCNScheduler,evidence:globalThis.TRCNEvidence,requestAI:async()=>{throw Error("Recovery cannot dispatch AI");},signal});
   }
  }
  return {state:"idle"};
 }
 let providers;
 try{providers=JSON.parse(env.PROVIDER_CONFIG||"[]");}catch{return {state:"HOLD"};}
 if(!Array.isArray(providers)||!providers.length)return {state:"HOLD"};
 const store=openStore(env.DB);
 // Explicit candidate opt-in; never enable receipt writes by default.
 if(env.RC12_RESULT_RECEIPTS_ENABLED==="true"){
  if(typeof store.compareAndSetWithReceipt!=="function"||typeof store.readExecutionReceipt!=="function")return {state:"HOLD"};
  store.receiptResultEnabled=true;
  store.receiptContinuationEnabled=env.RC12_RECEIPT_CONTINUATION_ENABLED==="true";
 }
 const requestAI=guardedRequest(env.DB,now.toISOString().slice(0,10),transport);
 const result=await loop.run({id:row.id,store,signal,recheckControl:async()=>!signal.aborted&&!(await gate.stopped()),advance:()=>runner.advance({id:row.id,store,providers,scheduler:globalThis.TRCNScheduler,evidence:globalThis.TRCNEvidence,requestAI,signal})});
 if(result.state==="ready_for_synthesis"){
  const t=await store.load(row.id);
  if(t?.state==="ready")await store.compareAndSet(row.id,t.revision,{state:"ready_for_synthesis"});
 }
 return {state:result.state};
}
