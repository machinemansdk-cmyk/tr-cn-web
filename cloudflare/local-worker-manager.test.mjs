import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {withLocalWorker} from './local-worker-manager.mjs';

test('foreign RUN endpoint on occupied port cannot execute managed task', async()=>{
 const persist=await mkdtemp(join(tmpdir(),'rc12-foreign-'));
 const previous=process.env.RC12_LOCAL_ONLY;
 const server=createServer((req,res)=>{
  res.writeHead(200,{'Content-Type':'application/json'});
  res.end(JSON.stringify({state:'RUN',instanceId:'foreign-instance'}));
 });
 try{
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  process.env.RC12_LOCAL_ONLY='true';
  let calls=0;
  const result=await withLocalWorker({persist,port:server.address().port,run:async()=>{calls++;return {state:'COMPLETE'};}});
  assert.equal(result.state,'HOLD');
  assert.equal(calls,0);
  assert.equal(server.listening,true);
 }finally{
  if(previous===undefined)delete process.env.RC12_LOCAL_ONLY;else process.env.RC12_LOCAL_ONLY=previous;
  if(server.listening)await new Promise(resolve=>server.close(resolve));
  await rm(persist,{recursive:true,force:true});
 }
});
