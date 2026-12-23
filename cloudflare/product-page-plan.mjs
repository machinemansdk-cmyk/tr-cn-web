// Propose only same-origin public product/service pages. This is not a fetch allowlist.
export function productPagePlan(report){
 const result=[],seen=new Set();
 for(const p of (Array.isArray(report?.businessPages)?report.businessPages:[]).slice(0,3)){
 if(p.result?.state!=="received")continue;
 let base;try{base=new URL(p.result.source);}catch{continue;}
 if(base.protocol!=="https:"||base.username||base.password||base.port)continue;
 for(const link of (Array.isArray(p.result.links)?p.result.links:[]).slice(0,20)){
 let u;try{u=new URL(link.url);}catch{continue;}
 if(u.origin!==base.origin||u.username||u.password||u.port||u.search||u.hash||u.href===base.href||seen.has(u.href))continue;
 const label=String(link.label||"").slice(0,500);
 if(!/product|service|catalog|ürün|hizmet|产品|服务/i.test(label+" "+u.pathname))continue;
 if(/contact|iletişim|login|account|cart|checkout|privacy|联系/i.test(u.pathname))continue;
 seen.add(u.href);result.push({lei:p.lei,source:base.href,url:u.href,label,status:"candidate_only",requiresTrustedAllowlist:true});
 if(result.length===6)return result;
 }
 }
 return result;
}
