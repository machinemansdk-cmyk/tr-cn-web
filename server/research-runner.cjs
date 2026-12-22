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
 if(!await store.compareAndSet(id,task.revision,{state:"inflight",provider:p.id}))return {state:"HOLD",reason:"concurrent task"};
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
 if(!await store.compareAndSet(id,task.revision+1,{state:"ready",records}))return {state:"HOLD",reason:"result persistence conflict"};
 return {state:signal.aborted?"STOP":"ready",records};
}
module.exports={advance,researchPrompt};
