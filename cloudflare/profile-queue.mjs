import {businessEvidencePlan} from "./business-evidence.mjs";
import {lookupCompanyProfile} from "./company-profile.mjs";
export async function advanceProfile(store,id,{transport,signal,stopped=async()=>true,reserve=async()=>false}={}){
 const task=await store.load(id);
 if(!task||task.state!=="discovery_report_ready"||!task.report||["inflight","finished"].includes(task.profileAttempt)||await stopped()||signal?.aborted)return {state:"HOLD"};
 const candidates=[...new Set((task.registryResults||[]).flatMap(r=>r.registry?.records||[]).map(r=>r.lei).filter(x=>typeof x==="string"&&/^[A-Z0-9]{20}$/.test(x)))].slice(0,3);
 const previous=task.profileResults||[];
 if(previous.length>=candidates.length){
 return {state:await store.compareAndSet(id,task.revision,{profileAttempt:"finished",report:{...task.report,profileResults:previous,businessEvidencePlan:businessEvidencePlan({profileResults:previous}),outreachAllowed:false}})?"profile_report_ready":"HOLD"};
 }
 if(!await store.compareAndSet(id,task.revision,{profileAttempt:"inflight"}))return {state:"HOLD"};
 if(await stopped()||signal?.aborted||!await reserve()||await stopped()||signal?.aborted){
 await store.compareAndSet(id,task.revision+1,{profileAttempt:"pending"});return {state:"HOLD"};
 }
 const lei=candidates[previous.length];
 const result=await lookupCompanyProfile(lei,{transport,signal});
 const profileResults=[...previous,{lei,result}];
 const finished=profileResults.length>=candidates.length;
 if(!await store.compareAndSet(id,task.revision+1,{profileAttempt:finished?"finished":"pending",profileResults,report:{...task.report,profileResults,businessEvidencePlan:businessEvidencePlan({profileResults}),outreachAllowed:false}}))return {state:"HOLD"};
 return {state:finished?"profile_report_ready":"profile_pending"};
}
