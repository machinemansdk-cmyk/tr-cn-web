import {tick} from "./tick.mjs";
export default {
 async scheduled(event,env,ctx){ctx.waitUntil(tick(env).then(r=>console.log(JSON.stringify({state:r.state}))).catch(()=>console.error('Scheduled research held')));},
 async fetch(request) {
  const url=new URL(request.url);
  if(request.method==="GET"&&url.pathname==="/health")return Response.json({service:"tr-cn-web",state:"bootstrap",researchEnabled:false},{headers:{"Cache-Control":"no-store"}});
  return new Response("Not found",{status:404});
 }
};
