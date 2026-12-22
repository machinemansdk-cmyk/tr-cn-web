(function(root){
"use strict";
function choose(providers,region){
return providers.filter(p=>p.authorized===true&&p.available===true&&p.cost===0&&p.remaining>0&&p.region===region).sort((a,b)=>b.remaining-a.remaining||a.id.localeCompare(b.id))[0]||null;
}
function next(task,providers,stopped=false){
if(stopped)return {state:"STOP"};
if(task.state==="completed")return {state:"completed"};
if(task.state==="inflight")return {state:"HOLD",reason:"uncertain prior request"};
const region=task.chinaEvidence?"international":"china";
if(task.chinaEvidence&&task.internationalEvidence)return {state:"ready_for_synthesis",requiresVerifiedSources:true};
const provider=choose(providers,region);
return provider?{state:"ready",provider:provider.id,region}:{state:"HOLD",reason:"no authorized free provider",region};
}
root.TRCNScheduler=Object.freeze({choose,next});
})(globalThis);
