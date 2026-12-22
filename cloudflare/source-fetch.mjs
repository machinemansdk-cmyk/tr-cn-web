// Fetch only exact URLs from a trusted server-side allowlist, never arbitrary AI URLs.
export async function fetchSnapshot(url,{allowedUrls=[],transport=globalThis.fetch,signal=AbortSignal.timeout(10000)}={}){
 if(!Array.isArray(allowedUrls)||!allowedUrls.includes(url)||signal.aborted)return {state:"HOLD"};
 let u;
 try{u=new URL(url);}catch{return {state:"HOLD"};}
 if(u.protocol!=="https:"||u.username||u.password||u.port||u.hash||!u.hostname.includes(".")||/^(?:\d+\.){3}\d+$/.test(u.hostname)||/\.(?:local|internal|localhost|test)$/i.test(u.hostname))return {state:"HOLD"};
 try{
 const response=await transport(u.href,{method:"GET",redirect:"error",credentials:"omit",signal,headers:{Accept:"text/plain, text/html"}});
 if(!response.ok||response.redirected||!/^text\/(plain|html)(?:;|$)/i.test(response.headers.get("content-type")||"")||!response.body)return {state:"HOLD"};
 const reader=response.body.getReader();const decoder=new TextDecoder();let bytes=0,text="";
 try{
 while(true){
 if(signal.aborted)throw Error("stopped");
 const {done,value}=await reader.read();if(done)break;
 bytes+=value.byteLength;if(bytes>262144)throw Error("source too large");
 text+=decoder.decode(value,{stream:true});
 }
 text+=decoder.decode();
 }finally{await reader.cancel().catch(()=>{});}
 return {state:"received",snapshot:{url,text,mediaType:response.headers.get("content-type"),retrievedAt:new Date().toISOString(),authenticityVerified:false}};
 }catch{return {state:"HOLD"};}
}
