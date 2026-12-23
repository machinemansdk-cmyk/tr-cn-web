import {productPagePlan} from "./product-page-plan.mjs";
import {screenProducts} from "./product-match.mjs";
import {fetchSnapshot} from "./source-fetch.mjs";
import {extractBusinessPage} from "./business-page.mjs";
export async function advanceBusinessPage(store,id,{allowedUrls=[],transport,signal,stopped=async()=>true,reserve=async()=>false}={}){
 const task=await store.load(id);
 if(!task||task.state!=="discovery_report_ready"||task.profileAttempt!=="finished"||["inflight","finished"].includes(task.businessPageAttempt)||await stopped()||signal?.aborted)return {state:"HOLD"};
 const plan=(task.report?.businessEvidencePlan||[]).filter(p=>allowedUrls.includes(p.website)).slice(0,3);
 const previous=task.businessPages||[];
 if(previous.length>=plan.length)return {state:await store.compareAndSet(id,task.revision,{businessPageAttempt:"finished",report:{...task.report,businessPages:previous,productScreening:screenProducts({businessPages:previous}),productPageCandidates:productPagePlan({businessPages:previous}),businessPageStatus:plan.length?"finished":"no_allowed_sources",outreachAllowed:false}})?"business_page_report_ready":"HOLD"};
 if(!await store.compareAndSet(id,task.revision,{businessPageAttempt:"inflight"}))return {state:"HOLD"};
 if(await stopped()||signal?.aborted||!await reserve()||await stopped()||signal?.aborted){
 await store.compareAndSet(id,task.revision+1,{businessPageAttempt:"pending"});return {state:"HOLD"};
 }
 const candidate=plan[previous.length];
 const fetched=await fetchSnapshot(candidate.website,{allowedUrls,transport,signal});
 const result=fetched.state==="received"?extractBusinessPage(fetched.snapshot):{state:"HOLD"};
 const businessPages=[...previous,{lei:candidate.lei,website:candidate.website,result,retrievedAt:fetched.snapshot?.retrievedAt||null}];
 const finished=businessPages.length>=plan.length;
 if(!await store.compareAndSet(id,task.revision+1,{businessPageAttempt:finished?"finished":"pending",businessPages,report:{...task.report,businessPages,productScreening:screenProducts({businessPages}),productPageCandidates:productPagePlan({businessPages}),businessPageStatus:finished?"finished":"pending",outreachAllowed:false}}))return {state:"HOLD"};
 return {state:finished?"business_page_report_ready":"business_page_pending"};
}
