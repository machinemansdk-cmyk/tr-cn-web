import test from 'node:test';
import assert from 'node:assert/strict';
import {runLocalRecoveryParent} from './local-recovery-parent.mjs';

test('read-only reconnect never bypasses durable STOP',async()=>{
 const previous=process.env.RC12_LOCAL_ONLY;
 process.env.RC12_LOCAL_ONLY='true';
 try{
  let calls=0;const waits=[];
  const result=await runLocalRecoveryParent({baseUrl:'http://127.0.0.1:8799/',sleep:async ms=>{waits.push(ms);},fetcher:async url=>{
   assert.equal(url.pathname,'/test/control');
   if(++calls===1)throw new TypeError('connection unavailable');
   return Response.json({state:'STOP'});
  }});
  assert.deepEqual(result,{state:'STOP',restarts:0});
  assert.equal(calls,2);assert.deepEqual(waits,[1000]);
 }finally{if(previous===undefined)delete process.env.RC12_LOCAL_ONLY;else process.env.RC12_LOCAL_ONLY=previous;}
});
test('unavailable control is bounded and fails closed',async()=>{
 const previous=process.env.RC12_LOCAL_ONLY;
 process.env.RC12_LOCAL_ONLY='true';
 try{
  let calls=0;const waits=[];
  const result=await runLocalRecoveryParent({baseUrl:'http://127.0.0.1:8799/',sleep:async ms=>{waits.push(ms);},fetcher:async()=>{calls++;throw new TypeError('unavailable');}});
  assert.deepEqual(result,{state:'HOLD',restarts:0});
  assert.equal(calls,3);assert.deepEqual(waits,[1000,2000]);
 }finally{if(previous===undefined)delete process.env.RC12_LOCAL_ONLY;else process.env.RC12_LOCAL_ONLY=previous;}
});
