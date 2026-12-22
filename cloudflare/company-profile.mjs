// Public company profile candidates, linked by exact LEI, not by name similarity.
export async function lookupCompanyProfile(lei,{transport=globalThis.fetch,signal=AbortSignal.timeout(15000)}={}){
 if(typeof lei!=="string"||!/^[A-Z0-9]{20}$/.test(lei)||signal.aborted)return {state:"HOLD",profiles:[]};
 const url=new URL("https://query.wikidata.org/sparql");
 url.searchParams.set("query",`SELECT DISTINCT ?company ?website ?industry ?industryLabel WHERE { ?company wdt:P1278 "${lei}". OPTIONAL { ?company wdt:P856 ?website. } OPTIONAL { ?company wdt:P452 ?industry. ?industry rdfs:label ?industryLabel. FILTER(LANG(?industryLabel)="en") } } LIMIT 20`);
 url.searchParams.set("format","json");
 try{
 const res=await transport(url.href,{method:"GET",redirect:"error",credentials:"omit",signal,headers:{Accept:"application/sparql-results+json","User-Agent":"TR-CN-Research/1.0 (public company profile lookup)"}});
 if(!res.ok||res.redirected||!res.body)return {state:"HOLD",profiles:[]};
 const reader=res.body.getReader(),decoder=new TextDecoder();let size=0,body="";
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>262144||signal.aborted)throw Error("bounded response");body+=decoder.decode(value,{stream:true});}body+=decoder.decode();}finally{await reader.cancel().catch(()=>{});}
 const rows=JSON.parse(body)?.results?.bindings;
 if(!Array.isArray(rows))return {state:"HOLD",profiles:[]};
 const profiles=new Map();
 for(const row of rows.slice(0,20)){
 const entity=row.company?.value;
 if(typeof entity!=="string"||!/^https?:\/\/www\.wikidata\.org\/entity\/Q[1-9][0-9]*$/.test(entity))continue;
 const id=entity.split("/").pop();
 const p=profiles.get(id)||{lei,entityId:id,source:"https://www.wikidata.org/wiki/"+id,websites:[],industries:[],identityVerified:false,tradeRoleVerified:false,outreachAllowed:false};
 const website=row.website?.value;
 if(typeof website==="string"&&website.length<=2048){try{const u=new URL(website);if(["https:","http:"].includes(u.protocol)&&!u.username&&!u.password&&!p.websites.includes(u.href))p.websites.push(u.href);}catch{}}
 const industry=row.industryLabel?.value;
 if(typeof industry==="string"&&industry.length<=200&&!p.industries.includes(industry))p.industries.push(industry);
 profiles.set(id,p);
 }
 return {state:"received",profiles:[...profiles.values()]};
 }catch{return {state:"HOLD",profiles:[]};}
}
