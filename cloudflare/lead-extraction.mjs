import {buildLeadReview} from "./lead-review.mjs";
// Parse only explicit JSON; never invent companies from free-form text.
export function extractLeads(dossier){
 const leads=[];
 for(const answer of dossier?.answers||[]){
  if(typeof answer.text!=="string"||answer.text.length>100000)continue;
  let value;
  try{value=JSON.parse(answer.text.trim().replace(/^\x60{3}json\s*/i,"").replace(/\s*\x60{3}$/,""));}catch{continue;}
  if(!Array.isArray(value?.leads))continue;
  for(const lead of value.leads.slice(0,50)){
   if(leads.length>=50)return leads;
   if(lead&&typeof lead==="object")leads.push({...lead,provider:answer.provider,region:answer.region});
  }
 }
 return leads;
}
export async function processLeadExtraction(store,id){
 const task=await store.load(id);
 if(task?.state!=="awaiting_source_verification"||task.leadExtractionAttempted||!task.dossier)return {state:"HOLD"};
 const leadReview=mergeCandidates(buildLeadReview(task.dossier,extractLeads(task.dossier),[]));
 const state=leadReview.length?"lead_review_pending":"awaiting_source_verification";
 if(!await store.compareAndSet(id,task.revision,{state,leadExtractionAttempted:true,leadReview}))return {state:"HOLD"};
 return {state,count:leadReview.length};
}

// Name grouping is a candidate match, not legal entity resolution.
export function mergeCandidates(rows){
 const groups=new Map();
 for(const row of rows){
  const key=JSON.stringify([row.company.normalize("NFKC").trim().replace(/\s+/gu," ").toLowerCase(),row.role]);
  if(!groups.has(key))groups.set(key,{company:row.company,role:row.role,observations:[],status:"needs_evidence",identityVerified:false,outreachAllowed:false});
  const group=groups.get(key);
  group.observations.push({provider:row.provider,region:row.region,claims:row.claims});
 }
 return [...groups.values()].map(g=>({...g,independentReports:g.observations.some(a=>a.region==="china"&&typeof a.provider==="string"&&g.observations.some(b=>b.region==="international"&&typeof b.provider==="string"&&a.provider!==b.provider))}));
}
