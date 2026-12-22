(function(root){
"use strict";
function review(records){
if(!Array.isArray(records))throw new TypeError("records");
const valid=records.filter(r=>r&&typeof r.provider==="string"&&r.provider.trim()&&["china","international"].includes(r.region)&&typeof r.answer==="string"&&r.answer.trim());
const cross=valid.some(a=>a.region==="china"&&valid.some(b=>b.region==="international"&&a.provider!==b.provider));
const sources=[...new Set(valid.flatMap(r=>Array.isArray(r.sources)?r.sources.filter(s=>typeof s==="string"&&/^https:\/\//i.test(s)):[]))];
return {state:cross?"ready_for_synthesis":"needs_independent_research",verified:false,sources,records:valid,requiresSourceReview:true};
}
root.TRCNEvidence=Object.freeze({review});
})(globalThis);
