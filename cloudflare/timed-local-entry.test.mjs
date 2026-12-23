import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runLocalResearch} from './timed-local-entry.mjs';

test('offline entry requires explicit isolation and database',async()=>{
  for(const env of [{},{RC12_LOCAL_ONLY:'true'},{DB:{}}]) assert.deepEqual(await runLocalResearch(env,{sleep:()=>assert.fail()}),{state:'HOLD',completed:0});
});
test('disabled research stops before database access',async()=>{
  const DB={prepare:()=>assert.fail('database access')};
  assert.deepEqual(await runLocalResearch({DB,RC12_LOCAL_ONLY:'true',RESEARCH_ENABLED:'false'},{sleep:async()=>{}}),{state:'STOP',completed:0});
});
test('aborted entry does not access database or wait',async()=>{
  const c=new AbortController();c.abort();
  assert.deepEqual(await runLocalResearch({DB:{prepare:()=>assert.fail()},RC12_LOCAL_ONLY:'true',RESEARCH_ENABLED:'true'},{signal:c.signal,sleep:()=>assert.fail()}),{state:'STOP',completed:0});
});
