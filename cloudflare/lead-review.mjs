import {reviewCitations} from "./citation-review.mjs";
// Untrusted structured research is converted into a review queue, never an outreach queue.
export function buildLeadReview(dossier,leads,snapshots){
 if(!Array.isArray(leads)||leads.length>50)throw Error("invalid leads");
 const output=[];
 for(const lead of leads){
  if(!lead||typeof lead.company!=="string"||!lead.company.trim()||lead.company.length>200||!["supplier","buyer"].includes(lead.role)||!Array.isArray(lead.claims)||!lead.claims.length||lead.claims.length>20)continue;
  const claims=lead.claims.map(c=>c&&typeof c.quote==="string"&&typeof c.url==="string"?{url:c.url,quote:c.quote}:null);
  const results=reviewCitations(dossier,claims,snapshots);
  output.push({company:lead.company.trim(),role:lead.role,provider:typeof lead.provider==="string"?lead.provider:null,region:["china","international"].includes(lead.region)?lead.region:null,claims:claims.map((claim,i)=>({claim,result:results[i]})),status:results.every(r=>r.status==="text_match")?"text_supported_unverified":"needs_evidence",outreachAllowed:false});
 }
 return output;
}
export async function saveLeadReview(store,id,leads,snapshots){
 const task=await store.load(id);
 if(task?.state!=="awaiting_source_verification"||!task.dossier)return {state:"HOLD"};
 const leadReview=buildLeadReview(task.dossier,leads,snapshots);
 if(!leadReview.length)return {state:"HOLD"};
 if(!await store.compareAndSet(id,task.revision,{state:"lead_review_pending",leadReview}))return {state:"HOLD"};
 return {state:"lead_review_pending",count:leadReview.length};
}
