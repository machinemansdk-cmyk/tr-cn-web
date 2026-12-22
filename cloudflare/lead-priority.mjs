// Prioritize verification work, not purchases or outreach.
export function prioritize(groups){
 if(!Array.isArray(groups)||groups.length>50)throw Error("invalid groups");
 return groups.map(g=>{
  const urls=new Set();
  for(const o of g.observations||[])for(const c of o.claims||[]){
   if(c.claim?.url&&c.result?.status==="missing_snapshot")urls.add(c.claim.url);
  }
  return {company:g.company,role:g.role,priority:g.independentReports&&urls.size?1:urls.size?2:3,reason:g.independentReports&&urls.size?"cross_provider_candidate":urls.size?"source_candidate":"missing_evidence",sourceCandidates:[...urls],identityVerified:false,outreachAllowed:false};
 }).sort((a,b)=>a.priority-b.priority||a.company.localeCompare(b.company)||a.role.localeCompare(b.role));
}
export async function persistPriority(store,id){
 const task=await store.load(id);
 if(task?.state!=="lead_review_pending"||task.priorityPrepared||!Array.isArray(task.leadReview))return {state:"HOLD"};
 const verificationQueue=prioritize(task.leadReview);
 if(!await store.compareAndSet(id,task.revision,{priorityPrepared:true,verificationQueue}))return {state:"HOLD"};
 return {state:"verification_queue_ready",count:verificationQueue.length};
}
