import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runChildCycle} from './local-recovery-child.mjs';
const baseUrl='http://127.0.0.1:8799/';
const ok=()=>Response.json({state:'COMPLETE',cycles:1,completed:1});
function isolated(t){
 const keys=['RC12_LOCAL_ONLY','RESEARCH_ENABLED'];
 const old=keys.map(k=>process.env[k]);
 process.env.RC12_LOCAL_ONLY='true';process.env.RESEARCH_ENABLED='false';
 t.after(()=>keys.forEach((k,i)=>old[i]===undefined?delete process.env[k]:process.env[k]=old[i]));
}
test('local child probes before exactly one write',async t=>{
 isolated(t);const calls=[];
 const code=await runChildCycle({baseUrl,fetcher:async(u,o)=>{calls.push([u.pathname,o.method??'GET']);return calls.length===1?new Response(null,{status:404}):ok();}});
 assert.equal(code,0);assert.deepEqual(calls,[['/','GET'],['/test/cycle-once','POST']]);
});
test('startup probe failure alone permits retry',async t=>{
 isolated(t);let calls=0;
 assert.equal(await runChildCycle({baseUrl,fetcher:async()=>{calls++;throw Error('offline');}}),75);assert.equal(calls,1);
});
test('ambiguous write failure is never retryable',async t=>{
 isolated(t);let calls=0;
 assert.equal(await runChildCycle({baseUrl,fetcher:async()=>{if(++calls===1)return new Response(null,{status:404});throw Error('lost response');}}),1);assert.equal(calls,2);
});
test('nonloopback and malformed URLs are rejected before fetch',async t=>{
 isolated(t);let calls=0;
 for(const url of ['https://127.0.0.1:8799/','http://example.com:8799/','http://127.0.0.1:8799/path','http://127.0.0.1:8799/?x=1','invalid']){
 assert.equal(await runChildCycle({baseUrl:url,fetcher:async()=>{calls++;}}),1);}
 assert.equal(calls,0);
});
test('disabled isolation rejects all requests',async t=>{
 isolated(t);process.env.RC12_LOCAL_ONLY='false';
 assert.equal(await runChildCycle({baseUrl,fetcher:async()=>assert.fail('unexpected fetch')}),1);
});
test('STOP response does not trigger retry',async t=>{
 isolated(t);let calls=0;
 assert.equal(await runChildCycle({baseUrl,fetcher:async()=>++calls===1?new Response(null,{status:404}):Response.json({state:'STOP',cycles:0,completed:0})}),1);
 assert.equal(calls,2);
});

test('explicit idle returns reserved exit code',async t=>{
 isolated(t);let calls=0;
 assert.equal(await runChildCycle({baseUrl,fetcher:async()=>++calls===1?new Response(null,{status:404}):Response.json({state:'IDLE',cycles:0,completed:0})}),10);
 assert.equal(calls,2);
});
test('malformed or nonzero idle progress fails closed',async t=>{
 isolated(t);
 for(const result of [{state:'IDLE',cycles:0,completed:1},{state:'IDLE',cycles:1,completed:0},{state:'IDLE',cycles:0},{state:'HOLD',cycles:0,completed:0}]){
  let calls=0;
  assert.equal(await runChildCycle({baseUrl,fetcher:async()=>++calls===1?new Response(null,{status:404}):Response.json(result)}),1);
  assert.equal(calls,2);
 }
});
