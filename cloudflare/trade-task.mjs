import {lookupTrade} from "./trade-market.mjs";
import {compareTrade} from "./trade-analysis.mjs";
// One bounded, explicit market comparison. Persist intent before any public request.
export async function runTradeTask(store,id,{transport,signal,stopped=async()=>true,reserve=async()=>false}={}){
 const task=await store.load(id);
 const q=task?.tradeQuery;
 if(task?.state!=="trade_ready"||!q||!Number.isInteger(q.year)||q.year<2001||q.year>new Date().getUTCFullYear()||!Number.isInteger(q.reporter)||q.reporter<1||q.reporter>999||!Number.isInteger(q.partner)||q.partner<0||q.partner>999||typeof q.hs!=="string"||!/^\d{4}(\d{2})?$/.test(q.hs)||!["M","X"].includes(q.flow)||await stopped()||signal?.aborted)return {state:"HOLD"};
 if(!await store.compareAndSet(id,task.revision,{state:"trade_inflight"}))return {state:"HOLD"};
 const observations=[];
 for(const year of [q.year-1,q.year]){
  if(await stopped()||signal?.aborted||!await reserve()||await stopped()||signal?.aborted)break;
  observations.push({year,...await lookupTrade({...q,year},{transport,signal})});
 }
 const [a,b]=observations;
 const analysis=a?.records?.length===1&&b?.records?.length===1?compareTrade(a.records[0],b.records[0]):{state:"HOLD",reason:"missing or ambiguous annual observations"};
 const report={version:1,status:analysis.state==="received"?"aggregate_market_comparison":"incomplete_market_data",observations,analysis,companyLevel:false,outreachAllowed:false};
 if(!await store.compareAndSet(id,task.revision+1,{state:"trade_report_ready",report}))return {state:"HOLD"};
 return {state:"trade_report_ready"};
}
