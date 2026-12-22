import {lookupTrade} from "./trade-market.mjs";
import {compareMirror} from "./trade-mirror.mjs";
export async function advanceTradeMirror(store,id,{transport,signal,stopped=async()=>true,reserve=async()=>false}={}){
 const t=await store.load(id),q=t?.tradeQuery;
 if(t?.state!=="trade_report_ready"||!q||!q.partner||!t.report||["inflight","finished"].includes(t.mirrorAttempt)||await stopped()||signal?.aborted)return {state:"HOLD"};
 const current=t.report.observations?.find(x=>x.year===q.year)?.records;
 if(!Array.isArray(current)||current.length!==1)return {state:await store.compareAndSet(id,t.revision,{mirrorAttempt:"finished",report:{...t.report,mirror:{state:"incomparable",reason:"missing current annual record"}}})?"mirror_report_ready":"HOLD"};
 if(!await store.compareAndSet(id,t.revision,{mirrorAttempt:"inflight"}))return {state:"HOLD"};
 if(await stopped()||signal?.aborted||!await reserve()||await stopped()||signal?.aborted){
 await store.compareAndSet(id,t.revision+1,{mirrorAttempt:"pending"});return {state:"HOLD"};
 }
 const other=await lookupTrade({...q,reporter:q.partner,partner:q.reporter,flow:q.flow==="X"?"M":"X"},{transport,signal});
 const b=other.records?.length===1?other.records[0]:null;
 const mirror=q.flow==="X"?compareMirror(current[0],b):compareMirror(b,current[0]);
 if(!await store.compareAndSet(id,t.revision+1,{mirrorAttempt:"finished",report:{...t.report,mirrorObservation:other,mirror,outreachAllowed:false}}))return {state:"HOLD"};
 return {state:"mirror_report_ready"};
}
