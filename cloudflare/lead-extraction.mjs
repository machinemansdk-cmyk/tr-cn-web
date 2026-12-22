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
   leads.push(lead);
  }
 }
 return leads;
}
export async function processLeadExtraction(store,id){
 const task=await store.load(id);
 if(task?.state!=="awaiting_source_verification"||task.leadExtractionAttempted||!task.dossier)return {state:"HOLD"};
 const leadReview=buildLeadReview(task.dossier,extractLeads(task.dossier),[]);
 const state=leadReview.length?"lead_review_pending":"awaiting_source_verification";
 if(!await store.compareAndSet(id,task.revision,{state,leadExtractionAttempted:true,leadReview}))return {state:"HOLD"};
 return {state,count:leadReview.length};
}
