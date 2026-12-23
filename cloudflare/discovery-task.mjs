import {discoverCountryCompanies} from "./country-discovery.mjs";
import {discoverCompanies} from "./company-discovery.mjs";
import {lookupLegalEntity} from "./gleif.mjs";
// One external request per tick; uncertain in-flight work is never replayed.
export async function runDiscoveryTask(store,id,{transport,signal,stopped=async()=>true,reserve=async()=>false}={}){
 const task=await store.load(id);
 if(!task||!["discovery_ready","discovery_registry_ready"].includes(task.state)||await stopped()||signal?.aborted)return {state:"HOLD"};
 const first=task.state==="discovery_ready";
 if(first&&(typeof task.keyword!=="string"||task.keyword.trim().length<3||task.keyword.length>80))return {state:"HOLD"};
 if(task.country!==undefined&&(typeof task.country!=="string"||!/^[A-Z]{2}$/.test(task.country)))return {state:"HOLD"};
 const candidates=task.discovery?.candidates||[];
 const index=task.registryResults?.length||0;
 if(!first&&(!Array.isArray(candidates)||index>=Math.min(candidates.length,3)))return {state:"HOLD"};
 if(!await store.compareAndSet(id,task.revision,{state:"discovery_inflight"}))return {state:"HOLD"};
 if(await stopped()||signal?.aborted||!await reserve()||await stopped()||signal?.aborted){
 await store.compareAndSet(id,task.revision+1,{state:task.state});return {state:"HOLD"};
 }
 if(first){
 const discovery=task.country?await discoverCountryCompanies(task.keyword,task.country,{transport,signal}):await discoverCompanies(task.keyword,{transport,signal});
 const next=discovery.state==="received"&&discovery.candidates.length?"discovery_registry_ready":"discovery_report_ready";
 if(!await store.compareAndSet(id,task.revision+1,{state:next,discovery,registryResults:[],report:next==="discovery_report_ready"?{discovery,registryResults:[],outreachAllowed:false}:null}))return {state:"HOLD"};
 return {state:next};
 }
 const candidate=candidates[index];
 const registry=await lookupLegalEntity(candidate.name,{lei:candidate.lei,transport,signal});
 const registryResults=[...(task.registryResults||[]),{candidate,registry}];
 const next=registryResults.length>=Math.min(candidates.length,3)?"discovery_report_ready":"discovery_registry_ready";
 if(!await store.compareAndSet(id,task.revision+1,{state:next,registryResults,report:next==="discovery_report_ready"?{discovery:task.discovery,registryResults,outreachAllowed:false}:null}))return {state:"HOLD"};
 return {state:next};
}
