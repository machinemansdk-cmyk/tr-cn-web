// D1 adapter matching the existing research runner's asynchronous store contract.
export function openStore(db) {
 if(!db || typeof db.prepare!=="function")throw Error("D1 binding required");
 async function load(id){
  const row=await db.prepare("SELECT revision,body FROM tasks WHERE id=?").bind(id).first();
  return row?{...JSON.parse(row.body),revision:row.revision}:null;
 }
 async function create(id,prompt){
  if(typeof id!=="string"||!id.trim()||typeof prompt!=="string"||!prompt.trim())throw Error("invalid task");
  const result=await db.prepare("INSERT OR IGNORE INTO tasks(id,revision,body) VALUES (?,0,?)").bind(id,JSON.stringify({state:"ready",prompt,records:[]})).run();
  return result.meta.changes===1;
 }
 async function compareAndSet(id,revision,patch){
  const task=await load(id);
  if(!task||task.revision!==revision)return false;
  const {revision:ignored,...body}={...task,...patch};
  const result=await db.prepare("UPDATE tasks SET revision=revision+1,body=? WHERE id=? AND revision=?").bind(JSON.stringify(body),id,revision).run();
  return result.meta.changes===1;
 }
 // Candidate-only API. An ambiguous batch response must not be retried blindly.
 async function compareAndSetWithReceipt(id,revision,patch,executionId){
  if(typeof id!=="string"||!id||!Number.isSafeInteger(revision)||revision<0||revision>=Number.MAX_SAFE_INTEGER||typeof executionId!=="string"||!/^[A-Za-z0-9_-]{1,128}$/.test(executionId)||typeof db.batch!=="function")return "HOLD";
  try{
   const task=await load(id);
   if(!task||task.revision!==revision)return "HOLD";
   const {revision:ignored,...body}={...task,...patch};
   // D1 batch is transactional; insert only for the eligible task, then update only if this receipt was inserted.
   const receipt=db.prepare("INSERT INTO execution_receipts(execution_id,task_id,revision_before,revision_after) SELECT ?,id,revision,revision+1 FROM tasks WHERE id=? AND revision=? AND EXISTS(SELECT 1 FROM runtime_control WHERE id=1 AND stopped=0)").bind(executionId,id,revision);
   const update=db.prepare("UPDATE tasks SET revision=revision+1,body=? WHERE id=? AND revision=? AND changes()=1 AND EXISTS(SELECT 1 FROM execution_receipts WHERE execution_id=? AND task_id=? AND revision_before=?) AND EXISTS(SELECT 1 FROM runtime_control WHERE id=1 AND stopped=0)").bind(JSON.stringify(body),id,revision,executionId,id,revision);
   // Abort inside the transaction if the update was ignored or the persisted pair is inconsistent.
   const assertion=db.prepare("INSERT INTO execution_receipts(execution_id,task_id,revision_before,revision_after) SELECT NULL,'invalid',0,1 WHERE changes()<>1 OR NOT EXISTS(SELECT 1 FROM tasks WHERE id=? AND revision=? AND body=?) OR NOT EXISTS(SELECT 1 FROM execution_receipts WHERE execution_id=? AND task_id=? AND revision_before=? AND revision_after=?)").bind(id,revision+1,JSON.stringify(body),executionId,id,revision,revision+1);
   const results=await db.batch([receipt,update,assertion]);
   return results?.length===3&&results.every((r,i)=>r.success===true&&r.meta?.changes===(i===2?0:1))?"COMMITTED":"HOLD";
  }catch{return "HOLD";}
 }
 // Read-only evidence, not authorization to retry or resume execution.
 async function readExecutionReceipt(id,revision,executionId){
  const hold={state:"HOLD"};
  if(typeof id!=="string"||!id||!Number.isSafeInteger(revision)||revision<0||revision>=Number.MAX_SAFE_INTEGER||typeof executionId!=="string"||!/^[A-Za-z0-9_-]{1,128}$/.test(executionId))return hold;
  try{
   const row=await db.prepare("SELECT r.execution_id,r.task_id,r.revision_before,r.revision_after,t.revision AS current_revision FROM execution_receipts r LEFT JOIN tasks t ON t.id=r.task_id WHERE r.execution_id=?").bind(executionId).first();
   if(!row||row.execution_id!==executionId||row.task_id!==id||row.revision_before!==revision||row.revision_after!==revision+1||!Number.isSafeInteger(row.current_revision)||row.current_revision<row.revision_after)return hold;
   return {state:"RECEIPT_MATCH",executionId,taskId:id,revisionBefore:revision,revisionAfter:row.revision_after,currentRevision:row.current_revision};
  }catch{return hold;}
 }
 async function createTrade(id,q){
  if(typeof id!=="string"||!/^[A-Za-z0-9_-]{1,64}$/.test(id)||!q||!Number.isInteger(q.year)||q.year<2001||q.year>new Date().getUTCFullYear()||!Number.isInteger(q.reporter)||q.reporter<1||q.reporter>999||!Number.isInteger(q.partner)||q.partner<0||q.partner>999||typeof q.hs!=="string"||!/^\d{4}(\d{2})?$/.test(q.hs)||!["M","X"].includes(q.flow))throw Error("invalid trade task");
  const {year,reporter,partner,hs,flow}=q;
  const result=await db.prepare("INSERT OR IGNORE INTO tasks(id,revision,body) VALUES (?,0,?)").bind(id,JSON.stringify({state:"trade_ready",tradeQuery:{year,reporter,partner,hs,flow}})).run();
  return result.meta.changes===1;
 }
 async function createDiscovery(id,keyword,country){
  if(country!==undefined&&(typeof country!=="string"||!/^[A-Z]{2}$/.test(country)))throw Error("invalid country");
  if(typeof id!=="string"||!/^[A-Za-z0-9_-]{1,64}$/.test(id)||typeof keyword!=="string"||keyword.trim().length<3||keyword.length>80)throw Error("invalid discovery task");
  const result=await db.prepare("INSERT OR IGNORE INTO tasks(id,revision,body) VALUES (?,0,?)").bind(id,JSON.stringify({state:"discovery_ready",keyword:keyword.trim(),...(country?{country}:{})})).run();
  return result.meta.changes===1;
 }
 return {load,create,createTrade,createDiscovery,compareAndSet,compareAndSetWithReceipt,readExecutionReceipt};
}
