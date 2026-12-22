// Offline evidence dossier: preserve independent answers, never certify AI claims.
export function prepareDossier(task){
 if(!task||!Array.isArray(task.records))throw Error("invalid task");
 const records=task.records.filter(r=>r&&typeof r.provider==="string"&&r.provider.trim()&&["china","international"].includes(r.region)&&typeof r.answer==="string"&&r.answer.trim());
 if(!records.some(a=>a.region==="china"&&records.some(b=>b.region==="international"&&b.provider!==a.provider)))return null;
 return {version:1,status:"unverified",question:task.prompt,answers:records.map(r=>({provider:r.provider,region:r.region,text:r.answer})),candidateSources:[...new Set(records.flatMap(r=>Array.isArray(r.sources)?r.sources.filter(s=>typeof s==="string"&&/^https:\/\//i.test(s)):[]))],verifiedSources:[],next:"source_verification",outreachAllowed:false};
}
export async function persistDossier(store,id){
 const task=await store.load(id);
 if(task?.state!=="ready_for_synthesis")return {state:"HOLD"};
 const dossier=prepareDossier(task);
 if(!dossier)return {state:"HOLD"};
 if(!await store.compareAndSet(id,task.revision,{state:"awaiting_source_verification",dossier}))return {state:"HOLD"};
 return {state:"awaiting_source_verification"};
}
