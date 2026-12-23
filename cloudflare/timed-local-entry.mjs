import {runTimed} from './timed-runner.mjs';
import {tick} from './tick.mjs';

// Explicit offline entry: no external transport, no production configuration.
export async function runLocalResearch(env,{intervalMs=10000,maxTicks=2,signal,sleep}={}){
  if(env?.RC12_LOCAL_ONLY !== 'true' || !env.DB) return {state:'HOLD',completed:0};
  const localEnv={DB:env.DB,RESEARCH_ENABLED:env.RESEARCH_ENABLED};
  return runTimed({intervalMs,maxTicks,signal,sleep,tick:()=>tick(localEnv,{
    signal:signal ? AbortSignal.any([signal,AbortSignal.timeout(20000)]) : AbortSignal.timeout(20000),
    transport:async()=>{throw Error('External transport disabled in local acceptance');}
  })});
}
