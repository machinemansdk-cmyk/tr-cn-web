// Public GLEIF legal entity lookup. A match is not proof of trading activity.
export async function lookupLegalEntity(name,{transport=globalThis.fetch,signal=AbortSignal.timeout(10000),lei=null}={}){
 if((lei!==null&&!/^[A-Z0-9]{20}$/.test(lei))||typeof name!=="string"||!name.trim()||name.length>200||signal.aborted)return {state:"HOLD",records:[]};
 const url=new URL("https://api.gleif.org/api/v1/lei-records"+(lei?"/"+lei:""));
 if(!lei){url.searchParams.set("filter[entity.legalName]",name.trim());url.searchParams.set("page[size]","5");}
 try{
 const response=await transport(url.href,{method:"GET",redirect:"error",credentials:"omit",signal,headers:{Accept:"application/vnd.api+json"}});
 if(!response.ok||response.redirected||!response.body)return {state:"HOLD",records:[]};
 const reader=response.body.getReader(),decoder=new TextDecoder();let size=0,body="";
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>524288||signal.aborted)throw Error("bounded response");body+=decoder.decode(value,{stream:true});}body+=decoder.decode();}finally{await reader.cancel().catch(()=>{});}
 const data=JSON.parse(body);
 const rows=lei?[data.data]:data.data;
 if(!Array.isArray(rows))return {state:"HOLD",records:[]};
 const normalize=s=>s.normalize("NFKC").trim().replace(/\s+/gu," ").toLowerCase();
 const records=rows.slice(0,5).flatMap(r=>{
 const a=r?.attributes,e=a?.entity;
 if(typeof e?.legalName?.name!=="string"||(lei?a.lei!==lei:normalize(e.legalName.name)!==normalize(name))||!/^[A-Z0-9]{20}$/.test(a.lei||""))return [];
 return [{lei:a.lei,name:e.legalName.name,country:e.legalAddress?.country||null,city:e.legalAddress?.city||null,legalJurisdiction:e.legalJurisdiction||null,registrationAuthority:e.registeredAt?.id||null,registrationNumber:e.registeredAs||null,entityStatus:e.status||null,registrationStatus:a.registration?.status||null,source:"https://api.gleif.org/api/v1/lei-records/"+a.lei,identityVerified:false,outreachAllowed:false}];
 });
 return {state:"received",records};
 }catch{return {state:"HOLD",records:[]};}
}
