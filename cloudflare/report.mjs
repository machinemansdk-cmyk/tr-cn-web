// Deterministic research report, not an AI synthesis or verified business recommendation.
export function buildReport(task){
 if(!task?.dossier||!Array.isArray(task.verificationQueue))throw Error("invalid report input");
 const reviews=task.sourceReview||[];
 const leads=task.verificationQueue.map(g=>{
 const review=reviews.find(x=>x.company===g.company&&x.role===g.role);
 const original=(task.leadReview||[]).find(x=>x.company===g.company&&x.role===g.role);
 const claims=(review?.observations||original?.observations||[]).flatMap(o=>(o.claims||[]).map(c=>({provider:o.provider,region:o.region,claim:c.claim,status:c.result?.status||"unknown"})));
 return {company:g.company,role:g.role,priority:g.priority,sourceCandidates:g.sourceCandidates,claims,matchedQuotes:claims.filter(c=>c.status==="text_match").length,identityVerified:false,outreachAllowed:false};
 });
 return {version:1,question:task.dossier.question,status:"preliminary_unverified",providerFindings:task.dossier.answers.map(a=>({provider:a.provider,region:a.region,text:typeof a.text==="string"?a.text.slice(0,100000):"",verified:false})),researchProviders:[...new Set(task.dossier.answers.map(a=>a.provider))],sourceAttempt:task.sourceAttempt||"not_run",registryAttempt:task.registryAttempt||"not_run",registryResults:task.registryResults||[],leads,verifiedBusinessCount:0,outreachAllowed:false,next:"independent_fact_and_identity_verification"};
}
export async function persistReport(store,id){
 const task=await store.load(id);
 if(task?.state!=="lead_review_pending"||!task.priorityPrepared||task.report||task.sourceAttempt==="inflight"||task.registryAttempt==="inflight")return {state:"HOLD"};
 const report=buildReport(task);
 if(!await store.compareAndSet(id,task.revision,{report}))return {state:"HOLD"};
 return {state:"preliminary_report_ready",count:report.leads.length};
}
