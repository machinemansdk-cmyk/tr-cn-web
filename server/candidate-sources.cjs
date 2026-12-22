"use strict";
// Candidate URLs only. No network access, no automatic trust or source verification.
function candidateSources(answer){
 if(typeof answer!=="string")return [];
 const out=new Set();
 for(const match of answer.matchAll(/https:\/\/[^\s<>"'）】]+/gi)){
  if(out.size>=32)break;
  const raw=match[0].replace(/[.,;!?，。；！？)\]]+$/u,"");
  if(raw.length>2048)continue;
  try{
   const u=new URL(raw);
   if(u.protocol!=="https:"||u.username||u.password||u.port||!u.hostname.includes(".")||/^(?:\d+\.){3}\d+$/.test(u.hostname)||/\.(?:local|internal|localhost|test)$/i.test(u.hostname))continue;
   u.hash="";
   out.add(u.href);
  }catch{}
 }
 return [...out];
}
module.exports={candidateSources};
