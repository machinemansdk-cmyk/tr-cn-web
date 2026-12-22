// Evidence-based product screening; no inference of supplier or transaction eligibility.
const norm=s=>String(s||"").normalize("NFKC").toLocaleLowerCase("tr").replace(/ı/g,"i").normalize("NFD").replace(/\p{M}/gu,"").replace(/[^\p{L}\p{N}]+/gu," ").trim();
const groups={
 aluminium_scrap:["aluminium scrap","aluminum scrap","scrap aluminium","scrap aluminum","alüminyum hurda","hurda alüminyum","废铝","铝废料"],
 aluminium_chips:["aluminium chips","aluminum chips","aluminium turnings","aluminum turnings","alüminyum talaşı","alüminyum talaş","铝屑","铝刨花"],
 aluminium_dross:["aluminium dross","aluminum dross","alüminyum cürufu","alüminyum cüruf","铝灰","铝渣"]
};
export function screenProducts(report){
 const evidence=[];
 for(const page of (Array.isArray(report?.businessPages)?report.businessPages:[]).slice(0,3)){
 const p=page.result;if(p?.state!=="received"||typeof p.source!=="string")continue;
 const fields=[p.title,...(Array.isArray(p.productParagraphs)?p.productParagraphs.slice(0,20):[]),...(Array.isArray(p.headings)?p.headings.slice(0,40):[]),...(Array.isArray(p.links)?p.links.slice(0,20).map(l=>l.label):[])].filter(s=>typeof s==="string");
 for(const [product,terms] of Object.entries(groups)){
 const matches=fields.filter(s=>terms.some(term=>(" "+norm(s)+" ").includes(" "+norm(term)+" ")||(/[\u3400-\u9fff]/.test(term)&&norm(s).includes(norm(term))))).slice(0,3);
 if(matches.length)evidence.push({lei:page.lei,source:p.source,product,quotes:[...new Set(matches)],status:"keyword_evidence_only",supplierVerified:false,outreachAllowed:false});
 }
 }
 return {status:evidence.length?"candidate_product_matches":"no_product_evidence",evidence,scope:"aluminium_recycling",supplierVerified:false,outreachAllowed:false};
}
