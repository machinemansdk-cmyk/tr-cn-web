// Candidate official sites are not verified merely by a Wikidata statement.
export function businessEvidencePlan(report){
 const sites=new Map();
 for(const item of (report?.profileResults||[]).slice(0,3)){
 for(const profile of (item.result?.profiles||[]).slice(0,5)){
 for(const value of (profile.websites||[]).slice(0,20)){
 try{
 const u=new URL(value);
 if(u.protocol!=="https:"||u.username||u.password||u.port||!u.hostname.includes(".")||/^\d+\.\d+\.\d+\.\d+$/.test(u.hostname)||/\.(local|internal|test|localhost)$/.test(u.hostname))continue;
 const key=item.lei+"|"+u.origin;
 if(!sites.has(key))sites.set(key,{lei:item.lei,website:u.origin+"/",profileSource:profile.source,industries:profile.industries||[],status:"candidate_unverified",identityVerified:false,tradeRoleVerified:false,outreachAllowed:false});
 }catch{}
 }
 }
 }
 return [...sites.values()].slice(0,15);
}
