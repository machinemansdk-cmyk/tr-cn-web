const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TR-CN 研究工作台</title><link rel="stylesheet" href="/research.css"><main><h1>TR-CN 研究工作台</h1><p>研究任务提交、状态查询与初步报告。提交不代表已启动研究。</p><form id="task"><label>访问密钥<input id="token" type="password" autocomplete="off" required></label><label>任务编号<input id="id" required maxlength="64" pattern="[A-Za-z0-9_-]+"></label><label>研究目标<textarea id="prompt" maxlength="4000" rows="5"></textarea></label><button type="submit">提交任务</button><button type="button" id="query">查询任务</button><button type="button" id="clear">清除密钥与结果</button></form><p id="status" role="status"></p><pre id="result"></pre></main><script src="/research.js" defer></script></html>`;
const css=`*{box-sizing:border-box}body{font:16px system-ui,sans-serif;background:#f3f5f8;color:#182432;margin:0}main{max-width:760px;margin:auto;padding:24px}form{display:grid;gap:12px}label{display:grid;gap:6px}input,textarea,button{font:inherit;padding:12px;border:1px solid #8793a0;border-radius:8px}button{background:#fff;color:#182432}button[type=submit]{background:#173e66;color:white}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:white;padding:16px;border-radius:8px}`;
const js=`"use strict";
const el=id=>document.getElementById(id);
let busy=false;
async function request(create){
 if(busy)return;
 if(!el("task").reportValidity())return;
 if(create&&!el("prompt").value.trim()){el("status").textContent="请输入研究目标";return;}
 busy=true;el("result").textContent="";el("status").textContent="正在请求";
 try{
 const id=el("id").value;
 const response=await fetch(create?"/api/tasks":"/api/tasks/"+encodeURIComponent(id),{method:create?"POST":"GET",headers:{Authorization:"Bearer "+el("token").value,"Content-Type":"application/json"},body:create?JSON.stringify({id,prompt:el("prompt").value}):undefined,cache:"no-store",redirect:"error",credentials:"omit",signal:AbortSignal.timeout(15000)});
 const data=await response.json();
 el("status").textContent=response.ok?(create?"任务已保存，等待研究":"查询完成"):"请求未成功："+response.status;
 el("result").textContent=JSON.stringify(data,null,2);
 }catch{el("status").textContent="请求结果不确定，请查询任务编号，不自动重试。";}
 finally{busy=false;}
}
el("task").addEventListener("submit",e=>{e.preventDefault();request(true);});
el("query").addEventListener("click",()=>request(false));
el("clear").addEventListener("click",()=>{el("token").value="";el("result").textContent="";el("status").textContent="";});
`;
export function researchUI(path){
 const assets={"/research":[html,"text/html"],"/research.css":[css,"text/css"],"/research.js":[js,"application/javascript"]};
 const asset=Object.hasOwn(assets,path)?assets[path]:null;
 if(!asset)return null;
 return new Response(asset[0],{headers:{"Content-Type":asset[1]+"; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'"}});
}
