// Public legal-name discovery; a name match does not establish trade activity.
export async function discoverCompanies(keyword,{transport=globalThis.fetch,signal=AbortSignal.timeout(12000)}={}){
 if(typeof keyword!=="string"||keyword.trim().length<3||keyword.length>80||signal.aborted)return {state:"HOLD"};
 const url=new URL("https://api.gleif.org/api/v1/fuzzycompletions");
 url.searchParams.set("field","entity.legalName");url.searchParams.set("q",keyword.trim());url.searchParams.set("page[size]","10");
 try{
 const res=await transport(url.href,{method:"GET",redirect:"error",credentials:"omit",signal,headers:{Accept:"application/vnd.api+json"}});
 if(!res.ok||res.redirected||!res.body)return {state:"HOLD",httpStatus:res.status};
 const reader=res.body.getReader();let size=0,body="";const decoder=new TextDecoder();
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>262144)return {state:"HOLD"};body+=decoder.decode(value,{stream:true});}body+=decoder.decode();}finally{await reader.cancel().catch(()=>{});}
 const data=JSON.parse(body).data;if(!Array.isArray(data))return {state:"HOLD"};
 const candidates=[];const seen=new Set();
 for(const row of data.slice(0,10)){
 const name=row?.attributes?.value;
 if(typeof name!=="string"||!name.trim()||name.length>300||seen.has(name))continue;
 seen.add(name);candidates.push({name,identityVerified:false,tradeRoleVerified:false,outreachAllowed:false});
 }
 return {state:"received",keyword,candidates,source:url.href,outreachAllowed:false};
 }catch{return {state:"HOLD"};}
}
