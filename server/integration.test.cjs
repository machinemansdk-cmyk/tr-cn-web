"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {openStore}=require("./task-store.cjs");
const {advance}=require("./research-runner.cjs");
const {run}=require("./research-loop.cjs");
const {requestAI}=require("./ai-adapter.cjs");
require("../scheduler.js");require("../evidence.js");
test("SQLite restart, independent research and STOP",async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"trcn-"));
 let store;
 try{
 const file=path.join(dir,"tasks.db");
 store=openStore(file);assert.equal(store.create("test","synthetic"),true);assert.equal(store.create("test","duplicate"),false);
 let calls=0;
 const providers=[["qwen","china"],["gemini","international"]].map(([id,region])=>({id,region,authorized:true,available:true,cost:0,remaining:1,model:"mock",key:"mock",policy:{authorized:true,zeroCostConfirmed:true,hardSpendCapConfirmed:true,remaining:1},fetcher:async()=>{calls++;return {ok:true,json:async()=>({choices:[{message:{content:"synthetic "+id}}]})}}}));
 const signal=new AbortController().signal;
 const step=()=>advance({id:"test",store,providers,scheduler:globalThis.TRCNScheduler,evidence:globalThis.TRCNEvidence,requestAI,signal});
 assert.equal((await step()).state,"ready");store.close();store=openStore(file);
 assert.equal(store.load("test").records[0].provider,"qwen");
 const result=await run({advance:step,store,id:"test",signal});
 assert.equal(result.state,"ready_for_synthesis");assert.equal(result.review.verified,false);assert.equal(calls,2);
 assert.equal(store.load("test").records.length,2);
 assert.equal(store.compareAndSet("test",0,{state:"ready"}),false);
 const stop=new AbortController();stop.abort();
 assert.equal((await run({advance:step,store,id:"test",signal:stop.signal})).state,"STOP");
 const current=store.load("test");assert.equal(store.compareAndSet("test",current.revision,{state:"inflight"}),true);
 store.close();store=openStore(file);assert.equal((await step()).state,"HOLD");assert.equal(calls,2);
 }finally{if(store)store.close();fs.rmSync(dir,{recursive:true,force:true});}
});

test("private worker entry executes both stages",async()=>{
 const {execute}=require("./worker.cjs");
 const store=openStore(":memory:");
 try{
 store.create("worker","synthetic");
 const providers=[["qwen","china"],["gemini","international"]].map(([id,region])=>({id,region,authorized:true,available:true,cost:0,remaining:1,model:"mock",key:"mock",policy:{authorized:true,zeroCostConfirmed:true,hardSpendCapConfirmed:true,remaining:1}}));
 let calls=0;
 const result=await execute({store,id:"worker",providers,signal:new AbortController().signal,fetcher:async()=>{calls++;return {ok:true,json:async()=>({choices:[{message:{content:"synthetic"}}]})}}});
 assert.equal(result.state,"ready_for_synthesis");assert.equal(calls,2);assert.equal(store.load("worker").records.length,2);
 }finally{store.close();}
});

test("research prompt preserves task and requests evidence without outreach",()=>{
 const {researchPrompt}=require("./research-runner.cjs");
 const task='Find aluminium buyers "with quotes"';
 const p=JSON.parse(researchPrompt(task));
 assert.equal(p.task,task);
 assert.equal(p.outputContract.leads[0].claims[0].url,"Actual HTTPS source URL");
 assert.ok(p.rules.includes("Return leads: [] if evidence is unavailable."));
 assert.ok(p.rules.includes("Do not contact anyone or take external actions."));
});


test("receipt reconciliation after committed result response loss never replays AI",async()=>{
 const base=openStore(":memory:");
 try{
  base.create("receipt","synthetic");
  let calls=0,writes=0,reads=0,saved;
  const store={...base,receiptResultEnabled:true,
   async compareAndSetWithReceipt(id,revision,patch,executionId){
    writes++;assert.equal(base.compareAndSet(id,revision,patch),true);
    saved={state:"RECEIPT_MATCH",executionId,taskId:id,revisionBefore:revision,revisionAfter:revision+1,currentRevision:revision+1};
    throw Error("simulated lost commit response");
   },
   async readExecutionReceipt(id,revision,executionId){
    reads++;assert.equal(id,saved.taskId);assert.equal(revision,saved.revisionBefore);assert.equal(executionId,saved.executionId);return saved;
   }};
  const providers=[{id:"qwen",region:"china",authorized:true,available:true,cost:0,remaining:1,model:"mock",key:"mock",policy:{remaining:1}}];
  const result=await advance({id:"receipt",store,providers,scheduler:globalThis.TRCNScheduler,evidence:globalThis.TRCNEvidence,requestAI:async()=>{calls++;return {state:"received",answer:"synthetic"};},signal:new AbortController().signal});
  assert.equal(result.state,"HOLD");assert.equal(result.receipt.state,"RECEIPT_MATCH");
  assert.equal(calls,1);assert.equal(writes,1);assert.equal(reads,1);
  assert.equal(base.load("receipt").revision,2);assert.equal(base.load("receipt").records.length,1);
 }finally{base.close();}
});


test("restart preserves uncertain execution identity and never replays AI",async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"trcn-receipt-restart-"));
 let base;
 try{
  const file=path.join(dir,"tasks.db");
  base=openStore(file);base.create("restart","synthetic");
  const providers=[{id:"qwen",region:"china",authorized:true,available:true,cost:0,remaining:1,model:"mock",key:"mock",policy:{remaining:1}}];
  let calls=0,reads=0,identity;
  const makeStore=()=>({...base,receiptResultEnabled:true,compareAndSetWithReceipt:async()=>{assert.fail("unexpected write");},readExecutionReceipt:async(id,revision,executionId)=>{reads++;assert.equal(id,"restart");assert.equal(revision,1);assert.equal(executionId,identity);return {state:"HOLD"};}});
  const step=()=>advance({id:"restart",store:makeStore(),providers,scheduler:globalThis.TRCNScheduler,evidence:globalThis.TRCNEvidence,requestAI:async()=>{calls++;throw Error("synthetic uncertain request");},signal:new AbortController().signal});
  assert.equal((await step()).state,"HOLD");
  const before=base.load("restart");identity=before.resultExecutionId;
  assert.equal(typeof identity,"string");assert.ok(identity.length>0);assert.equal(before.resultRevisionBefore,1);assert.equal(before.state,"inflight");
  base.close();base=openStore(file);
  assert.equal((await step()).state,"HOLD");assert.equal(calls,1);assert.equal(reads,1);assert.deepEqual(base.load("restart"),before);
 }finally{if(base)base.close();fs.rmSync(dir,{recursive:true,force:true});}
});


test("receipt reconciliation rejects mismatched reloaded revision",async()=>{
 const base=openStore(":memory:");
 try{
  base.create("receipt","synthetic");
  let calls=0,writes=0,reads=0,saved;
  const store={...base,receiptResultEnabled:true,
   load(id){const task=base.load(id);return saved?{...task,revision:task.revision+1}:task;},
   async compareAndSetWithReceipt(id,revision,patch,executionId){
    writes++;assert.equal(base.compareAndSet(id,revision,patch),true);
    saved={state:"RECEIPT_MATCH",executionId,taskId:id,revisionBefore:revision,revisionAfter:revision+1,currentRevision:revision+1};
    throw Error("simulated lost commit response");
   },
   async readExecutionReceipt(id,revision,executionId){
    reads++;assert.equal(id,saved.taskId);assert.equal(revision,saved.revisionBefore);assert.equal(executionId,saved.executionId);return saved;
   }};
  const providers=[{id:"qwen",region:"china",authorized:true,available:true,cost:0,remaining:1,model:"mock",key:"mock",policy:{remaining:1}}];
  const result=await advance({id:"receipt",store,providers,scheduler:globalThis.TRCNScheduler,evidence:globalThis.TRCNEvidence,requestAI:async()=>{calls++;return {state:"received",answer:"synthetic"};},signal:new AbortController().signal});
  assert.equal(result.state,"HOLD");assert.equal(result.reason,"result reload mismatch");
  assert.equal(calls,1);assert.equal(writes,1);assert.equal(reads,1);
  assert.equal(base.load("receipt").revision,2);assert.equal(base.load("receipt").records.length,1);
 }finally{base.close();}
});


test("receipt reconciliation rejects mismatched reloaded execution identity",async()=>{
 const base=openStore(":memory:");
 try{
  base.create("receipt","synthetic");
  let calls=0,writes=0,reads=0,saved;
  const store={...base,receiptResultEnabled:true,
   load(id){const task=base.load(id);return saved?{...task,resultExecutionId:"different-execution"}:task;},
   async compareAndSetWithReceipt(id,revision,patch,executionId){
    writes++;assert.equal(base.compareAndSet(id,revision,patch),true);
    saved={state:"RECEIPT_MATCH",executionId,taskId:id,revisionBefore:revision,revisionAfter:revision+1,currentRevision:revision+1};
    throw Error("simulated lost commit response");
   },
   async readExecutionReceipt(id,revision,executionId){
    reads++;assert.equal(id,saved.taskId);assert.equal(revision,saved.revisionBefore);assert.equal(executionId,saved.executionId);return saved;
   }};
  const providers=[{id:"qwen",region:"china",authorized:true,available:true,cost:0,remaining:1,model:"mock",key:"mock",policy:{remaining:1}}];
  const result=await advance({id:"receipt",store,providers,scheduler:globalThis.TRCNScheduler,evidence:globalThis.TRCNEvidence,requestAI:async()=>{calls++;return {state:"received",answer:"synthetic"};},signal:new AbortController().signal});
  assert.equal(result.state,"HOLD");assert.equal(result.reason,"result reload mismatch");
  assert.equal(calls,1);assert.equal(writes,1);assert.equal(reads,1);
  assert.equal(base.load("receipt").revision,2);assert.equal(base.load("receipt").records.length,1);
 }finally{base.close();}
});


test("receipt reconciliation rejects mismatched reloaded records",async()=>{
 const base=openStore(":memory:");
 try{
  base.create("receipt","synthetic");
  let calls=0,writes=0,reads=0,saved;
  const store={...base,receiptResultEnabled:true,
   load(id){const task=base.load(id);return saved?{...task,records:[]}:task;},
   async compareAndSetWithReceipt(id,revision,patch,executionId){
    writes++;assert.equal(base.compareAndSet(id,revision,patch),true);
    saved={state:"RECEIPT_MATCH",executionId,taskId:id,revisionBefore:revision,revisionAfter:revision+1,currentRevision:revision+1};
    throw Error("simulated lost commit response");
   },
   async readExecutionReceipt(id,revision,executionId){
    reads++;assert.equal(id,saved.taskId);assert.equal(revision,saved.revisionBefore);assert.equal(executionId,saved.executionId);return saved;
   }};
  const providers=[{id:"qwen",region:"china",authorized:true,available:true,cost:0,remaining:1,model:"mock",key:"mock",policy:{remaining:1}}];
  const result=await advance({id:"receipt",store,providers,scheduler:globalThis.TRCNScheduler,evidence:globalThis.TRCNEvidence,requestAI:async()=>{calls++;return {state:"received",answer:"synthetic"};},signal:new AbortController().signal});
  assert.equal(result.state,"HOLD");assert.equal(result.reason,"result reload mismatch");
  assert.equal(calls,1);assert.equal(writes,1);assert.equal(reads,1);
  assert.equal(base.load("receipt").revision,2);assert.equal(base.load("receipt").records.length,1);
 }finally{base.close();}
});


test("receipt reconciliation holds when durable result reload fails",async()=>{
 const base=openStore(":memory:");
 try{
  base.create("receipt","synthetic");
  let calls=0,writes=0,reads=0,saved;
  const store={...base,receiptResultEnabled:true,
   load(id){if(saved)throw Error("synthetic reload failure");return base.load(id);},
   async compareAndSetWithReceipt(id,revision,patch,executionId){
    writes++;assert.equal(base.compareAndSet(id,revision,patch),true);
    saved={state:"RECEIPT_MATCH",executionId,taskId:id,revisionBefore:revision,revisionAfter:revision+1,currentRevision:revision+1};
    throw Error("simulated lost commit response");
   },
   async readExecutionReceipt(id,revision,executionId){
    reads++;assert.equal(id,saved.taskId);assert.equal(revision,saved.revisionBefore);assert.equal(executionId,saved.executionId);return saved;
   }};
  const providers=[{id:"qwen",region:"china",authorized:true,available:true,cost:0,remaining:1,model:"mock",key:"mock",policy:{remaining:1}}];
  const result=await advance({id:"receipt",store,providers,scheduler:globalThis.TRCNScheduler,evidence:globalThis.TRCNEvidence,requestAI:async()=>{calls++;return {state:"received",answer:"synthetic"};},signal:new AbortController().signal});
  assert.equal(result.state,"HOLD");assert.equal(result.reason,"result reload failed");
  assert.equal(calls,1);assert.equal(writes,1);assert.equal(reads,1);
  assert.equal(base.load("receipt").revision,2);assert.equal(base.load("receipt").records.length,1);
 }finally{base.close();}
});


test("opt-in receipt reconciliation reports confirmed result without replay",async()=>{
 const base=openStore(":memory:");
 try{
  base.create("receipt","synthetic");
  let calls=0,writes=0,reads=0,saved;
  const store={...base,receiptResultEnabled:true,receiptContinuationEnabled:true,
   async compareAndSetWithReceipt(id,revision,patch,executionId){
    writes++;assert.equal(base.compareAndSet(id,revision,patch),true);
    saved={state:"RECEIPT_MATCH",executionId,taskId:id,revisionBefore:revision,revisionAfter:revision+1,currentRevision:revision+1};
    throw Error("simulated lost commit response");
   },
   async readExecutionReceipt(id,revision,executionId){
    reads++;assert.equal(id,saved.taskId);assert.equal(revision,saved.revisionBefore);assert.equal(executionId,saved.executionId);return saved;
   }};
  const providers=[{id:"qwen",region:"china",authorized:true,available:true,cost:0,remaining:1,model:"mock",key:"mock",policy:{remaining:1}}];
  const result=await advance({id:"receipt",store,providers,scheduler:globalThis.TRCNScheduler,evidence:globalThis.TRCNEvidence,requestAI:async()=>{calls++;return {state:"received",answer:"synthetic"};},signal:new AbortController().signal});
  assert.equal(result.state,"RECONCILED");assert.equal(result.receipt.state,"RECEIPT_MATCH");
  assert.equal(calls,1);assert.equal(writes,1);assert.equal(reads,1);
  assert.equal(base.load("receipt").revision,2);assert.equal(base.load("receipt").records.length,1);
 }finally{base.close();}
});

test("reconciled result resumes after control check", async () => {
 const loop = require("./research-loop.cjs");
 let task = {revision:1,records:[]};
 let calls=0, checks=0;
 const result=await loop.run({
 id:"rc12-resume",signal:new AbortController().signal,
 store:{load:async()=>task},
 recheckControl:async()=>{checks++;return true;},
 advance:async()=>{calls++;if(calls===1){task={revision:2,records:["saved"]};return {state:"RECONCILED"};}assert.deepEqual(task.records,["saved"]);assert.equal(checks,1);return {state:"ready_for_synthesis"};}
 });
 assert.equal(result.state,"ready_for_synthesis");
 assert.equal(checks,1);
 assert.equal(calls,2);
 assert.deepEqual(task.records,["saved"]);
});

test("reconciled continuation stops when durable control denies resume", async () => {
 const loop=require("./research-loop.cjs");
 let task={revision:1,records:[]}, calls=0, checks=0;
 const result=await loop.run({
 id:"rc12-stop",signal:new AbortController().signal,
 store:{load:async()=>task},
 recheckControl:async()=>{checks++;return false;},
 advance:async()=>{calls++;assert.equal(calls,1);task={revision:2,records:["saved"]};return {state:"RECONCILED"};}
 });
 assert.equal(result.state,"STOP");
 assert.equal(checks,1);
 assert.equal(calls,1);
 assert.deepEqual(task.records,["saved"]);
});

test("reconciled continuation holds when durable control read fails", async () => {
 const loop=require("./research-loop.cjs");
 let task={revision:1,records:[]}, calls=0, checks=0;
 const result=await loop.run({
 id:"rc12-control-read-failure",signal:new AbortController().signal,
 store:{load:async()=>task},
 recheckControl:async()=>{checks++;throw Error('Synthetic control read failure');},
 advance:async()=>{calls++;assert.equal(calls,1);task={revision:2,records:["saved"]};return {state:"RECONCILED"};}
 });
 assert.equal(result.state,"HOLD");
 assert.equal(checks,1);
 assert.equal(calls,1);
 assert.deepEqual(task.records,["saved"]);
});
