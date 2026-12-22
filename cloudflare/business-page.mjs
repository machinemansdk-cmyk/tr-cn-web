// Extract bounded public business evidence from an already retrieved HTML snapshot.
// No network requests, script execution, personal address harvesting or automatic messaging.
export function extractBusinessPage(snapshot){
 if(!snapshot||typeof snapshot.url!=="string"||typeof snapshot.text!=="string"||snapshot.text.length>262144)return {state:"HOLD"};
 let base;try{base=new URL(snapshot.url);if(base.protocol!=="https:"||base.username||base.password)return {state:"HOLD"};}catch{return {state:"HOLD"};}
 const html=snapshot.text.replace(/<!--[\s\S]*?-->/g," ").replace(/<(script|style|template|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi," ");
 const plain=s=>s.replace(/<[^>]*>/g," ").replace(/&amp;/gi,"&").replace(/&nbsp;/gi," ").replace(/\s+/g," ").trim().slice(0,500);
 const title=plain(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]||"");
 const headings=[...html.matchAll(/<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/gi)].slice(0,40).map(m=>plain(m[1])).filter(Boolean);
 const productParagraphs=[...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].slice(0,120).map(m=>plain(m[1])).filter(s=>/aluminium|aluminum|alüminyum|废铝|铝屑|铝灰|铝渣|铝废料/i.test(s)).slice(0,20);
 const links=new Map();
 for(const m of html.matchAll(/<a\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>([\s\S]*?)<\/a>/gi)){
 const label=plain(m[3]);let u;try{u=new URL((m[1]??m[2]).replace(/&amp;/gi,"&"),base);}catch{continue;}
 if(u.origin!==base.origin||u.username||u.password||u.protocol!=="https:")continue;
 const combined=label+" "+u.pathname;
 if(!/product|contact|about|service|catalog|ürün|iletişim|hakkımızda|produit|kontakt|产品|联系|关于/i.test(combined))continue;
 u.hash="";u.search="";
 if(!links.has(u.href)&&links.size<20)links.set(u.href,{url:u.href,label});
 }
 return {state:"received",source:base.href,title,headings,productParagraphs,links:[...links.values()],authenticityVerified:false,tradeRoleVerified:false,outreachAllowed:false};
}
