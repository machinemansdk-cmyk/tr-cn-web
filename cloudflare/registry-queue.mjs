import {lookupLegalEntity} from "./gleif.mjs";
export async function verifyRegistry(store,id,{transport,signal,stopped=async()=>true,reserve=async()=>false}={}){
 const t=await store.load(id);
 if(t?.state!=="lead_review_pending"||!t.priorityPrepared||t.registryAttempt||t.sourceAttempt==="inflight"||!Array.isArray(t.verificationQueue)||await stopped()||signal?.aborted)return {state:"HOLD"};
 const names=[...new Set(t.verificationQueue.map(g=>g.company).filter(n=>typeof n==="string"&&n.trim()&&n.length<=200))].slice(0,3);
 if(!await store.compareAndSet(id,t.revision,{registryAttempt:"inflight"}))return {state:"HOLD"};
 const registryResults=[];
 for(const name of names){
  if(await stopped()||signal?.aborted||!await reserve()||await stopped()||signal?.aborted)break;
  const result=await lookupLegalEntity(name,{transport,signal});
  registryResults.push({name,...result});
 }
 if(!await store.compareAndSet(id,t.revision+1,{registryAttempt:"finished",registryResults,report:null}))return {state:"HOLD"};
 return {state:"registry_review_ready",count:registryResults.length};
}
