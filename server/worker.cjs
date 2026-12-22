"use strict";
// Private server process entry. Configuration is supplied outside the public repository.
const {openStore}=require("./task-store.cjs");
const {advance}=require("./research-runner.cjs");
const {run}=require("./research-loop.cjs");
const {requestAI}=require("./ai-adapter.cjs");
require("../scheduler.js");require("../evidence.js");
async function execute({store,id,providers,signal,fetcher=globalThis.fetch}){
 const configured=providers.map(p=>({...p,fetcher}));
 return run({id,store,signal,advance:()=>advance({id,store,providers:configured,signal,scheduler:globalThis.TRCNScheduler,evidence:globalThis.TRCNEvidence,requestAI})});
}
async function main(){
 const {TRCN_DB,TRCN_TASK_ID,TRCN_PROVIDER_CONFIG}=process.env;
 if(!TRCN_DB||!TRCN_TASK_ID||!TRCN_PROVIDER_CONFIG)throw Error("Private runtime configuration required");
 const fs=require("node:fs");
 const providers=JSON.parse(fs.readFileSync(TRCN_PROVIDER_CONFIG,"utf8"));
 if(!Array.isArray(providers))throw Error("Invalid provider configuration");
 const controller=new AbortController();
 process.once("SIGINT",()=>controller.abort());
 process.once("SIGTERM",()=>controller.abort());
 const store=openStore(TRCN_DB);
 try{
 const result=await execute({store,id:TRCN_TASK_ID,providers,signal:controller.signal});
 // Never print research contents or credentials in hosting logs.
 console.log(JSON.stringify({state:result.state}));
 return result.state==="ready_for_synthesis"?0:2;
 }finally{store.close();}
}
if(require.main===module)main().then(code=>{process.exitCode=code;}).catch(()=>{console.error("Runtime configuration or storage failure");process.exitCode=1;});
module.exports={execute};
