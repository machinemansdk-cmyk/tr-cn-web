// Match a claim against supplied source text. A text match is not proof of authenticity.
export function checkCitation({url,quote},snapshot){
 if(typeof url!=="string"||typeof quote!=="string"||quote.trim().length<20||quote.length>1000)return {status:"invalid"};
 if(!snapshot||snapshot.url!==url||typeof snapshot.text!=="string"||snapshot.text.length>2000000)return {status:"missing_snapshot"};
 const norm=s=>s.normalize("NFKC").replace(/\s+/gu," ").trim();
 const matched=norm(snapshot.text).includes(norm(quote));
 return {status:matched?"text_match":"text_mismatch",url,authenticityVerified:false,claimVerified:false};
}
export function reviewCitations(dossier,claims,snapshots){
 if(!dossier||!Array.isArray(dossier.candidateSources)||!Array.isArray(claims)||!Array.isArray(snapshots)||claims.length>100||snapshots.length>100)throw Error("invalid review input");
 return claims.map(c=>{
  if(!c||!dossier.candidateSources.includes(c.url))return {status:"not_in_dossier"};
  const matches=snapshots.filter(s=>s?.url===c.url);
  if(matches.length!==1)return {status:matches.length?"ambiguous_snapshot":"missing_snapshot"};
  return checkCitation(c,matches[0]);
 });
}
