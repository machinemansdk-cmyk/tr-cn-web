"use strict";
const {candidateSources}=require("./candidate-sources.cjs");
function researchPrompt(question){
 return JSON.stringify({task:question,outputContract:{format:"JSON object only",summary:"Research findings and uncertainty",leads:[{company:"Actual company name",role:"supplier or buyer",claims:[{url:"Actual HTTPS source URL",quote:"Exact source quotation, at least 20 characters"}]}]},rules:["Return leads: [] if evidence is unavailable.","Do not invent companies, URLs or quotations.","Distinguish unverified findings from confirmed facts.","Do not contact anyone or take external actions."]});
}
// Single task runner. Store must provide durable atomic compareAndSet(id, revision, patch).
// Provider configuration and credentials must originate from trusted server configuration.
async function advance({id,store,providers,scheduler,evidence,requestAI,signal}){
 let task=await store.load(id);
 if(!task||!Array.isArray(task.records))throw Error("invalid task");
 if(signal.aborted)return {state:"STOP"};
 // Recover evidence only; a receipt never authorizes replay of an uncertain AI request.
 if(store.receiptResultEnabled===true&&task.state==="inflight"&&typeof task.resultExecutionId==="string"&&Number.isSafeInteger(task.resultRevisionBefore)){
  if(typeof store.readExecutionReceipt!=="function")return {state:"HOLD",reason:"receipt interface missing"};
  try{
   const receipt=await store.readExecutionReceipt(id,task.resultRevisionBefore,task.resultExecutionId);
   if(signal.aborted)return {state:"STOP"};
   if(receipt?.state==="RECEIPT_MATCH"&&receipt.executionId===task.resultExecutionId&&receipt.taskId===id&&receipt.revisionBefore===task.resultRevisionBefore&&receipt.revisionAfter===task.resultRevisionBefore+1&&receipt.currentRevision===receipt.revisionAfter)return {state:"HOLD",reason:"persisted receipt found; control recheck required",receipt};
  }catch{return {state:"HOLD",reason:"receipt lookup failed"};}
  return {state:"HOLD",reason:"persisted request outcome uncertain"};
 }
 if(["inflight","HOLD","completed"].includes(task.state))return {state:task.state==="inflight"?"HOLD":task.state};
 const review=evidence.review(task.records);
 const plan=scheduler.next({state:task.state,chinaEvidence:review.records.some(x=>x.region==="china"),internationalEvidence:review.records.some(x=>x.region==="international")},providers,signal.aborted);
 if(plan.state==="ready_for_synthesis"){
  if(review.state!=="ready_for_synthesis")return {state:"HOLD",reason:"independence not established"};
  return {state:"ready_for_synthesis",review};
 }
 if(plan.state!=="ready")return plan;
 const p=providers.find(x=>x.id===plan.provider&&x.region===plan.region);
 if(!p||!p.policy||p.policy.remaining<=0)return {state:"HOLD",reason:"quota missing"};
 const receiptEnabled=store.receiptResultEnabled===true;
 let executionId;
 if(receiptEnabled){
  if(typeof store.compareAndSetWithReceipt!=="function"||typeof store.readExecutionReceipt!=="function")return {state:"HOLD",reason:"receipt interface missing"};
  try{executionId=globalThis.crypto.randomUUID();}catch{return {state:"HOLD",reason:"execution identity unavailable"};}
 }
 if(!await store.compareAndSet(id,task.revision,{state:"inflight",provider:p.id,...(receiptEnabled?{resultExecutionId:executionId,resultRevisionBefore:task.revision+1}:{})}))return {state:"HOLD",reason:"concurrent task"};
 // Intent is recorded before sending. Never automatically replay an uncertain request.
 let result;
 try{
 result=await requestAI({provider:p.id,model:p.model,prompt:researchPrompt(task.prompt),policy:p.policy,key:p.key,fetcher:p.fetcher,signal});
 }catch{return {state:"HOLD",reason:"uncertain request"};}
 if(result.state!=="received"){
 await store.compareAndSet(id,task.revision+1,{state:"HOLD",reason:result.reason});
 return {state:"HOLD",reason:result.reason};
 }
 const records=[...task.records,{provider:p.id,region:p.region,answer:result.answer,sources:candidateSources(result.answer)}];
 // Opt-in candidate path only; legacy stores and production behavior remain unchanged.
 if(store.receiptResultEnabled===true){
  if(typeof store.compareAndSetWithReceipt!=="function"||typeof store.readExecutionReceipt!=="function")return {state:"HOLD",reason:"receipt interface missing"};
  // Identity was durably recorded before the AI request.
  const revision=task.revision+1;
  let committed;
  try{committed=await store.compareAndSetWithReceipt(id,revision,{state:"ready",records},executionId);}catch{committed="HOLD";}
  if(committed!=="COMMITTED"){
   let receipt;
   try{receipt=await store.readExecutionReceipt(id,revision,executionId);}catch{return {state:"HOLD",reason:"receipt lookup failed"};}
   if(receipt?.state!=="RECEIPT_MATCH"||receipt.executionId!==executionId||receipt.taskId!==id||receipt.revisionBefore!==revision||receipt.revisionAfter!==revision+1||receipt.currentRevision!==revision+1)return {state:"HOLD",reason:"result persistence uncertain"};
   // Re-read the durable result before reporting a reconciled commit.
   let saved;
   try{saved=await store.load(id);}catch{return {state:"HOLD",reason:"result reload failed"};}
   if(signal.aborted)return {state:"STOP"};
   if(!saved||saved.revision!==revision+1||saved.state!=="ready"||saved.resultExecutionId!==executionId||saved.resultRevisionBefore!==revision||JSON.stringify(saved.records)!==JSON.stringify(records))return {state:"HOLD",reason:"result reload mismatch"};
   // A matching receipt proves the write, but does not authorize further execution.
   if(signal.aborted)return {state:"STOP"};
   if(store.receiptContinuationEnabled===true)return {state:"RECONCILED",receipt};
   return {state:"HOLD",reason:"result committed; control recheck required",receipt};
  }
 }else if(!await store.compareAndSet(id,task.revision+1,{state:"ready",records}))return {state:"HOLD",reason:"result persistence conflict"};
 return {state:signal.aborted?"STOP":"ready",records};
}
module.exports={advance,researchPrompt};
