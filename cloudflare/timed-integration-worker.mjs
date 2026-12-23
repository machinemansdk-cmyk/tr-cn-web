import {control} from './control.mjs';
import {runLocalResearch,runLocalResearchCycles,runRecoverableLocalResearch} from './timed-local-entry.mjs';

// Test-only Worker entry, never referenced by production configuration.
export default {
  async fetch(request,env){
    const url=new URL(request.url);
    if(url.pathname==='/test/control' && request.method==='GET' && env.RC12_LOCAL_ONLY==='true'){
      const stopped=env.RESEARCH_ENABLED!=='true'||!env.DB||await control(env.DB).stopped();
      return Response.json({state:stopped?'STOP':'RUN',...(typeof env.RC12_INSTANCE_ID==='string'&&env.RC12_INSTANCE_ID?{instanceId:env.RC12_INSTANCE_ID}:{})},{headers:{'Cache-Control':'no-store'}});
    }
    if(!['/test/timed','/test/cycles','/test/cycles-stop','/test/cycle-once','/test/recovery','/test/recovery-stop'].includes(url.pathname) || request.method!=='POST' || env.RC12_LOCAL_ONLY!=='true') return new Response('Not found',{status:404});
    if(url.pathname==='/test/recovery'||url.pathname==='/test/recovery-stop'){
      let attempts=0;
      const result=await runRecoverableLocalResearch(env,{maxCycles:2,maxTicks:1,intervalMs:1000,
        backoffSleep:async()=>{if(url.pathname==='/test/recovery-stop')await env.DB.prepare('UPDATE runtime_control SET stopped=1 WHERE id=1').run();},
        startup:async()=>{if(++attempts===1)throw Object.assign(new Error('Synthetic startup failure'),{code:'RETRYABLE_STARTUP_FAILURE'});}
      });
      return Response.json({...result,attempts});
    }
    if(url.pathname==='/test/cycles-stop'){
      let waits=0;
      const result=await runLocalResearchCycles(env,{intervalMs:1000,maxTicks:1,maxCycles:2,
        sleep:async()=>{
          if(++waits===2) await env.DB.prepare('UPDATE runtime_control SET stopped=1').run();
        }
      });
      return Response.json(result);
    }
    if(url.pathname==='/test/cycle-once') return Response.json(await runLocalResearchCycles(env,{intervalMs:1000,maxTicks:1,maxCycles:1}));
    const result=url.pathname==='/test/cycles'
      ? await runLocalResearchCycles(env,{intervalMs:1000,maxTicks:1,maxCycles:2})
      : await runLocalResearch(env,{intervalMs:1000,maxTicks:2});
    return Response.json(result);
  }
};
