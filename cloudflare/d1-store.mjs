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
 return {load,create,compareAndSet};
}
