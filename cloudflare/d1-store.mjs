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
 return {load,create,createTrade,createDiscovery,compareAndSet};
}
