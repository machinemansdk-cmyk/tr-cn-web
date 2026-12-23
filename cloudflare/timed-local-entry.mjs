import {superviseRecovery} from './recovery-supervisor.mjs';
import {control} from './control.mjs';
import {runCycles} from './timed-cycle.mjs';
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

// Reuse the same isolated D1 binding across bounded cycles; never reset task state.
export async function runLocalResearchCycles(env,{maxCycles=3,intervalMs=10000,maxTicks=2,signal,sleep}={}){
  if(env?.RC12_LOCAL_ONLY !== 'true' || !env.DB) return {state:'HOLD',cycles:0,completed:0};
  return runCycles({maxCycles,signal,runCycle:()=>runLocalResearch(env,{intervalMs,maxTicks,signal,sleep})});
}

// Isolated recovery entry. Startup may be retried only before research execution begins.
export async function runRecoverableLocalResearch(env,{startup=async()=>{},maxRestarts=2,backoffSleep,signal,...cycleOptions}={}){
  if(env?.RC12_LOCAL_ONLY!=='true'||!env.DB)return {state:'HOLD',restarts:0};
  return superviseRecovery({maxRestarts,signal,sleep:backoffSleep,
    checkControl:async()=>env.RESEARCH_ENABLED!=='true'||await control(env.DB).stopped()?'STOP':'RUN',
    run:async()=>{
      await startup();
      try{return await runLocalResearchCycles(env,{...cycleOptions,signal});}
      catch{return {state:'HOLD'};}
    }
  });
}
