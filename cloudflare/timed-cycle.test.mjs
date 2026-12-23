import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runCycles} from './timed-cycle.mjs';

test('cycles execute sequentially and accumulate completed ticks',async()=>{
 const events=[];
 const r=await runCycles({maxCycles:3,runCycle:async()=>{events.push('start');await Promise.resolve();events.push('end');return {state:'COMPLETE',completed:2};}});
 assert.deepEqual(events,['start','end','start','end','start','end']);
 assert.deepEqual(r,{state:'COMPLETE',cycles:3,completed:6});
});
for(const state of ['STOP','HOLD'])test(state+' terminates continuation',async()=>{
 let calls=0;
 const r=await runCycles({runCycle:async()=>++calls===1?{state:'COMPLETE',completed:2}:{state,completed:1}});
 assert.deepEqual(r,{state,cycles:1,completed:3});assert.equal(calls,2);
});
test('abort between cycles prevents next invocation',async()=>{
 const c=new AbortController();
 const r=await runCycles({signal:c.signal,runCycle:async()=>{c.abort();return {state:'COMPLETE',completed:2};}});
 assert.deepEqual(r,{state:'STOP',cycles:1,completed:2});
});
test('zero progress holds',async()=>assert.deepEqual(await runCycles({runCycle:async()=>({state:'COMPLETE',completed:0})}),{state:'HOLD',cycles:0,completed:0}));
test('invalid result holds',async()=>assert.deepEqual(await runCycles({runCycle:async()=>null}),{state:'HOLD',cycles:0,completed:0}));
test('invalid cycle bounds reject',async()=>{for(const maxCycles of [0,101,1.5])await assert.rejects(runCycles({maxCycles,runCycle:async()=>assert.fail()}),TypeError);});
test('exception stops continuation',async()=>{let calls=0;await assert.rejects(runCycles({runCycle:async()=>{calls++;throw Error('failure');}}),/failure/);assert.equal(calls,1);});

test('IDLE before progress exits without counting a cycle',async()=>{
 let calls=0;
 assert.deepEqual(await runCycles({maxCycles:3,runCycle:async()=>{calls++;return {state:'IDLE',completed:0};}}),{state:'IDLE',cycles:0,completed:0});
 assert.equal(calls,1);
});
test('IDLE preserves partial cycle progress',async()=>{
 let calls=0;
 assert.deepEqual(await runCycles({maxCycles:3,runCycle:async()=>++calls===1?{state:'COMPLETE',completed:2}:{state:'IDLE',completed:1}}),{state:'IDLE',cycles:1,completed:3});
 assert.equal(calls,2);
});
