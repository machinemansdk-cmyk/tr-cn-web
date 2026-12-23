import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {openStore} from "./d1-store.mjs";
import worker from "./worker.mjs";
test("D1 contract on SQLite with concurrent revision guards",async()=>{
 const db=new DatabaseSync(":memory:");
 try{
 db.exec(readFileSync(new URL("./schema.sql",import.meta.url),"utf8"));
 const binding={
  prepare(sql){
   return {
    bind(...args){
     return {
      async first(){return db.prepare(sql).get(...args)||null;},
      async run(){return {meta:{changes:Number(db.prepare(sql).run(...args).changes)}};}
     };
    }
   };
  }
 };
 const a=openStore(binding),b=openStore(binding);
 assert.equal(await a.load("x"),null);
 assert.equal(await a.create("x","test"),true);
 assert.equal(await b.create("x","duplicate"),false);
 const outcomes=await Promise.all([a.compareAndSet("x",0,{state:"inflight"}),b.compareAndSet("x",0,{state:"inflight"})]);
 assert.equal(outcomes.filter(Boolean).length,1);
 assert.equal((await a.load("x")).state,"inflight");
 assert.equal(await b.compareAndSet("x",0,{state:"ready"}),false);
 assert.equal(await a.compareAndSet("x",1,{state:"HOLD"}),true);
 assert.equal((await b.load("x")).state,"HOLD");
 }finally{db.close();}
});
test("bootstrap only exposes read-only health",async()=>{
 const res=await worker.fetch(new Request("https://example.invalid/health"));
 assert.equal(res.status,200);
 assert.equal((await res.json()).researchEnabled,false);
 assert.equal((await worker.fetch(new Request("https://example.invalid/tasks"))).status,404);
 assert.equal((await worker.fetch(new Request("https://example.invalid/health",{method:"POST"}))).status,404);
});

test("persistent STOP and atomic quota reservation",async()=>{
 const {control}=await import("./control.mjs");
 const db=new DatabaseSync(":memory:");
 try{
 db.exec(readFileSync(new URL("./schema.sql",import.meta.url),"utf8"));
 const binding={prepare(sql){return {async first(){return db.prepare(sql).get()||null;},bind(...args){return {async run(){return {meta:{changes:Number(db.prepare(sql).run(...args).changes)}};}};}};}};
 const a=control(binding),b=control(binding);
 db.exec("INSERT INTO quota VALUES ('qwen','test',1)");
 assert.equal(await a.stopped(),true);
 assert.equal(await a.reserve("qwen","test"),false);
 db.exec("UPDATE runtime_control SET stopped=0 WHERE id=1");
 assert.equal(await a.stopped(),false);
 assert.equal((await Promise.all([a.reserve("qwen","test"),b.reserve("qwen","test")])).filter(Boolean).length,1);
 assert.equal(await a.reserve("qwen","test"),false);
 db.exec("UPDATE runtime_control SET stopped=1 WHERE id=1; UPDATE quota SET remaining=1");
 assert.equal(await b.reserve("qwen","test"),false);
 assert.equal(await control({prepare(){throw Error("offline");}}).stopped(),true);
 }finally{db.close();}
});

test("AI transport cannot exceed durable quota",async()=>{
 const {guardedRequest}=await import("./guarded-ai.mjs");
 const db=new DatabaseSync(":memory:");
 try{
 db.exec(readFileSync(new URL("./schema.sql",import.meta.url),"utf8"));
 const binding={prepare(sql){return {async first(){return db.prepare(sql).get()||null;},bind(...args){return {async run(){return {meta:{changes:Number(db.prepare(sql).run(...args).changes)}};}};}};}};
 db.exec("INSERT INTO quota VALUES ('qwen','test',1)");
 let calls=0;
 const request=guardedRequest(binding,"test",async()=>{calls++;return {ok:true,json:async()=>({choices:[{message:{content:"mock"}}]})};});
 const args={provider:"qwen",model:"mock",prompt:"mock",key:"mock",signal:new AbortController().signal,policy:{authorized:true,zeroCostConfirmed:true,hardSpendCapConfirmed:true,remaining:1}};
 assert.equal((await request(args)).state,"HOLD");assert.equal(calls,0);
 db.exec("UPDATE runtime_control SET stopped=0 WHERE id=1");
 assert.equal((await request({...args,policy:{...args.policy,authorized:false}})).state,"HOLD");
 const results=await Promise.all([request(args),request(args)]);
 assert.equal(results.filter(x=>x.state==="received").length,1);assert.equal(calls,1);
 assert.equal((await request(args)).state,"HOLD");assert.equal(calls,1);
 }finally{db.close();}
});

test("scheduled tick advances only enabled ready tasks",async()=>{
 const {tick}=await import("./tick.mjs");
 const db=new DatabaseSync(":memory:");
 try{
 db.exec(readFileSync(new URL("./schema.sql",import.meta.url),"utf8"));
 const binding={prepare(sql){return {async first(){return db.prepare(sql).get()||null;},bind(...args){return {async first(){return db.prepare(sql).get(...args)||null;},async run(){return {meta:{changes:Number(db.prepare(sql).run(...args).changes)}};}};}};}};
 const store=openStore(binding);await store.create("tick","synthetic");
 const providers=[["qwen","china"],["gemini","international"]].map(([id,region])=>({id,region,authorized:true,available:true,cost:0,remaining:1,model:"mock",key:"mock",policy:{authorized:true,zeroCostConfirmed:true,hardSpendCapConfirmed:true,remaining:1}}));
 const env={DB:binding,RESEARCH_ENABLED:"true",PROVIDER_CONFIG:JSON.stringify(providers)};
 const now=new Date("2026-12-22T00:00:00Z");
 let calls=0;const options={now,transport:async()=>{calls++;return {ok:true,json:async()=>({choices:[{message:{content:"synthetic https://example.com/report#section"}}]})};}};
 assert.equal((await tick(env,options)).state,"STOP");
 db.exec("UPDATE runtime_control SET stopped=0; INSERT INTO quota VALUES ('qwen','2026-12-22',1),('gemini','2026-12-22',1),('gleif','2026-12-22',1)");
 assert.equal((await tick(env,options)).state,"ready_for_synthesis");
 assert.equal((await store.load("tick")).state,"ready_for_synthesis");
 assert.equal(calls,2);
 assert.equal((await tick(env,options)).state,"awaiting_source_verification");
 const saved=await store.load("tick");
 assert.equal(saved.dossier.answers.length,2);
 assert.equal(saved.dossier.status,"unverified");
 assert.equal(saved.dossier.outreachAllowed,false);
 assert.deepEqual(saved.dossier.verifiedSources,[]);
 assert.deepEqual(saved.dossier.candidateSources,["https://example.com/report"]);
 assert.equal(saved.state,"awaiting_source_verification");
 assert.equal((await tick(env,options)).state,"lead_review_pending");
 assert.equal((await store.load("tick")).leadExtractionAttempted,true);
 assert.equal((await tick(env,options)).state,"verification_queue_ready");
 assert.equal((await tick(env,options)).state,"preliminary_report_ready");
 assert.deepEqual((await store.load("tick")).report.leads,[]);
 assert.equal((await tick(env,options)).state,"idle");assert.equal(calls,2);
 }finally{db.close();}
});

test("dossier rejects single-provider evidence",async()=>{
 const {prepareDossier}=await import("./dossier.mjs");
 assert.equal(prepareDossier({records:[{provider:"same",region:"china",answer:"a"},{provider:"same",region:"international",answer:"b"}]}),null);
});

test("dossier refuses same provider and never treats candidate links as verified",async()=>{
 const {prepareDossier}=await import("./dossier.mjs");
 const a={provider:"a",region:"china",answer:"synthetic",sources:["https://example.invalid","javascript:bad"]};
 const b={...a,region:"international"};
 assert.equal(prepareDossier({prompt:"test",records:[a,b]}),null);
 const d=prepareDossier({prompt:"test",records:[a,{...b,provider:"b"}]});
 assert.deepEqual(d.candidateSources,["https://example.invalid"]);
 assert.deepEqual(d.verifiedSources,[]);
 assert.equal(d.outreachAllowed,false);
});

test("candidate extraction is bounded and never fetches URLs",async()=>{
 const {default:mod}=await import("../server/candidate-sources.cjs");
 assert.deepEqual(mod.candidateSources("https://example.com/a#x https://example.com/a#y https://127.0.0.1/x https://u:p@example.com/ https://host.local/x http://example.com"),["https://example.com/a"]);
 assert.equal(mod.candidateSources(Array.from({length:40},(_,i)=>"https://example.com/"+i).join(" ")).length,32);
});

test("citation review distinguishes text matches from verified claims",async()=>{
 const {reviewCitations}=await import("./citation-review.mjs");
 const url="https://example.com/report";
 const quote="Synthetic supplier produces aluminium ingots";
 const dossier={candidateSources:[url]};
 const claim={url,quote};
 const snapshot={url,text:"Report: "+quote+"."};
 const result=reviewCitations(dossier,[claim],[snapshot])[0];
 assert.equal(result.status,"text_match");
 assert.equal(result.authenticityVerified,false);
 assert.equal(result.claimVerified,false);
 assert.equal(reviewCitations(dossier,[claim],[])[0].status,"missing_snapshot");
 assert.equal(reviewCitations(dossier,[claim],[{url,text:"different"}])[0].status,"text_mismatch");
 assert.equal(reviewCitations(dossier,[claim],[snapshot,snapshot])[0].status,"ambiguous_snapshot");
 assert.equal(reviewCitations(dossier,[{...claim,url:"https://other.example"}],[snapshot])[0].status,"not_in_dossier");
});

test("structured lead review preserves evidence and prevents duplicate transition",async()=>{
 const {saveLeadReview}=await import("./lead-review.mjs");
 const url="https://example.com/report";
 const quote="Synthetic supplier produces aluminium ingots";
 let task={state:"awaiting_source_verification",revision:1,dossier:{candidateSources:[url]}};
 const store={load:async()=>task,compareAndSet:async(id,rev,patch)=>{if(rev!==task.revision)return false;task={...task,...patch,revision:rev+1};return true;}};
 const leads=[{company:"Synthetic A",role:"supplier",claims:[{url,quote}]},{company:"Synthetic B",role:"buyer",claims:[{url,quote:"Unsupported buyer purchasing statement"}]}];
 assert.equal((await saveLeadReview(store,"test",leads,[{url,text:quote}])).state,"lead_review_pending");
 assert.equal(task.leadReview[0].status,"text_supported_unverified");
 assert.equal(task.leadReview[1].status,"needs_evidence");
 assert.equal(task.leadReview.every(l=>l.outreachAllowed===false),true);
 assert.equal((await saveLeadReview(store,"test",leads,[])).state,"HOLD");
});

test("explicit lead extraction does not invent companies or authorize outreach",async()=>{
 const {processLeadExtraction}=await import("./lead-extraction.mjs");
 const url="https://example.com/report";
 const lead={company:"Synthetic supplier",role:"supplier",claims:[{url,quote:"Synthetic supplier produces aluminium ingots"}]};
 let task={state:"awaiting_source_verification",revision:1,dossier:{candidateSources:[url],answers:[{text:JSON.stringify({leads:[lead]})},{text:"Unstructured company name"}]}};
 const store={load:async()=>task,compareAndSet:async(id,rev,patch)=>{if(rev!==task.revision)return false;task={...task,...patch,revision:rev+1};return true;}};
 assert.equal((await processLeadExtraction(store,"test")).state,"lead_review_pending");
 assert.equal(task.leadReview.length,1);
 assert.equal(task.leadReview[0].status,"needs_evidence");
 assert.equal(task.leadReview[0].outreachAllowed,false);
 assert.equal((await processLeadExtraction(store,"test")).state,"HOLD");
});

test("candidate grouping retains provenance without verifying company identity",async()=>{
 const {mergeCandidates}=await import("./lead-extraction.mjs");
 const rows=[{company:"Example Ltd",role:"supplier",provider:"qwen",region:"china",claims:[{claim:"a"}]},{company:" example  ltd ",role:"supplier",provider:"gemini",region:"international",claims:[{claim:"b"}]},{company:"Example Ltd",role:"buyer",provider:"gemini",region:"international",claims:[]}];
 const groups=mergeCandidates(rows);
 assert.equal(groups.length,2);
 assert.equal(groups[0].observations.length,2);
 assert.equal(groups[0].independentReports,true);
 assert.equal(groups[0].identityVerified,false);
 assert.equal(groups[0].outreachAllowed,false);
 assert.equal(groups[1].independentReports,false);
 assert.equal(mergeCandidates([rows[0],{...rows[1],provider:"qwen"}])[0].independentReports,false);
});

test("verification priority is durable and cannot authorize outreach",async()=>{
 const {persistPriority}=await import("./lead-priority.mjs");
 const obs={claims:[{claim:{url:"https://example.com"},result:{status:"missing_snapshot"}}]};
 let task={revision:1,state:"lead_review_pending",leadReview:[{company:"A",role:"buyer",observations:[]},{company:"B",role:"supplier",observations:[obs],independentReports:true}]};
 const store={load:async()=>task,compareAndSet:async(id,rev,patch)=>{if(rev!==task.revision)return false;task={...task,...patch,revision:rev+1};return true;}};
 assert.equal((await persistPriority(store,"test")).state,"verification_queue_ready");
 assert.deepEqual(task.verificationQueue.map(x=>x.company),["B","A"]);
 assert.equal(task.verificationQueue.every(x=>!x.outreachAllowed&&!x.identityVerified),true);
 assert.equal((await persistPriority(store,"test")).state,"HOLD");
});

test("source retrieval blocks unapproved URLs and bounds response bodies",async()=>{
 const {fetchSnapshot}=await import("./source-fetch.mjs");
 const url="https://example.com/report";let calls=0;
 const transport=async(u,options)=>{calls++;assert.equal(options.redirect,"error");assert.equal(options.credentials,"omit");return new Response("synthetic source",{headers:{"content-type":"text/plain"}});};
 assert.equal((await fetchSnapshot(url,{transport})).state,"HOLD");assert.equal(calls,0);
 const result=await fetchSnapshot(url,{allowedUrls:[url],transport});
 assert.equal(result.state,"received");assert.equal(result.snapshot.authenticityVerified,false);assert.equal(calls,1);
 assert.equal((await fetchSnapshot(url,{allowedUrls:[url],transport:async()=>new Response("x".repeat(262145),{headers:{"content-type":"text/plain"}})})).state,"HOLD");
 assert.equal((await fetchSnapshot(url,{allowedUrls:[url],transport:async()=>new Response("{}",{headers:{"content-type":"application/json"}})})).state,"HOLD");
});

test("source queue persists intent and matches evidence without verifying identity",async()=>{
 const {verifyQueue}=await import("./source-queue.mjs");
 const url="https://example.com/report",quote="Synthetic supplier produces aluminium ingots";
 let task={revision:1,state:"lead_review_pending",priorityPrepared:true,report:{sourceAttempt:"not_run"},verificationQueue:[{sourceCandidates:[url]}],leadReview:[{company:"Synthetic",role:"supplier",observations:[{provider:"qwen",region:"china",claims:[{claim:{url,quote}}]}]}]};
 const store={load:async()=>task,compareAndSet:async(id,rev,patch)=>{if(rev!==task.revision)return false;task={...task,...patch,revision:rev+1};return true;}};
 let calls=0;
 const options={allowedUrls:[url],stopped:async()=>false,transport:async()=>{calls++;assert.equal(task.sourceAttempt,"inflight");return new Response(quote,{headers:{"content-type":"text/plain"}});}};
 assert.equal((await verifyQueue(store,"test",{...options,stopped:async()=>true})).state,"HOLD");assert.equal(calls,0);
 assert.equal((await verifyQueue(store,"test",options)).state,"source_review_ready");
 assert.equal(task.report,null);
 assert.equal(task.sourceReview[0].observations[0].claims[0].result.status,"text_match");
 assert.equal(task.sourceReview[0].outreachAllowed,false);
 assert.equal((await verifyQueue(store,"test",options)).state,"HOLD");assert.equal(calls,1);
});

test("preliminary report records missing verification and is generated once",async()=>{
 const {persistReport}=await import("./report.mjs");
 let task={revision:1,state:"lead_review_pending",priorityPrepared:true,dossier:{question:"synthetic",answers:[{provider:"qwen"},{provider:"gemini"}]},verificationQueue:[{company:"Synthetic",role:"buyer",priority:1,sourceCandidates:["https://example.com"]}]};
 const store={load:async()=>task,compareAndSet:async(id,rev,patch)=>{if(rev!==task.revision)return false;task={...task,...patch,revision:rev+1};return true;}};
 assert.equal((await persistReport(store,"test")).state,"preliminary_report_ready");
 assert.equal(task.report.status,"preliminary_unverified");
 assert.equal(task.report.sourceAttempt,"not_run");
 assert.equal(task.report.verifiedBusinessCount,0);
 assert.equal(task.report.leads[0].matchedQuotes,0);
 assert.equal(task.report.outreachAllowed,false);
 assert.equal((await persistReport(store,"test")).state,"HOLD");
});

test("private task API denies missing secrets and preserves duplicate task",async()=>{
 const {default:worker}=await import("./worker.mjs");
 const db=new DatabaseSync(":memory:");
 try{
 db.exec(readFileSync(new URL("./schema.sql",import.meta.url),"utf8"));
 const DB={prepare(sql){return {async first(){return db.prepare(sql).get()||null;},bind(...args){return {async first(){return db.prepare(sql).get(...args)||null;},async run(){return {meta:{changes:Number(db.prepare(sql).run(...args).changes)}};}};}};}};
 const token="synthetic-test-token-not-a-real-secret";
 const env={DB,TASK_API_TOKEN:token,RESEARCH_ENABLED:"false"};
 const url="https://example.com/api/tasks";
 const post=(id,prompt)=>new Request(url,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({id,prompt})});
 assert.equal((await worker.fetch(post("test","synthetic"),{DB})).status,401);
 assert.equal((await worker.fetch(new Request(url+"/test"),env)).status,401);
 assert.equal((await worker.fetch(post("test","synthetic"),env)).status,201);
 assert.equal((await worker.fetch(post("test","different"),env)).status,409);
 const res=await worker.fetch(new Request(url+"/test",{headers:{Authorization:"Bearer "+token}}),env);
 assert.equal(res.status,200);assert.equal((await res.json()).state,"ready");
 assert.equal((await openStore(DB).load("test")).prompt,"synthetic");
 assert.equal((await worker.fetch(post("bad/id","synthetic"),env)).status,400);
 }finally{db.close();}
});

test("research console serves same-origin assets and keeps private API closed",async()=>{
 const {default:worker}=await import("./worker.mjs");
 const root="https://example.com";
 const page=await worker.fetch(new Request(root+"/research"));
 assert.equal(page.status,200);
 assert.ok(page.headers.get("Content-Security-Policy").includes("connect-src 'self'"));
 assert.ok((await page.text()).includes('type="password"'));
 const script=await worker.fetch(new Request(root+"/research.js"));
 const source=await script.text();
 assert.doesNotThrow(()=>new Function(source));
 assert.equal(/localStorage|sessionStorage|innerHTML/.test(source),false);
 assert.equal((await worker.fetch(new Request(root+"/research.css"))).status,200);
 assert.equal((await worker.fetch(new Request(root+"/api/tasks/test"))).status,401);
});

test("end to end task submission, two providers, source review and report retrieval",async()=>{
 const {tick}=await import("./tick.mjs");
 const db=new DatabaseSync(":memory:");
 try{
 db.exec(readFileSync(new URL("./schema.sql",import.meta.url),"utf8"));
 const DB={prepare(sql){return {async first(){return db.prepare(sql).get()||null;},bind(...args){return {async first(){return db.prepare(sql).get(...args)||null;},async run(){return {meta:{changes:Number(db.prepare(sql).run(...args).changes)}};}};}};}};
 const token="synthetic-test-token-not-a-real-secret";
 const url="https://example.com/report",quote="Synthetic supplier produces aluminium ingots";
 const providers=[["qwen","china"],["gemini","international"]].map(([id,region])=>({id,region,authorized:true,available:true,cost:0,remaining:1,model:"mock",key:"mock",policy:{authorized:true,zeroCostConfirmed:true,hardSpendCapConfirmed:true,remaining:1}}));
 const env={DB,TASK_API_TOKEN:token,RESEARCH_ENABLED:"true",SOURCE_FETCH_ENABLED:"true",REGISTRY_LOOKUP_ENABLED:"true",SOURCE_URL_ALLOWLIST:JSON.stringify([url]),PROVIDER_CONFIG:JSON.stringify(providers)};
 const headers={Authorization:"Bearer "+token,"Content-Type":"application/json"};
 const api="https://example.com/api/tasks";
 assert.equal((await worker.fetch(new Request(api,{method:"POST",headers,body:JSON.stringify({id:"e2e",prompt:"synthetic aluminium research"})}),env)).status,201);
 let ai=0,web=0,registry=0;
 const options={now:new Date("2026-12-22T00:00:00Z"),transport:async(u)=>{if(new URL(u).hostname==="api.gleif.org"){registry++;return new Response(JSON.stringify({data:[{attributes:{lei:"12345678901234567890",entity:{legalName:{name:"Synthetic"},legalAddress:{country:"TR"}}}}]}));}if(u===url){web++;return new Response(quote,{headers:{"content-type":"text/plain"}});}ai++;return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({leads:[{company:"Synthetic",role:"supplier",claims:[{url,quote}]}]})}}]})};}};
 assert.equal((await tick(env,options)).state,"STOP");
 db.exec("UPDATE runtime_control SET stopped=0; INSERT INTO quota VALUES ('qwen','2026-12-22',1),('gemini','2026-12-22',1),('gleif','2026-12-22',1)");
 for(const expected of ["ready_for_synthesis","awaiting_source_verification","lead_review_pending","verification_queue_ready","source_review_ready","registry_review_ready","preliminary_report_ready","idle"])assert.equal((await tick(env,options)).state,expected);
 const res=await worker.fetch(new Request(api+"/e2e",{headers}),env);
 const result=await res.json();
 assert.equal(res.status,200);assert.equal(result.report.leads.length,1);
 assert.equal(result.report.leads[0].matchedQuotes,2);
 assert.equal(result.report.verifiedBusinessCount,0);assert.equal(result.report.outreachAllowed,false);
 assert.equal(ai,2);assert.equal(web,1);assert.equal(registry,1);
 assert.equal(result.report.registryResults[0].records[0].identityVerified,false);
 assert.equal(db.prepare("SELECT remaining FROM quota WHERE provider=\x27gleif\x27").get().remaining,0);
 }finally{db.close();}
});

test("report retains unverified provider findings and claims even without source access",async()=>{
 const {buildReport}=await import("./report.mjs");
 const claim={url:"https://example.com/report",quote:"Synthetic supplier produces aluminium ingots"};
 const task={dossier:{question:"synthetic",answers:[{provider:"qwen",region:"china",text:"Original finding"}]},verificationQueue:[{company:"Synthetic",role:"supplier",priority:2,sourceCandidates:[claim.url]}],leadReview:[{company:"Synthetic",role:"supplier",observations:[{provider:"qwen",region:"china",claims:[{claim,result:{status:"missing_snapshot"}}]}]}]};
 const report=buildReport(task);
 assert.equal(report.providerFindings[0].text,"Original finding");
 assert.equal(report.providerFindings[0].verified,false);
 assert.deepEqual(report.leads[0].claims[0].claim,claim);
 assert.equal(report.leads[0].claims[0].status,"missing_snapshot");
 assert.equal(report.leads[0].matchedQuotes,0);
 assert.equal(report.outreachAllowed,false);
});

test("public registry lookup matches exact names without authorizing outreach",async()=>{
 const {lookupLegalEntity}=await import("./gleif.mjs");
 const result=await lookupLegalEntity("Synthetic Ltd",{transport:async(url,options)=>{
 assert.equal(new URL(url).hostname,"api.gleif.org");assert.equal(options.redirect,"error");
 return new Response(JSON.stringify({data:[{attributes:{lei:"12345678901234567890",entity:{legalName:{name:"Synthetic Ltd"},legalAddress:{country:"TR"}}}},{attributes:{lei:"12345678901234567891",entity:{legalName:{name:"Different Ltd"}}}}]}));
 }});
 assert.equal(result.state,"received");assert.equal(result.records.length,1);assert.equal(result.records[0].identityVerified,false);assert.equal(result.records[0].outreachAllowed,false);
});

test("registry queue cannot dispatch without STOP clearance and quota",async()=>{
 const {verifyRegistry}=await import("./registry-queue.mjs");
 let task={revision:0,state:"lead_review_pending",priorityPrepared:true,verificationQueue:[{company:"Synthetic"}],report:{old:true}};
 const store={load:async()=>task,compareAndSet:async(id,rev,patch)=>{if(rev!==task.revision)return false;task={...task,...patch,revision:rev+1};return true;}};
 let calls=0;
 const transport=async()=>{calls++;return new Response('{"data":[]}');};
 assert.equal((await verifyRegistry(store,"test",{transport})).state,"HOLD");
 assert.equal((await verifyRegistry(store,"test",{transport,stopped:async()=>false})).state,"registry_review_ready");
 assert.equal(calls,0);assert.equal(task.report,null);
 assert.equal((await verifyRegistry(store,"test",{transport,stopped:async()=>false,reserve:async()=>true})).state,"HOLD");
 assert.equal(calls,0);
});

test("overlapping verification and report writes cannot invalidate inflight revision",async()=>{
 const {verifyRegistry}=await import("./registry-queue.mjs");
 const {verifyQueue}=await import("./source-queue.mjs");
 const {persistReport}=await import("./report.mjs");
 let task={revision:1,state:"lead_review_pending",priorityPrepared:true,verificationQueue:[],registryAttempt:"inflight"};
 let writes=0,calls=0;
 const store={load:async()=>task,compareAndSet:async()=>{writes++;return true;}};
 const options={stopped:async()=>false,reserve:async()=>true,transport:async()=>{calls++;throw Error("unexpected network");}};
 assert.equal((await verifyQueue(store,"test",options)).state,"HOLD");
 assert.equal((await persistReport(store,"test")).state,"HOLD");
 task={...task,registryAttempt:null,sourceAttempt:"inflight"};
 assert.equal((await verifyRegistry(store,"test",options)).state,"HOLD");
 assert.equal((await persistReport(store,"test")).state,"HOLD");
 assert.equal(writes,0);assert.equal(calls,0);
});

test("scheduler skips held verification and completes an unrelated report",async()=>{
 const {tick}=await import("./tick.mjs");
 const db=new DatabaseSync(":memory:");
 try{
 db.exec(readFileSync(new URL("./schema.sql",import.meta.url),"utf8"));
 db.exec("UPDATE runtime_control SET stopped=0");
 const DB={prepare(sql){return {async first(){return db.prepare(sql).get()||null;},bind(...args){return {async first(){return db.prepare(sql).get(...args)||null;},async run(){return {meta:{changes:Number(db.prepare(sql).run(...args).changes)}};}};}};}};
 const base={state:"lead_review_pending",priorityPrepared:true,dossier:{question:"synthetic",answers:[]},verificationQueue:[]};
 const insert=db.prepare("INSERT INTO tasks(id,revision,body) VALUES (?,0,?)");
 insert.run("a-held",JSON.stringify({...base,registryAttempt:"inflight"}));
 insert.run("b-ready",JSON.stringify({...base,sourceAttempt:"finished",registryAttempt:"finished"}));
 let calls=0;
 const env={DB,RESEARCH_ENABLED:"true",SOURCE_FETCH_ENABLED:"true",SOURCE_URL_ALLOWLIST:'["https://example.com"]',REGISTRY_LOOKUP_ENABLED:"true"};
 const result=await tick(env,{transport:async()=>{calls++;throw Error("unexpected network");}});
 assert.equal(result.state,"preliminary_report_ready");
 assert.equal((await openStore(DB).load("a-held")).registryAttempt,"inflight");
 assert.equal((await openStore(DB).load("b-ready")).report.status,"preliminary_unverified");
 assert.equal(calls,0);
 }finally{db.close();}
});

test("trade comparison preserves missing data, comparability and estimated status",async()=>{
 const {compareTrade}=await import("./trade-analysis.mjs");
 const a={year:2023,reporter:842,partner:0,hs:"0901",flow:"M",valueUSD:100,netWeightKg:20,reported:true};
 const b={...a,year:2024,valueUSD:150,netWeightKg:25,reported:false};
 const result=compareTrade(a,b);
 assert.equal(result.state,"received");assert.equal(result.growthPercent,50);assert.equal(result.changeUSD,50);assert.equal(result.unitValueUSDPerKg,6);assert.equal(result.reported,false);assert.equal(result.outreachAllowed,false);
 assert.equal(compareTrade(null,b).state,"HOLD");
 assert.equal(compareTrade(a,{...b,hs:"7602"}).state,"HOLD");
 assert.equal(compareTrade(a,{...b,year:2025}).state,"HOLD");
 assert.equal(compareTrade({...a,valueUSD:0},b).growthPercent,null);
 assert.equal(compareTrade(a,{...b,netWeightKg:0}).unitValueUSDPerKg,null);
});

test("authenticated trade task runs independently with durable quota and no replay",async()=>{
 const {tick}=await import("./tick.mjs");
 const db=new DatabaseSync(":memory:");
 try{
 db.exec(readFileSync(new URL("./schema.sql",import.meta.url),"utf8"));
 const DB={prepare(sql){return {async first(){return db.prepare(sql).get()||null;},bind(...args){return {async first(){return db.prepare(sql).get(...args)||null;},async run(){return {meta:{changes:Number(db.prepare(sql).run(...args).changes)}};}};}};}};
 const token="synthetic-test-token-not-a-real-secret";
 const env={DB,TASK_API_TOKEN:token,RESEARCH_ENABLED:"true",TRADE_LOOKUP_ENABLED:"true"};
 const body={id:"market",query:{year:2024,reporter:842,partner:0,hs:"0901",flow:"M"}};
 const post=(data,auth=true)=>worker.fetch(new Request("https://example.invalid/api/tasks/trade",{method:"POST",headers:{"Content-Type":"application/json",...(auth?{Authorization:"Bearer "+token}:{})},body:JSON.stringify(data)}),env);
 assert.equal((await post(body,false)).status,401);
 assert.equal((await post({...body,query:{...body.query,hs:"bad"}})).status,400);
 assert.equal((await post(body)).status,201);
 assert.equal((await post(body)).status,409);
 let calls=0;
 const options={now:new Date("2026-12-22T00:00:00Z"),transport:async(url)=>{
 calls++;const p=new URL(url).searchParams;const year=Number(p.get("period"));
 return new Response(JSON.stringify({data:[{period:String(year),reporterCode:842,partnerCode:0,cmdCode:"0901",flowCode:"M",primaryValue:year===2023?100:150,netWgt:25,isReported:true}]}));
 }};
 assert.equal((await tick(env,options)).state,"STOP");assert.equal(calls,0);
 db.exec("UPDATE runtime_control SET stopped=0; INSERT INTO quota VALUES ('comtrade','2026-12-22',2)");
 assert.equal((await tick(env,options)).state,"trade_waiting");assert.equal(calls,1);
 await tick(env,options);assert.equal(calls,1);
 assert.equal((await openStore(DB).load("market")).tradeObservations.length,1);
 options.now=new Date(options.now.getTime()+60000);
 assert.equal((await tick(env,options)).state,"trade_report_ready");
 const res=await worker.fetch(new Request("https://example.invalid/api/tasks/market",{headers:{Authorization:"Bearer "+token}}),env);
 const result=await res.json();
 assert.equal(res.status,200);assert.equal(result.report.analysis.growthPercent,50);assert.equal(result.report.outreachAllowed,false);
 assert.equal(calls,2);assert.equal(db.prepare("SELECT remaining FROM quota WHERE provider='comtrade'").get().remaining,0);
 await tick(env,options);assert.equal(calls,2);
 }finally{db.close();}
});

test("discovery task persists candidates, respects quota and resumes exact registry checks",async()=>{
 const {tick}=await import("./tick.mjs");
 const db=new DatabaseSync(":memory:");
 try{
 db.exec(readFileSync(new URL("./schema.sql",import.meta.url),"utf8"));
 const DB={prepare(sql){return {async first(){return db.prepare(sql).get()||null;},bind(...args){return {async first(){return db.prepare(sql).get(...args)||null;},async run(){return {meta:{changes:Number(db.prepare(sql).run(...args).changes)}};}};}};}};
 const token="synthetic-test-token-not-a-real-secret";
 const env={DB,TASK_API_TOKEN:token,RESEARCH_ENABLED:"true",COMPANY_DISCOVERY_ENABLED:"true"};
 const api="https://example.invalid/api/tasks";
 const headers={Authorization:"Bearer "+token,"Content-Type":"application/json"};
 const post=(keyword,auth=true)=>worker.fetch(new Request(api+"/discovery",{method:"POST",headers:auth?headers:{"Content-Type":"application/json"},body:JSON.stringify({id:"discover",keyword})}),env);
 assert.equal((await post("Aluminium",false)).status,401);
 assert.equal((await post("a")).status,400);
 assert.equal((await post("Aluminium")).status,201);
 assert.equal((await post("Aluminium")).status,409);
 const lei="12345678901234567890";let calls=0;
 const options={now:new Date("2026-12-22T00:00:00Z"),transport:async(url)=>{
 calls++;const u=new URL(url);assert.equal(u.hostname,"api.gleif.org");
 if(u.pathname.endsWith("fuzzycompletions"))return new Response(JSON.stringify({data:[{attributes:{value:"Synthetic Aluminium"},relationships:{"lei-records":{data:{id:lei}}}}]}));
 assert.equal(u.pathname,"/api/v1/lei-records/"+lei);
 return new Response(JSON.stringify({data:{attributes:{lei,entity:{legalName:{name:"Synthetic Aluminium"},legalAddress:{country:"TR"},status:"ACTIVE"},registration:{status:"ISSUED"}}}}));
 }};
 assert.equal((await tick(env,options)).state,"STOP");assert.equal(calls,0);
 db.exec("UPDATE runtime_control SET stopped=0; INSERT INTO quota VALUES ('gleif','2026-12-22',1)");
 assert.equal((await tick(env,options)).state,"discovery_registry_ready");assert.equal(calls,1);
 await tick(env,options);assert.equal(calls,1);
 assert.equal((await openStore(DB).load("discover")).discovery.candidates[0].lei,lei);
 db.exec("UPDATE quota SET remaining=1 WHERE provider='gleif'");
 assert.equal((await tick(env,options)).state,"discovery_report_ready");
 const result=await (await worker.fetch(new Request(api+"/discover",{headers}),env)).json();
 assert.equal(result.report.registryResults[0].registry.records[0].country,"TR");
 assert.equal(result.report.outreachAllowed,false);assert.equal(calls,2);
 await tick(env,options);assert.equal(calls,2);
 }finally{db.close();}
});

test("served research script sends correct three task payloads and ignores cleared response",async()=>{
 const vm=await import("node:vm");
 const {researchUI}=await import("./research-ui.mjs");
 const source=await researchUI("/research.js").text();
 const elements=Object.fromEntries(["task","token","id","prompt","year","reporter","partner","hs","flow","keyword","country","trade","discovery","query","clear","status","result"].map(id=>[id,{value:"",textContent:"",reportValidity:()=>true,addEventListener(type,fn){this[type]=fn;}}]));
 Object.assign(elements.token,{value:"synthetic-token"});
 for(const [id,value] of Object.entries({id:"sample",prompt:"research",year:"2024",reporter:"792",partner:"0",hs:"7602",flow:"X",keyword:" Aluminium ",country:"tr"}))elements[id].value=value;
 const calls=[];let release;
 const context=vm.createContext({document:{getElementById:id=>elements[id]},AbortSignal,fetch:(url,opts)=>{calls.push({url,body:opts.body?JSON.parse(opts.body):null});return new Promise(resolve=>{release=()=>resolve(new Response(JSON.stringify({created:true})));});}});
 vm.runInContext(source,context);
 const settle=()=>new Promise(resolve=>setImmediate(resolve));
 elements.trade.click();assert.equal(calls[0].url,"/api/tasks/trade");assert.equal(calls[0].body.query.hs,"7602");release();await settle();
 elements.discovery.click();assert.equal(calls[1].url,"/api/tasks/discovery");assert.equal(calls[1].body.keyword,"Aluminium");assert.equal(calls[1].body.country,"TR");release();await settle();
 elements.task.submit({preventDefault(){}});assert.equal(calls[2].url,"/api/tasks");assert.equal(calls[2].body.prompt,"research");
 elements.clear.click();release();await settle();assert.equal(elements.result.textContent,"");assert.equal(elements.status.textContent,"");assert.equal(elements.token.value,"");
});

test("profile enrichment persists independent public evidence, pauses on quota and never replays",async()=>{
 const {tick}=await import("./tick.mjs");
 const db=new DatabaseSync(":memory:");
 try{
 db.exec(readFileSync(new URL("./schema.sql",import.meta.url),"utf8"));
 const DB={prepare(sql){return {async first(){return db.prepare(sql).get()||null;},bind(...args){return {async first(){return db.prepare(sql).get(...args)||null;},async run(){return {meta:{changes:Number(db.prepare(sql).run(...args).changes)}};}};}};}};
 const leis=["12345678901234567890","12345678901234567891"];
 const original={state:"discovery_report_ready",registryResults:leis.map(lei=>({registry:{records:[{lei}]}})),report:{discovery:{state:"received"},outreachAllowed:false}};
 db.prepare("INSERT INTO tasks(id,revision,body) VALUES (?,0,?)").run("profile",JSON.stringify(original));
 const env={DB,RESEARCH_ENABLED:"true",COMPANY_PROFILE_ENABLED:"true"};
 let calls=0;
 const options={now:new Date("2026-12-22T00:00:00Z"),transport:async(url)=>{
 const u=new URL(url);assert.equal(u.hostname,"query.wikidata.org");assert.ok(u.searchParams.get("query").includes(leis[calls]));calls++;
 return new Response(JSON.stringify({results:{bindings:[{company:{value:"http://www.wikidata.org/entity/Q123"},website:{value:"https://example.com/"},industryLabel:{value:"Aluminium"}}]}}));
 }};
 assert.equal((await tick(env,options)).state,"STOP");assert.equal(calls,0);
 db.exec("UPDATE runtime_control SET stopped=0; INSERT INTO quota VALUES ('wikidata','2026-12-22',1)");
 assert.equal((await tick(env,options)).state,"profile_pending");assert.equal(calls,1);
 await tick(env,options);assert.equal(calls,1);
 const partial=await openStore(DB).load("profile");assert.equal(partial.profileResults.length,1);assert.deepEqual(partial.report.discovery,original.report.discovery);
 db.exec("UPDATE quota SET remaining=1 WHERE provider='wikidata'");
 assert.equal((await tick(env,options)).state,"profile_report_ready");
 const done=await openStore(DB).load("profile");assert.equal(done.profileAttempt,"finished");assert.equal(done.report.profileResults.length,2);
 assert.equal(done.report.profileResults[0].result.profiles[0].tradeRoleVerified,false);
 assert.equal(done.report.outreachAllowed,false);
 await tick(env,options);assert.equal(calls,2);
 }finally{db.close();}
});

test("business evidence plan deduplicates regional pages per legal entity and rejects unsafe candidates",async()=>{
 const {businessEvidencePlan}=await import("./business-evidence.mjs");
 const report={profileResults:[{lei:"12345678901234567890",result:{profiles:[{source:"https://www.wikidata.org/wiki/Q123",industries:["Aluminium"],websites:["https://example.com/tr","https://example.com/en","https://example.com/","http://example.com","https://user:pass@example.com","https://127.0.0.1/","https://host.internal/","https://example.com:8443/"]}]}},{lei:"12345678901234567891",result:{profiles:[{source:"https://www.wikidata.org/wiki/Q124",websites:["https://example.com/"]}]}}]};
 const plan=businessEvidencePlan(report);
 assert.equal(plan.length,2);assert.equal(plan[0].website,"https://example.com/");
 assert.equal(plan[0].profileSource,"https://www.wikidata.org/wiki/Q123");
 assert.deepEqual(plan[0].industries,["Aluminium"]);
 assert.ok(plan.every(p=>p.identityVerified===false&&p.tradeRoleVerified===false&&p.outreachAllowed===false));
});

test("business page extraction retains public product and contact page evidence without executing HTML",async()=>{
 const {extractBusinessPage}=await import("./business-page.mjs");
 const result=extractBusinessPage({url:"https://example.com/",text:`<title>Aluminium &amp; Metal</title><script><h1>Fake product</h1></script><h1>Aluminium ingots</h1><h2>铝锭</h2><a href="/urunler">Ürünler</a><a href="/contact?tracking=1">Contact</a><a href="/contact#form">Contact again</a><a href="https://external.example/contact">Contact</a><a href="javascript:alert(1)">Contact</a>`});
 assert.equal(result.state,"received");assert.equal(result.title,"Aluminium & Metal");
 assert.deepEqual(result.headings,["Aluminium ingots","铝锭"]);
 assert.deepEqual(result.links.map(x=>x.url),["https://example.com/urunler","https://example.com/contact"]);
 assert.equal(result.tradeRoleVerified,false);assert.equal(result.outreachAllowed,false);
 assert.equal(extractBusinessPage({url:"http://example.com",text:"x"}).state,"HOLD");
 assert.equal(extractBusinessPage({url:"https://example.com",text:"x".repeat(262145)}).state,"HOLD");
});

test("company page scheduler retains public evidence with trusted URL policy and independent quota",async()=>{
 const {tick}=await import("./tick.mjs");
 const db=new DatabaseSync(":memory:");
 try{
 db.exec(readFileSync(new URL("./schema.sql",import.meta.url),"utf8"));
 const DB={prepare(sql){return {async first(){return db.prepare(sql).get()||null;},bind(...args){return {async first(){return db.prepare(sql).get(...args)||null;},async run(){return {meta:{changes:Number(db.prepare(sql).run(...args).changes)}};}};}};}};
 const site="https://example.com/";
 const original={state:"discovery_report_ready",profileAttempt:"finished",report:{profileResults:[{lei:"12345678901234567890"}],businessEvidencePlan:[{lei:"12345678901234567890",website:site},{lei:"12345678901234567891",website:"https://untrusted.example/"}]}};
 db.prepare("INSERT INTO tasks(id,revision,body) VALUES (?,0,?)").run("business",JSON.stringify(original));
 const env={DB,RESEARCH_ENABLED:"true",BUSINESS_PAGE_ENABLED:"true",SOURCE_URL_ALLOWLIST:JSON.stringify([site])};
 let calls=0;
 const options={now:new Date("2026-12-22T00:00:00Z"),transport:async(url)=>{calls++;assert.equal(url,site);return new Response('<title>Synthetic</title><h1>Aluminium ingots</h1><a href="/contact">Contact</a>',{headers:{"content-type":"text/html"}});}};
 assert.equal((await tick(env,options)).state,"STOP");assert.equal(calls,0);
 db.exec("UPDATE runtime_control SET stopped=0; INSERT INTO quota VALUES ('business_page','2026-12-22',1)");
 assert.equal((await tick(env,options)).state,"business_page_report_ready");
 const task=await openStore(DB).load("business");
 assert.equal(task.businessPageAttempt,"finished");assert.equal(task.report.businessPages.length,1);
 assert.deepEqual(task.report.profileResults,original.report.profileResults);
 assert.equal(task.report.businessPages[0].result.headings[0],"Aluminium ingots");
 assert.equal(task.report.businessPages[0].result.links[0].url,site+"contact");
 assert.equal(task.report.outreachAllowed,false);assert.equal(calls,1);
 await tick(env,options);assert.equal(calls,1);
 }finally{db.close();}
});

test("research console displays evidence counts without losing raw report or marking outreach authorized",async()=>{
 const vm=await import("node:vm");
 const {researchUI}=await import("./research-ui.mjs");
 const elements=Object.fromEntries(["task","token","id","prompt","year","reporter","partner","hs","flow","keyword","country","trade","discovery","query","clear","status","result"].map(id=>[id,{value:"",textContent:"",reportValidity:()=>true,addEventListener(){}}]));
 elements.id.value="test";elements.token.value="synthetic";
 const report={registryResults:[{}],profileResults:[{},{}],businessPages:[{}],outreachAllowed:false};
 const context=vm.createContext({document:{getElementById:id=>elements[id]},AbortSignal,fetch:async()=>new Response(JSON.stringify({report}))});
 vm.runInContext(await researchUI("/research.js").text(),context);
 await vm.runInContext("request(false)",context);
 assert.ok(elements.status.textContent.includes("法人登记查询：1项"));
 assert.ok(elements.status.textContent.includes("经营资料查询：2项"));
 assert.ok(elements.status.textContent.includes("网页证据查询：1项"));
 assert.ok(elements.status.textContent.includes("未发送商务联系"));
 assert.deepEqual(JSON.parse(elements.result.textContent).report,report);
});

test("mirror trade comparison preserves conflicting observed records and rejects unmatched flows",async()=>{
 const {compareMirror}=await import("./trade-mirror.mjs");
 const a={year:2024,reporter:792,partner:156,hs:"7602",flow:"X",valueUSD:49988,netWeightKg:42150,reported:false};
 const b={year:2024,reporter:156,partner:792,hs:"7602",flow:"M",valueUSD:631872,netWeightKg:313210,reported:false};
 const result=compareMirror(a,b);
 assert.equal(result.state,"received");assert.equal(result.discrepancy,true);assert.equal(result.requiresReconciliation,true);
 assert.equal(result.valueRatio,631872/49988);assert.equal(result.weightRatio,313210/42150);
 assert.deepEqual(result.exportRecord,a);assert.deepEqual(result.importRecord,b);assert.equal(result.outreachAllowed,false);
 assert.equal(compareMirror(a,{...b,year:2023}).state,"incomparable");
 assert.equal(compareMirror({...a,valueUSD:0},b).valueRatio,null);
});

test("mirror scheduler preserves annual research and consumes one quota only",async()=>{
 const {tick}=await import("./tick.mjs");
 const db=new DatabaseSync(":memory:");
 try{
 db.exec(readFileSync(new URL("./schema.sql",import.meta.url),"utf8"));
 const DB={prepare(sql){return {async first(){return db.prepare(sql).get()||null;},bind(...args){return {async first(){return db.prepare(sql).get(...args)||null;},async run(){return {meta:{changes:Number(db.prepare(sql).run(...args).changes)}};}};}};}};
 const q={year:2024,reporter:792,partner:156,hs:"7602",flow:"X"};
 const annual={observations:[{year:2024,records:[{...q,valueUSD:49988,netWeightKg:42150,reported:false}]}],analysis:{state:"received"},outreachAllowed:false};
 db.prepare("INSERT INTO tasks(id,revision,body) VALUES (?,0,?)").run("mirror",JSON.stringify({state:"trade_report_ready",tradeQuery:q,report:annual}));
 const env={DB,RESEARCH_ENABLED:"true",TRADE_MIRROR_ENABLED:"true"};
 let calls=0;
 const options={now:new Date("2026-12-22T00:00:00Z"),transport:async(url)=>{
 calls++;const p=new URL(url).searchParams;assert.equal(p.get("reporterCode"),"156");assert.equal(p.get("partnerCode"),"792");assert.equal(p.get("flowCode"),"M");
 return new Response(JSON.stringify({data:[{period:2024,reporterCode:156,partnerCode:792,cmdCode:"7602",flowCode:"M",primaryValue:631872,netWgt:313210,isReported:false}]}));
 }};
 assert.equal((await tick(env,options)).state,"STOP");assert.equal(calls,0);
 db.exec("UPDATE runtime_control SET stopped=0");
 await tick(env,options);assert.equal(calls,0);
 db.exec("INSERT INTO quota VALUES ('comtrade','2026-12-22',1)");
 assert.equal((await tick(env,options)).state,"mirror_report_ready");
 const t=await openStore(DB).load("mirror");
 assert.equal(t.mirrorAttempt,"finished");assert.deepEqual(t.report.observations,annual.observations);assert.deepEqual(t.report.analysis,annual.analysis);
 assert.equal(t.report.mirror.discrepancy,true);assert.equal(t.report.mirror.valueRatio,631872/49988);
 assert.equal(t.report.outreachAllowed,false);
 assert.equal(db.prepare("SELECT remaining FROM quota WHERE provider='comtrade'").get().remaining,0);
 await tick(env,options);assert.equal(calls,1);
 }finally{db.close();}
});

test("research console displays mirror discrepancy without hiding original data",async()=>{
 const vm=await import("node:vm");
 const {researchUI}=await import("./research-ui.mjs");
 const elements=Object.fromEntries(["task","token","id","prompt","year","reporter","partner","hs","flow","keyword","country","trade","discovery","query","clear","status","result"].map(id=>[id,{value:"",textContent:"",reportValidity:()=>true,addEventListener(){}}]));
 elements.id.value="test";elements.token.value="synthetic";
 const report={mirror:{state:"received",requiresReconciliation:true,valueRatio:631872/49988},outreachAllowed:false};
 const context=vm.createContext({document:{getElementById:id=>elements[id]},AbortSignal,fetch:async()=>new Response(JSON.stringify({report}))});
 vm.runInContext(await researchUI("/research.js").text(),context);
 await vm.runInContext("request(false)",context);
 assert.ok(elements.status.textContent.includes("双边贸易统计需核对"));
 assert.ok(elements.status.textContent.includes("进口/出口金额比：12.64"));
 assert.deepEqual(JSON.parse(elements.result.textContent).report,report);
});

test("multilingual aluminium product screening retains evidence and never verifies supplier role",async()=>{
 const {screenProducts}=await import("./product-match.mjs");
 const report={businessPages:[{lei:"test",result:{state:"received",source:"https://example.com/",title:"ALÜMİNYUM TALAŞI",headings:["Aluminium scrap","产品：铝灰","Aluminium sheets"],links:[{label:"Aluminum turnings"}]}},{lei:"other",result:{state:"received",source:"https://example.org/",title:"Aluminium windows",headings:[],links:[]}}]};
 const result=screenProducts(report);
 assert.equal(result.status,"candidate_product_matches");
 assert.deepEqual(result.evidence.map(x=>x.product).sort(),["aluminium_chips","aluminium_dross","aluminium_scrap"]);
 assert.ok(result.evidence.every(x=>x.lei==="test"&&x.source==="https://example.com/"&&!x.supplierVerified&&!x.outreachAllowed));
 assert.ok(result.evidence.find(x=>x.product==="aluminium_chips").quotes.includes("ALÜMİNYUM TALAŞI"));
 assert.equal(screenProducts({businessPages:[report.businessPages[1]]}).status,"no_product_evidence");
 assert.equal(screenProducts({}).outreachAllowed,false);
});

test("product evidence in paragraphs is extracted without scripts and matched offline",async()=>{
 const {extractBusinessPage}=await import("./business-page.mjs");
 const {screenProducts}=await import("./product-match.mjs");
 const page=extractBusinessPage({url:"https://example.com/",text:"<title>Metal recycling</title><p>We process aluminium scrap.</p><p>Alüminyum talaşı</p><script>document.write('<p>Aluminium dross</p>')</script><p>Unrelated content</p>"});
 assert.deepEqual(page.productParagraphs,["We process aluminium scrap.","Alüminyum talaşı"]);
 const report=screenProducts({businessPages:[{lei:"test",result:page}]});
 assert.deepEqual(report.evidence.map(x=>x.product).sort(),["aluminium_chips","aluminium_scrap"]);
 assert.equal(report.supplierVerified,false);
});

test("product page plan uses observed same-origin services links without granting network access",async()=>{
 const {productPagePlan}=await import("./product-page-plan.mjs");
 const links=[{url:"https://www.simsmm.com/our-services/",label:"Services"},{url:"https://www.simsmm.com/contact-us/",label:"Contact"},{url:"https://www.simsmm.com/about-us/",label:"About Us"},{url:"https://other.example/products",label:"Products"},{url:"https://www.simsmm.com/account/products",label:"Products"},{url:"https://www.simsmm.com/our-services/",label:"Services"}];
 const result=productPagePlan({businessPages:[{lei:null,result:{state:"received",source:"https://www.simsmm.com/",links}}]});
 assert.equal(result.length,1);assert.equal(result[0].url,links[0].url);assert.equal(result[0].requiresTrustedAllowlist,true);
});

test("country discovery rejects off-country results and retains observed Turkish entity",async()=>{
 const {discoverCountryCompanies}=await import("./country-discovery.mjs");
 let calls=0;
 const result=await discoverCountryCompanies("Alüminyum","TR",{transport:async(url)=>{
 calls++;const p=new URL(url).searchParams;assert.equal(p.get("filter[entity.legalAddress.country]"),"TR");
 return new Response(JSON.stringify({data:[{id:"9845008539C41E577C26",attributes:{entity:{legalName:{name:"ZAHİT ALUMINYUM"},legalAddress:{country:"TR"}}}},{id:"549300TX4QTJF2HXRT35",attributes:{entity:{legalName:{name:"Aluminium Duffel"},legalAddress:{country:"BE"}}}}]}));
 }});
 assert.equal(calls,1);assert.equal(result.candidates.length,1);assert.equal(result.candidates[0].country,"TR");assert.equal(result.candidates[0].tradeRoleVerified,false);
 assert.equal((await discoverCountryCompanies("Alüminyum","Turkey")).state,"HOLD");
});
