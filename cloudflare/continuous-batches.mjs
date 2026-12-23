import {setTimeout as delay} from 'node:timers/promises';

// Explicit opt-in loop; durable task state and budget remain owned by the engine.
export async function runContinuousBatches({runBatch,checkControl,signal,intervalMs=60000,maxBatches=Infinity,checkDuringWait,waitReadRetries=0,sleep=(ms,signal)=>delay(ms,undefined,{signal})}={}){
 if(typeof runBatch!=='function'||typeof checkControl!=='function'||typeof sleep!=='function'||!Number.isSafeInteger(waitReadRetries)||waitReadRetries<0||waitReadRetries>5||!Number.isSafeInteger(intervalMs)||intervalMs<1000||intervalMs>300000||!(maxBatches===Infinity||(Number.isSafeInteger(maxBatches)&&maxBatches>=1)))throw new TypeError('Invalid continuous batch options');
 let batches=0,completed=0;
 const result=state=>({state,batches,completed});
 while(batches<maxBatches){
  if(signal?.aborted)return result('STOP');
  let control;
  try{control=await checkControl({signal});}catch{return result(signal?.aborted?'STOP':'HOLD');}
  if(signal?.aborted||control==='STOP')return result('STOP');
  if(control!=='RUN')return result('HOLD');
  let batch;
  try{batch=await runBatch({signal});}catch{return result(signal?.aborted?'STOP':'HOLD');}
  if(!batch||!Number.isSafeInteger(batch.completed)||batch.completed<0||!Number.isSafeInteger(completed+batch.completed))return result('HOLD');
  completed+=batch.completed;
  if(signal?.aborted||batch.state==='STOP')return result('STOP');
  if(batch.state!=='IDLE'&&(batch.state!=='COMPLETE'||batch.completed===0))return result('HOLD');
  // Count bounded polling attempts separately from completed research tasks.
  batches++;
  if(batches>=maxBatches)return result(batch.state==='IDLE'?'IDLE':'COMPLETE');
  try{
   if(!checkDuringWait)await sleep(intervalMs,signal);
   else for(let remaining=intervalMs;remaining>0;){
    const slice=Math.min(1000,remaining);
    await sleep(slice,signal);remaining-=slice;
    if(signal?.aborted)return result('STOP');
    let state;
    for(let attempt=0;;attempt++){
     if(signal?.aborted)return result('STOP');
     try{state=await checkDuringWait({signal});}catch{state='HOLD';}
     if(signal?.aborted)return result('STOP');
     if(state!=='HOLD'||attempt>=waitReadRetries)break;
     await sleep(1000,signal);
    }
    if(state==='STOP')return result('STOP');
    if(state!=='RUN')return result('HOLD');
   }
  }catch{return result(signal?.aborted?'STOP':'HOLD');}
 }
 return result('COMPLETE');
}
