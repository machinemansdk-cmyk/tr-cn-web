"use strict";
// Server-side only. Never serve this module or credentials to a browser.
const endpoints=Object.freeze({
 qwen:"https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions",
 gemini:"https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
});
async function requestAI({provider,model,prompt,policy,key,fetcher,signal}){
 if(!Object.hasOwn(endpoints,provider))return {state:"HOLD",reason:"unsupported provider"};
 if(!policy||policy.authorized!==true||policy.zeroCostConfirmed!==true||policy.hardSpendCapConfirmed!==true||!Number.isSafeInteger(policy.remaining)||policy.remaining<=0)return {state:"HOLD",reason:"free quota not confirmed"};
 if(typeof key!=="string"||!key.trim()||typeof model!=="string"||!model.trim()||typeof prompt!=="string"||!prompt.trim()||typeof fetcher!=="function"||!signal||signal.aborted)return {state:"HOLD",reason:"missing configuration or stopped"};
 try{
 const res=await fetcher(endpoints[provider],{method:"POST",redirect:"error",signal,headers:{"Authorization":"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({model,messages:[{role:"user",content:prompt}],max_tokens:1024})});
 if(!res.ok)return {state:"HOLD",reason:"provider HTTP "+res.status};
 const data=await res.json();
 const answer=data?.choices?.[0]?.message?.content;
 if(typeof answer!=="string"||!answer.trim())return {state:"HOLD",reason:"empty response"};
 return {state:"received",provider,answer};
 }catch{return {state:"HOLD",reason:"request outcome uncertain; no automatic replay"};}
}
module.exports={requestAI};
