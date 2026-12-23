const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TR-CN 研究工作台</title><link rel="stylesheet" href="/research.css"><main><h1>TR-CN 研究工作台</h1><p>研究任务提交、状态查询与初步报告。提交不代表已启动研究。</p><form id="task"><label>访问密钥<input id="token" type="password" autocomplete="off" required></label><label>任务编号<input id="id" required maxlength="64" pattern="[A-Za-z0-9_-]+"></label><label>研究目标<textarea id="prompt" maxlength="4000" rows="5"></textarea></label><fieldset><legend>独立贸易研究（无需 AI）</legend><label>结束年份<input id="year" type="number" min="2001" max="2099" value="2024"></label><label>报告国数字代码<input id="reporter" type="number" min="1" max="999" placeholder="792 土耳其"></label><label>伙伴国数字代码<input id="partner" type="number" min="0" max="999" value="0"></label><label>HS 编码<input id="hs" maxlength="6" placeholder="7602"></label><label>方向<select id="flow"><option value="M">进口</option><option value="X">出口</option></select></label><button type="button" id="trade">提交贸易研究</button></fieldset><fieldset><legend>独立企业发现（无需 AI）</legend><label>行业关键词<input id="keyword" maxlength="80" placeholder="Aluminium"></label><label>登记国家（可选）<input id="country" maxlength="2" pattern="[A-Za-z]{2}" placeholder="TR 土耳其 / CN 中国"></label><button type="button" id="discovery">提交企业发现任务</button></fieldset><button type="submit">提交 AI 研究任务</button><button type="button" id="query">查询任务</button><button type="button" id="clear">清除密钥与结果</button></form><p id="status" role="status"></p><pre id="result"></pre></main><script src="/research.js" defer></script></html>`;
const css=`*{box-sizing:border-box}body{font:16px system-ui,sans-serif;background:#f3f5f8;color:#182432;margin:0}main{max-width:760px;margin:auto;padding:24px}form{display:grid;gap:12px}label{display:grid;gap:6px}input,textarea,button,select{font:inherit;padding:12px;border:1px solid #8793a0;border-radius:8px}button{background:#fff;color:#182432}button[type=submit]{background:#173e66;color:white}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:white;padding:16px;border-radius:8px}`;
const js=`"use strict";
const el=id=>document.getElementById(id);
let busy=false,generation=0;
async function request(create,trade=false,discovery=false){
 if(busy)return;
 if(!el("task").reportValidity())return;
 if(create&&!trade&&!discovery&&!el("prompt").value.trim()){el("status").textContent="请输入研究目标";return;}
 if(trade&&(!el("reporter").value||!el("year").value||!el("partner").value||!/^\\d{4}(\\d{2})?$/.test(el("hs").value))){el("status").textContent="请填写有效贸易参数";return;}
 if(discovery&&el("keyword").value.trim().length<3){el("status").textContent="请输入至少3个字符的关键词";return;}
 const current=++generation;
 busy=true;el("result").textContent="";el("status").textContent="正在请求";
 try{
 const id=el("id").value;
 const response=await fetch(create?(trade?"/api/tasks/trade":discovery?"/api/tasks/discovery":"/api/tasks"):"/api/tasks/"+encodeURIComponent(id),{method:create?"POST":"GET",headers:{Authorization:"Bearer "+el("token").value,"Content-Type":"application/json"},body:create?JSON.stringify(trade?{id,query:{year:Number(el("year").value),reporter:Number(el("reporter").value),partner:Number(el("partner").value),hs:el("hs").value,flow:el("flow").value}}:discovery?{id,keyword:el("keyword").value.trim(),...(el("country").value.trim()?{country:el("country").value.trim().toUpperCase()}: {})}:{id,prompt:el("prompt").value}):undefined,cache:"no-store",redirect:"error",credentials:"omit",signal:AbortSignal.timeout(15000)});
 const data=await response.json();
 if(current!==generation)return;
 el("status").textContent=response.ok?(create?"任务已保存，等待研究":"查询完成"):"请求未成功："+response.status;
 const report=data.report;
 if(response.ok&&!create&&report){
 const lines=[];
 if(report.discovery?.country)lines.push("登记国家："+report.discovery.country);
 if(Array.isArray(report.registryResults))lines.push("法人登记查询："+report.registryResults.length+"项");
 if(Array.isArray(report.profileResults))lines.push("经营资料查询："+report.profileResults.length+"项");
 if(Array.isArray(report.businessPages))lines.push("网页证据查询："+report.businessPages.length+"项");
 if(report.productScreening){
 const labels={aluminium_scrap:"废铝",aluminium_chips:"铝屑",aluminium_dross:"铝灰"};
 const matches=Array.isArray(report.productScreening.evidence)?report.productScreening.evidence:[];
 const names=[...new Set(matches.map(x=>labels[x.product]).filter(Boolean))];
 lines.push(names.length?"候选产品："+names.join("、")+"（仅关键词证据）":"未发现目标产品证据");
 }
 if(report.mirror?.state==="received"){
 if(report.mirror.requiresReconciliation)lines.push("双边贸易统计需核对");
 if(Number.isFinite(report.mirror.valueRatio))lines.push("进口/出口金额比："+report.mirror.valueRatio.toFixed(2));
 }else if(report.mirror)lines.push("双边统计暂不可比较");
 if(report.outreachAllowed===false)lines.push("尚未核实交易资格，未发送商务联系");
 if(lines.length)el("status").textContent="查询完成｜"+lines.join("｜");
 }
 el("result").textContent=JSON.stringify(data,null,2);
 }catch{if(current!==generation)return;el("status").textContent="请求结果不确定，请查询任务编号，不自动重试。";}
 finally{busy=false;}
}
el("task").addEventListener("submit",e=>{e.preventDefault();request(true);});
el("trade").addEventListener("click",()=>request(true,true));
el("discovery").addEventListener("click",()=>request(true,false,true));
el("query").addEventListener("click",()=>request(false));
el("clear").addEventListener("click",()=>{generation++;el("token").value="";el("result").textContent="";el("status").textContent="";});
`;
export function researchUI(path){
 const assets={"/research":[html,"text/html"],"/research.css":[css,"text/css"],"/research.js":[js,"application/javascript"]};
 const asset=Object.hasOwn(assets,path)?assets[path]:null;
 if(!asset)return null;
 return new Response(asset[0],{headers:{"Content-Type":asset[1]+"; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'"}});
}
