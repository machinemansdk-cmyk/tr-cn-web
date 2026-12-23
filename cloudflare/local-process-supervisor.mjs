import {spawn} from 'node:child_process';
import {superviseRecovery} from './recovery-supervisor.mjs';

// Local acceptance only. No shell, detached process, or external transport.
export async function superviseLocalProcess({script,args=[],checkControl,signal,maxRestarts=2,sleep}={}){
  if(typeof script!=='string'||!script.endsWith('.mjs')||!Array.isArray(args)||args.some(a=>typeof a!=='string'))throw new TypeError('Invalid local child options');
  return superviseRecovery({checkControl,signal,maxRestarts,sleep,run:async()=>{
    if(signal?.aborted)return {state:'STOP'};
    const outcome=await new Promise((resolve,reject)=>{
      const child=spawn(process.execPath,[script,...args],{shell:false,stdio:'ignore',signal,env:{...process.env,RC12_LOCAL_ONLY:'true',RESEARCH_ENABLED:'false'}});
      child.once('error',reject);
      child.once('close',(code,terminationSignal)=>resolve({code,terminationSignal}));
    });
    if(signal?.aborted)return {state:'STOP'};
    // Exit zero is emitted by the recovery child only after exactly one completed cycle.
    if(outcome.code===0)return {state:'COMPLETE',completed:1};
    if(outcome.code===10&&!outcome.terminationSignal)return {state:'IDLE',completed:0};
    // Dedicated startup failure exit code; unknown crashes are held for safety.
    if(outcome.code===75&&!outcome.terminationSignal)throw Object.assign(new Error('Retryable child startup failure'),{code:'RETRYABLE_STARTUP_FAILURE'});
    return {state:'HOLD'};
  }});
}
