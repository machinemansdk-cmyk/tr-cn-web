import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runTimed} from './timed-runner.mjs';

test('sequential ticks wait before each execution', async () => {
  const events=[];
  const result=await runTimed({intervalMs:10,maxTicks:2,sleep:async ms=>events.push(ms),tick:async()=>{events.push('start');await Promise.resolve();events.push('end');return {state:'ok'};}});
  assert.deepEqual(events,[10,'start','end',10,'start','end']);
  assert.deepEqual(result,{state:'COMPLETE',completed:2});
});
test('STOP before first wait',async()=>{
  const c=new AbortController();c.abort();
  assert.deepEqual(await runTimed({signal:c.signal,tick:()=>assert.fail(),sleep:()=>assert.fail()}),{state:'STOP',completed:0});
});
test('STOP during wait prevents tick',async()=>{
  const c=new AbortController();
  assert.deepEqual(await runTimed({signal:c.signal,sleep:async()=>c.abort(),tick:()=>assert.fail()}),{state:'STOP',completed:0});
});
for(const state of ['STOP','HOLD']) test(state+' from tick terminates loop',async()=>{
  let calls=0;
  assert.deepEqual(await runTimed({sleep:async()=>{},tick:async()=>({state:++calls===1?'ok':state}),maxTicks:3}),{state,completed:1});
  assert.equal(calls,2);
});
test('invalid result holds',async()=>{
  assert.deepEqual(await runTimed({sleep:async()=>{},tick:async()=>null}),{state:'HOLD',completed:0});
});
test('invalid bounds reject',async()=>{
  for(const options of [{intervalMs:0},{intervalMs:300001},{maxTicks:101},{maxTicks:0},{maxTicks:1.5}]) await assert.rejects(runTimed({tick:async()=>({state:'ok'}),...options}),TypeError);
});
test('tick exception prevents further execution',async()=>{
  let calls=0;
  await assert.rejects(runTimed({sleep:async()=>{},tick:async()=>{calls++;throw Error('failure');}}),/failure/);
  assert.equal(calls,1);
});

test('idle never counts as completed research',async()=>{
  for(const state of ['idle','IDLE']){
    let calls=0;
    assert.deepEqual(await runTimed({maxTicks:3,sleep:async()=>{},tick:async()=>{calls++;return {state};}}),{state:'IDLE',completed:0});
    assert.equal(calls,1);
  }
});
test('idle preserves prior completed research',async()=>{
  let calls=0;
  assert.deepEqual(await runTimed({maxTicks:4,sleep:async()=>{},tick:async()=>({state:++calls<=2?'ok':'idle'})}),{state:'IDLE',completed:2});
  assert.equal(calls,3);
});
