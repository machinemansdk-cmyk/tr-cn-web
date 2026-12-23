import {runLocalResearch,runLocalResearchCycles} from './timed-local-entry.mjs';

// Test-only Worker entry, never referenced by production configuration.
export default {
  async fetch(request,env){
    const url=new URL(request.url);
    if(!['/test/timed','/test/cycles'].includes(url.pathname) || request.method!=='POST' || env.RC12_LOCAL_ONLY!=='true') return new Response('Not found',{status:404});
    const result=url.pathname==='/test/cycles'
      ? await runLocalResearchCycles(env,{intervalMs:1000,maxTicks:1,maxCycles:2})
      : await runLocalResearch(env,{intervalMs:1000,maxTicks:2});
    return Response.json(result);
  }
};
