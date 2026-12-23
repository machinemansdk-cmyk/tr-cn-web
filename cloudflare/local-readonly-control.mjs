import {lstatSync,readdirSync,realpathSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';

// Local-only probe; never grants authority to execute a research task.
export function readLocalControl(persist){
 if(process.env.RC12_LOCAL_ONLY!=='true'||typeof persist!=='string'||!persist)return 'HOLD';
 try{
  const root=resolve(persist);
  if(realpathSync(root)!==root||!lstatSync(root).isDirectory())return 'HOLD';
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
   const db=new DatabaseSync(file,{readOnly:true});
   try{
    if(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='runtime_control'").get()){
     matches.push(db.prepare('SELECT stopped FROM runtime_control WHERE id=1').get()?.stopped);
    }
   }finally{db.close();}
  }
  if(matches.length!==1)return 'HOLD';
  return matches[0]===1?'STOP':matches[0]===0?'RUN':'HOLD';
 }catch{return 'HOLD';}
}
