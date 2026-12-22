import {lookupTrade} from "./trade-market.mjs";
import {compareTrade} from "./trade-analysis.mjs";
// One bounded, explicit market comparison. Persist intent before any public request.
export async function runTradeTask(store,id,{transport,signal,stopped=async()=>true,reserve=async()=>false,now=Date.now()}={}){
 const task=await store.load(id);
 const q=task?.tradeQuery;
 if(task?.state!=="trade_ready"||!q||!Number.isInteger(q.year)||q.year<2001||q.year>new Date().getUTCFullYear()||!Number.isInteger(q.reporter)||q.reporter<1||q.reporter>999||!Number.isInteger(q.partner)||q.partner<0||q.partner>999||typeof q.hs!=="string"||!/^\d{4}(\d{2})?$/.test(q.hs)||!["M","X"].includes(q.flow)||await stopped()||signal?.aborted)return {state:"HOLD"};
 const observations=Array.isArray(task.tradeObservations)?task.tradeObservations.slice():[];
 if(observations.length>1||Number(task.tradeNotBefore||0)>now)return {state:"HOLD"};
 if(!await store.compareAndSet(id,task.revision,{state:"trade_inflight"}))return {state:"HOLD"};
 if(await stopped()||signal?.aborted||!await reserve()||await stopped()||signal?.aborted){
  await store.compareAndSet(id,task.revision+1,{state:"trade_ready",tradeNotBefore:now+60000});
  return {state:"HOLD"};
 }
 const year=q.year-1+observations.length;
 observations.push({year,...await lookupTrade({...q,year},{transport,signal})});
 if(observations.length===1&&observations[0].state==="received"){
  if(!await store.compareAndSet(id,task.revision+1,{state:"trade_ready",tradeObservations:observations,tradeNotBefore:now+60000}))return {state:"HOLD"};
  return {state:"trade_waiting"};
 }
 const [a,b]=observations;
 const analysis=a?.records?.length===1&&b?.records?.length===1?compareTrade(a.records[0],b.records[0]):{state:"HOLD",reason:"missing or ambiguous annual observations"};
 const report={version:1,status:analysis.state==="received"?"aggregate_market_comparison":"incomplete_market_data",observations,analysis,companyLevel:false,outreachAllowed:false};
 if(!await store.compareAndSet(id,task.revision+1,{state:"trade_report_ready",report}))return {state:"HOLD"};
 return {state:"trade_report_ready"};
}
