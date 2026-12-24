import {lstatSync,readdirSync,realpathSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';

// Local-only probe; never grants authority to execute a research task.
export function readLocalControl(persist){return readLocalControlSnapshot(persist).state;}
export function readLocalControlSnapshot(persist){
 const hold={state:'HOLD',identity:null};
 if(process.env.RC12_LOCAL_ONLY!=='true'||typeof persist!=='string'||!persist)return hold;
 try{
  const root=resolve(persist);
  if(realpathSync(root)!==root||!lstatSync(root).isDirectory())return hold;
  const files=[];
  function scan(dir){
   for(const name of readdirSync(dir)){
    const path=join(dir,name),stat=lstatSync(path);
    if(stat.isSymbolicLink())throw new Error('Unexpected symbolic link');
    if(stat.isDirectory())scan(path);
    else if(stat.isFile()&&name.endsWith('.sqlite'))files.push(path);
   }
  }
  scan(root);
  const matches=[];
  for(const file of files){
   const before=lstatSync(file,{bigint:true});
   if(!before.isFile()||realpathSync(file)!==file)return hold;
   const db=new DatabaseSync(file,{readOnly:true});
   try{
    if(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='runtime_control'").get()){
     const stopped=db.prepare('SELECT stopped FROM runtime_control WHERE id=1').get()?.stopped;
     const after=lstatSync(file,{bigint:true});
     if(!after.isFile()||before.dev!==after.dev||before.ino!==after.ino||realpathSync(file)!==file)return hold;
     matches.push({stopped,identity:{path:file,dev:String(before.dev),ino:String(before.ino)}});
    }
   }finally{db.close();}
  }
  if(matches.length!==1)return hold;
  const {stopped,identity}=matches[0];
  return stopped===1?{state:'STOP',identity}:stopped===0?{state:'RUN',identity}:hold;
 }catch{return hold;}
}

// Read-only observation, not proof that a particular execution committed changes.
export function readLocalTaskVersions(persist){
 const hold={state:'HOLD',identity:null,tasks:[]};
 let db;
 try{
  const initial=readLocalControlSnapshot(persist);
  if(initial.state!=='RUN'||!initial.identity)return hold;
  const {path,dev,ino}=initial.identity;
  const matches=()=>{const s=lstatSync(path,{bigint:true});return s.isFile()&&realpathSync(path)===path&&String(s.dev)===dev&&String(s.ino)===ino;};
  if(!matches())return hold;
  db=new DatabaseSync(path,{readOnly:true});
  const tasks=db.prepare('SELECT id,revision FROM tasks ORDER BY id LIMIT 10001').all();
  if(tasks.length>10000||tasks.some(t=>typeof t.id!=='string'||!t.id||!Number.isSafeInteger(t.revision)||t.revision<0))return hold;
  db.close();db=undefined;
  const final=readLocalControlSnapshot(persist);
  if(!matches()||final.state!=='RUN'||!final.identity||['path','dev','ino'].some(k=>final.identity[k]!==initial.identity[k]))return hold;
  return {state:'SNAPSHOT',identity:initial.identity,tasks:tasks.map(({id,revision})=>({id,revision}))};
 }catch{return hold;}
 finally{if(db)try{db.close();}catch{}}
}
