import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';

// Own only the local test Worker; never deploy or modify durable control.
export async function withLocalWorker({persist,port=8802,signal,run}={}){
 if(process.env.RC12_LOCAL_ONLY!=='true'||typeof persist!=='string'||!persist||!Number.isInteger(port)||port<1024||port>65535||typeof run!=='function')return {state:'HOLD'};
 if(signal?.aborted)return {state:'STOP'};
 const baseUrl='http://127.0.0.1:'+port+'/';
 const cwd=fileURLToPath(new URL('.',import.meta.url));
 const executable=fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js',import.meta.url));
 const instanceId=randomUUID();
 const child=spawn(process.execPath,[executable,'dev','--local','--persist-to',persist,'--config','wrangler.timed-integration.toml','--ip','127.0.0.1','--port',String(port),'--var','RC12_INSTANCE_ID:'+instanceId],{cwd,shell:false,stdio:'ignore'});
 let failed=false;
 const closed=new Promise(resolve=>{child.once('error',()=>{failed=true;resolve();});child.once('close',()=>{failed=true;resolve();});});
 try{
  for(let i=0;i<30;i++){
   if(signal?.aborted)return {state:'STOP'};
   if(failed)return {state:'HOLD'};
   let ready=false;
   try{
    const r=await fetch(baseUrl+'test/control',{redirect:'error',signal:AbortSignal.timeout(1000)});
    if(r.ok){
     const data=await r.json();
     if(data.instanceId!==instanceId)return {state:'HOLD'};
     if(data.state==='STOP')return {state:'STOP'};
     ready=data.state==='RUN';
    }
   }catch(error){if(signal?.aborted)return {state:'STOP'};}
   if(signal?.aborted)return {state:'STOP'};
   if(failed)return {state:'HOLD'};
   // Never retry a task after execution starts: its durable outcome may be ambiguous.
   if(ready){
    try{return await run({baseUrl,signal});}
    catch{return {state:signal?.aborted?'STOP':'HOLD'};}
   }
   await delay(1000);
  }
  return {state:'HOLD'};
 }finally{
  if(!failed)child.kill();
  await Promise.race([closed,delay(3000)]);
  if(!failed)child.kill('SIGKILL');
 }
}
