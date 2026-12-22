import {researchUI} from "./research-ui.mjs";
import {taskApi} from "./task-api.mjs";
import {tick} from "./tick.mjs";
export default {
 async scheduled(event,env,ctx){ctx.waitUntil(tick(env).then(r=>console.log(JSON.stringify({state:r.state}))).catch(()=>console.error('Scheduled research held')));},
 async fetch(request,env={}) {
  const url=new URL(request.url);
  if(request.method==="GET"&&url.pathname==="/health")return Response.json({service:"tr-cn-web",state:"bootstrap",researchEnabled:false},{headers:{"Cache-Control":"no-store"}});
  if(request.method==="GET"&&url.pathname==="/health/db"){
   let ready=false;
   try{
    const row=await env.DB.prepare("SELECT stopped FROM runtime_control WHERE id=1").first();
    await env.DB.prepare("SELECT id FROM tasks LIMIT 1").first();
    await env.DB.prepare("SELECT provider FROM quota LIMIT 1").first();
    ready=row?.stopped===0||row?.stopped===1;
   }catch{}
   return Response.json({databaseReady:ready},{status:ready?200:503,headers:{"Cache-Control":"no-store"}});
  }
  if(request.method==="GET"){const ui=researchUI(url.pathname);if(ui)return ui;}
  if(url.pathname==="/api/tasks"||url.pathname.startsWith("/api/tasks/"))return taskApi(request,env);
  return new Response("Not found",{status:404});
 }
};
