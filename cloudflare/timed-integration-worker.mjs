import {runLocalResearch} from './timed-local-entry.mjs';

// Test-only Worker entry, never referenced by production configuration.
export default {
  async fetch(request,env){
    const url=new URL(request.url);
    if(url.pathname!=='/test/timed' || request.method!=='POST' || env.RC12_LOCAL_ONLY!=='true') return new Response('Not found',{status:404});
    const result=await runLocalResearch(env,{intervalMs:1000,maxTicks:2});
    return Response.json(result);
  }
};
