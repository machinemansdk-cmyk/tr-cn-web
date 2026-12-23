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
