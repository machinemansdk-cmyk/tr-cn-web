import {readLocalControlSnapshot} from './local-readonly-control.mjs';
import {runCycles} from './timed-cycle.mjs';
import {runContinuousBatches} from './continuous-batches.mjs';
import {withLocalWorker} from './local-worker-manager.mjs';
import {runLocalRecoveryParent} from './local-recovery-parent.mjs';
import {pathToFileURL} from 'node:url';

export async function runManagedLocalResearch({persist,port=8802,signal}={}){
 return withLocalWorker({persist,port,signal,run:({baseUrl,signal})=>runLocalRecoveryParent({baseUrl,signal})});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const controller=new AbortController();
 const stop=()=>controller.abort();
 process.once('SIGINT',stop);
 process.once('SIGTERM',stop);
 try{
  const options={persist:process.argv[2],port:process.argv[3]===undefined?8802:Number(process.argv[3]),signal:controller.signal};
  const count=process.argv[4]===undefined?null:Number(process.argv[4]);
  const continuous=process.argv[4]==='continuous';
  const batchSize=process.argv[5]===undefined?3:Number(process.argv[5]);
  const intervalMs=process.argv[6]===undefined?60000:Number(process.argv[6]);
  const maxBatches=process.argv[7]===undefined?Infinity:Number(process.argv[7]);
  const validContinuous=Number.isSafeInteger(batchSize)&&batchSize>=1&&batchSize<=100&&Number.isSafeInteger(intervalMs)&&intervalMs>=1000&&intervalMs<=300000&&(maxBatches===Infinity||(Number.isSafeInteger(maxBatches)&&maxBatches>=1));
  const result=continuous?(validContinuous?await runManagedContinuous({...options,maxCycles:batchSize,intervalMs,maxBatches}):{state:'HOLD',completed:0}):count===null?await runManagedLocalResearch(options):
   Number.isSafeInteger(count)&&count>=1&&count<=100?await runManagedLocalCycles({...options,maxCycles:count}):{state:'HOLD',completed:0};
  console.log(JSON.stringify(result));
  // A bounded idle run is a normal exit; JSON retains the distinction from completed work.
  process.exitCode=result.state==='COMPLETE'||result.state==='IDLE'?0:result.state==='STOP'?2:1;
 }finally{
  process.removeListener('SIGINT',stop);
  process.removeListener('SIGTERM',stop);
 }
}

export async function runManagedLocalCycles({persist,port=8802,signal,maxCycles=3}={}){
 return withLocalWorker({persist,port,signal,run:({baseUrl,signal})=>runCycles({maxCycles,signal,runCycle:async()=>{
  const r=await runLocalRecoveryParent({baseUrl,signal});
  if(r.state==='STOP')return {state:'STOP',completed:0};
  if(r.state==='IDLE'&&r.result?.completed===0)return {state:'IDLE',completed:0};
  if(r.state==='COMPLETE'&&r.result?.completed===1)return {state:'COMPLETE',completed:1};
  return {state:'HOLD',completed:0};
 }})});
}

 // Explicit opt-in; each batch owns and verifies its own local Worker.
export async function runManagedContinuous({persist,port=8802,signal,maxCycles=3,intervalMs=60000,maxBatches=Infinity,sleep}={}){
 if(process.env.RC12_LOCAL_ONLY!=='true'||typeof persist!=='string'||!persist||!Number.isInteger(port)||port<1024||port>65535||!Number.isSafeInteger(maxCycles)||maxCycles<1||maxCycles>100)return {state:'HOLD',batches:0,completed:0};
 const initial=readLocalControlSnapshot(persist);
 if(signal?.aborted||initial.state==='STOP')return {state:'STOP',batches:0,completed:0};
 if(initial.state!=='RUN'||!initial.identity)return {state:'HOLD',batches:0,completed:0};
 const identity=initial.identity;
 let identityLost=false;
 const check=()=>{
  if(signal?.aborted)return 'STOP';
  const current=readLocalControlSnapshot(persist);
  if(current.identity&&(current.identity.path!==identity.path||current.identity.dev!==identity.dev||current.identity.ino!==identity.ino))identityLost=true;
  if(current.state==='STOP')return 'STOP';
  return identityLost?'HOLD':current.state;
 };
 return runContinuousBatches({signal,intervalMs,maxBatches,sleep,
  waitReadRetries:2,
  checkDuringWait:async()=>check(),
  // Each managed batch checks durable STOP through its authenticated Worker before executing.
  checkControl:async()=>check(),
  runBatch:async({signal})=>{
   const batch=await runManagedLocalCycles({persist,port,signal,maxCycles});
   // Worker readiness can return STOP before any cycle has started.
   if(batch?.state==='STOP'&&batch.completed===undefined)return {...batch,completed:0};
   return batch;
  }
 });
}
