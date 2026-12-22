import {fetchSnapshot} from "./source-fetch.mjs";
import {checkCitation} from "./citation-review.mjs";
// One bounded attempt per task; persist intent before network I/O.
export async function verifyQueue(store,id,{allowedUrls=[],transport,signal,stopped=async()=>true}={}){
 const task=await store.load(id);
 if(task?.state!=="lead_review_pending"||!task.priorityPrepared||task.sourceAttempt||task.registryAttempt==="inflight"||!Array.isArray(task.verificationQueue)||await stopped()||signal?.aborted)return {state:"HOLD"};
 const urls=[...new Set(task.verificationQueue.flatMap(g=>g.sourceCandidates||[]))].filter(u=>allowedUrls.includes(u)).slice(0,3);
 if(!urls.length){
  if(!await store.compareAndSet(id,task.revision,{sourceAttempt:"no_allowed_sources",report:null}))return {state:"HOLD"};
  return {state:"needs_sources"};
 }
 if(!await store.compareAndSet(id,task.revision,{sourceAttempt:"inflight"}))return {state:"HOLD"};
 const snapshots=[];
 for(const url of urls){
  if(await stopped()||signal?.aborted)break;
  const result=await fetchSnapshot(url,{allowedUrls,transport,signal});
  if(result.state==="received")snapshots.push(result.snapshot);
 }
 const review=(task.leadReview||[]).map(g=>({company:g.company,role:g.role,observations:(g.observations||[]).map(o=>({provider:o.provider,region:o.region,claims:(o.claims||[]).map(c=>({claim:c.claim,result:c.claim?checkCitation(c.claim,snapshots.find(s=>s.url===c.claim.url)):{status:"invalid"}}))})),identityVerified:false,outreachAllowed:false}));
 if(!await store.compareAndSet(id,task.revision+1,{sourceAttempt:"finished",sourceReview:review,sourceSnapshots:snapshots,report:null}))return {state:"HOLD"};
 return {state:"source_review_ready",count:snapshots.length};
}
