import test from 'node:test';
import assert from 'node:assert/strict';
import {runContinuousBatches} from './continuous-batches.mjs';
const good=async()=>({state:'COMPLETE',completed:2});
const run=async()=> 'RUN';
test('three sequential batches with pacing and cumulative counts',async()=>{
 const waits=[];let checks=0;
 const r=await runContinuousBatches({runBatch:good,checkControl:async()=>{checks++;return 'RUN'},maxBatches:3,sleep:async ms=>waits.push(ms)});
 assert.deepEqual(r,{state:'COMPLETE',batches:3,completed:6});assert.equal(checks,3);assert.deepEqual(waits,[60000,60000]);
});
test('durable STOP before next batch',async()=>{
 let checks=0,calls=0;
 const r=await runContinuousBatches({checkControl:async()=>++checks===1?'RUN':'STOP',runBatch:async()=>{calls++;return good()},sleep:async()=>{}});
 assert.deepEqual(r,{state:'STOP',batches:1,completed:2});assert.equal(calls,1);
});
test('abort during actual timer wait',async()=>{
 const controller=new AbortController();
 const r=await runContinuousBatches({checkControl:run,runBatch:async()=>{setTimeout(()=>controller.abort(),10);return good()},signal:controller.signal});
 assert.deepEqual(r,{state:'STOP',batches:1,completed:2});
});
test('unknown control or failed control cannot execute',async()=>{
 for(const checkControl of [async()=> 'UNKNOWN',async()=>{throw Error('offline')}]) {
  const r=await runContinuousBatches({checkControl,runBatch:async()=>assert.fail('must not execute')});
  assert.deepEqual(r,{state:'HOLD',batches:0,completed:0});
 }
});
test('ambiguous batch failure never retries',async()=>{
 let calls=0;
 const r=await runContinuousBatches({checkControl:run,runBatch:async()=>{calls++;throw Error('ambiguous')}});
 assert.equal(r.state,'HOLD');assert.equal(calls,1);
});
test('zero progress and invalid counts fail closed',async()=>{
 for(const completed of [0,-1,NaN,1.5]) {
  const r=await runContinuousBatches({checkControl:run,runBatch:async()=>({state:'COMPLETE',completed})});
  assert.equal(r.state,'HOLD');assert.equal(r.batches,0);
 }
});
test('partial progress on HOLD is preserved',async()=>{
 const r=await runContinuousBatches({checkControl:run,runBatch:async()=>({state:'HOLD',completed:1})});
 assert.deepEqual(r,{state:'HOLD',batches:0,completed:1});
});
test('invalid pacing rejected',async()=>{
 await assert.rejects(runContinuousBatches({checkControl:run,runBatch:good,intervalMs:0}),TypeError);
});

test('idle polls resume work after paced wait',async()=>{
 const events=[];let calls=0;
 const r=await runContinuousBatches({maxBatches:2,intervalMs:1000,checkControl:async()=> 'RUN',sleep:async ms=>events.push(ms),runBatch:async()=>++calls===1?{state:'IDLE',completed:0}:{state:'COMPLETE',completed:1}});
 assert.deepEqual(r,{state:'COMPLETE',batches:2,completed:1});
 assert.deepEqual(events,[1000]);
});
test('bounded idle polls do not inflate research count',async()=>{
 let calls=0,waits=0;
 const r=await runContinuousBatches({maxBatches:3,intervalMs:1000,checkControl:async()=> 'RUN',sleep:async()=>{waits++;},runBatch:async()=>{calls++;return {state:'IDLE',completed:0};}});
 assert.deepEqual(r,{state:'IDLE',batches:3,completed:0});
 assert.equal(calls,3);assert.equal(waits,2);
});
test('STOP during idle wait prevents another batch',async()=>{
 let stopped=false,calls=0;
 const r=await runContinuousBatches({maxBatches:3,intervalMs:1000,checkControl:async()=>stopped?'STOP':'RUN',sleep:async()=>{stopped=true;},runBatch:async()=>{calls++;return {state:'IDLE',completed:0};}});
 assert.deepEqual(r,{state:'STOP',batches:1,completed:0});assert.equal(calls,1);
});

test('database disappears during paced wait and prevents another batch',async()=>{
 const {mkdtempSync,renameSync,rmSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const {DatabaseSync}=await import('node:sqlite');
 const {readLocalControl}=await import('./local-readonly-control.mjs');
 const root=mkdtempSync(join(tmpdir(),'rc12-wait-db-'));
 const file=join(root,'control.sqlite');
 const previous=process.env.RC12_LOCAL_ONLY;
 process.env.RC12_LOCAL_ONLY='true';
 try{
  const db=new DatabaseSync(file);
  try{db.exec('CREATE TABLE runtime_control(id INTEGER PRIMARY KEY, stopped INTEGER); INSERT INTO runtime_control VALUES(1,0)');}finally{db.close();}
  assert.equal(readLocalControl(root),'RUN');
  let calls=0,waits=0;
  const result=await runContinuousBatches({intervalMs:60000,maxBatches:2,
   checkControl:async()=>readLocalControl(root),
   checkDuringWait:async()=>readLocalControl(root),
   runBatch:async()=>{calls++;return {state:'COMPLETE',completed:1};},
   sleep:async ms=>{assert.equal(ms,1000);assert.equal(++waits,1);renameSync(file,join(root,'control.unavailable'));}});
  assert.deepEqual(result,{state:'HOLD',batches:1,completed:1});
  assert.equal(calls,1);assert.equal(waits,1);
  assert.equal(readLocalControl(root),'HOLD');
 }finally{
  if(previous===undefined)delete process.env.RC12_LOCAL_ONLY;else process.env.RC12_LOCAL_ONLY=previous;
  rmSync(root,{recursive:true,force:true});
 }
});

test('bounded wait read recovery resumes only after RUN',async()=>{
 let calls=0,checks=0;const waits=[];
 const r=await runContinuousBatches({intervalMs:1000,maxBatches:2,waitReadRetries:2,checkControl:run,
  checkDuringWait:async()=>++checks===1?'HOLD':'RUN',
  sleep:async ms=>waits.push(ms),runBatch:async()=>{calls++;return good();}});
 assert.deepEqual(r,{state:'COMPLETE',batches:2,completed:4});
 assert.equal(calls,2);assert.equal(checks,2);assert.deepEqual(waits,[1000,1000]);
});
test('persistent wait read failure exhausts bounded retries without executing',async()=>{
 let calls=0,checks=0;
 const r=await runContinuousBatches({intervalMs:1000,maxBatches:2,waitReadRetries:2,checkControl:run,
  checkDuringWait:async()=>{checks++;throw Error('read failure');},
  sleep:async()=>{},runBatch:async()=>{calls++;return good();}});
 assert.deepEqual(r,{state:'HOLD',batches:1,completed:2});
 assert.equal(calls,1);assert.equal(checks,3);
});
test('STOP during wait read recovery prevents further execution',async()=>{
 let calls=0,checks=0;
 const r=await runContinuousBatches({intervalMs:1000,maxBatches:2,waitReadRetries:5,checkControl:run,
  checkDuringWait:async()=>++checks===1?'HOLD':'STOP',
  sleep:async()=>{},runBatch:async()=>{calls++;return good();}});
 assert.deepEqual(r,{state:'STOP',batches:1,completed:2});
 assert.equal(calls,1);assert.equal(checks,2);
});
