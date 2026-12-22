"use strict";
const {DatabaseSync}=require('node:sqlite');
function openStore(path){
 const db=new DatabaseSync(path);
 db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY, revision INTEGER NOT NULL, body TEXT NOT NULL)');
 const get=db.prepare('SELECT revision,body FROM tasks WHERE id=?');
 const put=db.prepare('UPDATE tasks SET revision=revision+1,body=? WHERE id=? AND revision=?');
 function load(id){const r=get.get(id);return r?{...JSON.parse(r.body),revision:r.revision}:null;}
 function create(id,prompt){if(typeof id!=='string'||!id.trim()||typeof prompt!=='string'||!prompt.trim())throw Error('invalid task');return db.prepare('INSERT OR IGNORE INTO tasks VALUES (?,0,?)').run(id,JSON.stringify({state:'ready',prompt,records:[]})).changes===1;}
 function compareAndSet(id,revision,patch){const t=load(id);if(!t||t.revision!==revision)return false;const {revision:ignored,...body}={...t,...patch};return put.run(JSON.stringify(body),id,revision).changes===1;}
 return {load,create,compareAndSet,close:()=>db.close()};
}
module.exports={openStore};
