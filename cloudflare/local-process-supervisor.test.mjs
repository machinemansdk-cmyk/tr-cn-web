import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {superviseLocalProcess} from './local-process-supervisor.mjs';

async function fixture(t,source){
 const dir=await mkdtemp(join(tmpdir(),'rc12-child-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const script=join(dir,'child.mjs'), marker=join(dir,'attempts');
 await writeFile(script,"import {appendFileSync,readFileSync} from 'node:fs';\nconst p=process.argv[2];appendFileSync(p,'1');const n=readFileSync(p,'utf8').length;\n"+source);
 return {script,args:[marker],marker,checkControl:async()=> 'RUN',sleep:async()=>{}};
}
test('real child startup failure then successful new process',async t=>{
 const o=await fixture(t,'process.exit(n===1?75:0)');
 const r=await superviseLocalProcess(o);
 assert.equal(r.state,'COMPLETE');assert.equal(r.restarts,1);
 assert.equal(await readFile(o.marker,'utf8'),'11');
});
test('unknown child exit is not retried',async t=>{
 const o=await fixture(t,'process.exit(1)');
 assert.equal((await superviseLocalProcess(o)).state,'HOLD');
 assert.equal(await readFile(o.marker,'utf8'),'1');
});
test('bounded real child retry exhaustion',async t=>{
 const o=await fixture(t,'process.exit(75)');
 const r=await superviseLocalProcess({...o,maxRestarts:2});
 assert.equal(r.state,'HOLD');assert.equal(await readFile(o.marker,'utf8'),'111');
});
test('STOP during backoff prevents new child',async t=>{
 const o=await fixture(t,'process.exit(75)');let stopped=false;
 const r=await superviseLocalProcess({...o,checkControl:async()=>stopped?'STOP':'RUN',sleep:async()=>{stopped=true}});
 assert.equal(r.state,'STOP');assert.equal(await readFile(o.marker,'utf8'),'1');
});
test('child environment disables research',async t=>{
 const o=await fixture(t,"process.exit(process.env.RC12_LOCAL_ONLY==='true'&&process.env.RESEARCH_ENABLED==='false'?0:1)");
 assert.equal((await superviseLocalProcess(o)).state,'COMPLETE');
});

test('real child idle exit preserves IDLE without restart',async t=>{
 const o=await fixture(t,'process.exit(10)');
 const r=await superviseLocalProcess({...o,sleep:async()=>assert.fail('idle must not retry')});
 assert.equal(r.state,'IDLE');
 assert.equal(r.result?.completed,0);
 assert.equal(r.restarts,0);
 assert.equal(await readFile(o.marker,'utf8'),'1');
});
