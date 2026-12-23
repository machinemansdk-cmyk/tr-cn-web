// Country-constrained public legal entity discovery, not a supplier directory.
export async function discoverCountryCompanies(keyword,country,{transport=globalThis.fetch,signal=AbortSignal.timeout(12000)}={}){
 if(typeof keyword!=="string"||keyword.trim().length<3||keyword.length>80||typeof country!=="string"||!/^[A-Z]{2}$/.test(country)||signal.aborted)return {state:"HOLD"};
 const url=new URL("https://api.gleif.org/api/v1/lei-records");
 url.searchParams.set("filter[entity.legalName]",keyword.trim());url.searchParams.set("filter[entity.legalAddress.country]",country);url.searchParams.set("page[size]","10");
 try{
 const res=await transport(url.href,{method:"GET",redirect:"error",credentials:"omit",signal,headers:{Accept:"application/vnd.api+json"}});
 if(!res.ok||res.redirected||!res.body)return {state:"HOLD",httpStatus:res.status};
 const reader=res.body.getReader();let size=0,body="";const decoder=new TextDecoder();
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>262144)return {state:"HOLD"};body+=decoder.decode(value,{stream:true});}body+=decoder.decode();}finally{await reader.cancel().catch(()=>{});}
 const data=JSON.parse(body).data;if(!Array.isArray(data))return {state:"HOLD"};
 const candidates=[],seen=new Set();
 for(const row of data.slice(0,10)){
 const e=row?.attributes?.entity,name=e?.legalName?.name,lei=row?.id;
 if(e?.legalAddress?.country!==country||typeof name!=="string"||!name.trim()||name.length>300||typeof lei!=="string"||!/^[A-Z0-9]{20}$/.test(lei)||seen.has(lei))continue;
 seen.add(lei);candidates.push({name,lei,country,registrySource:"https://api.gleif.org/api/v1/lei-records/"+lei,identityVerified:false,tradeRoleVerified:false,outreachAllowed:false});
 }
 return {state:"received",keyword,country,candidates,source:url.href,outreachAllowed:false};
 }catch{return {state:"HOLD"};}
}
