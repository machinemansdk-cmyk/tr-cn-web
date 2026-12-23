import {test} from 'node:test';
import assert from 'node:assert/strict';
import {superviseRecovery} from './recovery-supervisor.mjs';
const retry=()=>Object.assign(new Error('startup'),{code:'RETRYABLE_STARTUP_FAILURE'});
const base={checkControl:async()=> 'RUN',sleep:async()=>{}};
test('bounded retries and exponential backoff',async()=>{
 let calls=0;const waits=[];
 const r=await superviseRecovery({...base,sleep:async ms=>waits.push(ms),run:async()=>{if(++calls<3)throw retry();return {state:'COMPLETE'};}});
 assert.equal(r.state,'COMPLETE');assert.equal(r.restarts,2);assert.equal(calls,3);assert.deepEqual(waits,[1000,2000]);
});
test('retry limit holds',async()=>{let calls=0;const r=await superviseRecovery({...base,run:async()=>{calls++;throw retry();}});assert.deepEqual(r,{state:'HOLD',restarts:2});assert.equal(calls,3);});
for(const state of ['STOP','HOLD'])test('durable '+state+' blocks retry',async()=>{let calls=0;let control='RUN';const r=await superviseRecovery({...base,checkControl:async()=>control,sleep:async()=>{control=state;},run:async()=>{calls++;throw retry();}});assert.equal(r.state,state);assert.equal(calls,1);});
test('unknown exception never retries',async()=>{let calls=0;const r=await superviseRecovery({...base,run:async()=>{calls++;throw Error('unknown');}});assert.equal(r.state,'HOLD');assert.equal(calls,1);});
test('control read failure holds',async()=>assert.deepEqual(await superviseRecovery({...base,checkControl:async()=>{throw Error('DB');},run:async()=>assert.fail()}),{state:'HOLD',restarts:0}));
test('abort during backoff prevents restart',async()=>{const c=new AbortController();let calls=0;const r=await superviseRecovery({...base,signal:c.signal,sleep:async()=>c.abort(),run:async()=>{calls++;throw retry();}});assert.equal(r.state,'STOP');assert.equal(calls,1);});
test('returned HOLD or STOP never retries',async()=>{for(const state of ['HOLD','STOP']){let calls=0;const r=await superviseRecovery({...base,run:async()=>{calls++;return {state};}});assert.equal(r.state,state);assert.equal(calls,1);}});
test('invalid restart limits reject',async()=>{for(const maxRestarts of [-1,6,1.5])await assert.rejects(superviseRecovery({...base,maxRestarts,run:async()=>assert.fail()}),TypeError);});
