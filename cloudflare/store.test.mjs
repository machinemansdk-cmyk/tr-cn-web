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
