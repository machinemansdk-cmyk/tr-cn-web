import {openSync,closeSync,fsyncSync,writeFileSync,realpathSync,constants} from 'node:fs';
import {resolve,dirname,relative,isAbsolute} from 'node:path';
import {readLocalControlSnapshot} from './local-readonly-control.mjs';
// Only for explicitly provisioned fresh isolated fixtures; never called by recovery.
export function initializeFreshIdentityAnchor({anchorPath,persist,freshFixture=false}={}){
 if(process.env.RC12_LOCAL_ONLY!=='true'||freshFixture!==true||typeof anchorPath!=='string'||!anchorPath||typeof persist!=='string'||!persist)return 'HOLD';
 let fd,dirfd;
 try{
  const path=resolve(anchorPath),parent=dirname(path),root=resolve(persist);
  const rel=relative(root,path);
  if(!rel||(!rel.startsWith('../')&&rel!=='..'&&!isAbsolute(rel)))return 'HOLD';
  if(realpathSync(parent)!==parent||typeof constants.O_NOFOLLOW!=='number'||typeof constants.O_DIRECTORY!=='number')return 'HOLD';
  const snapshot=readLocalControlSnapshot(root);
  if(snapshot.state!=='STOP'||!snapshot.identity)return 'HOLD';
  const record=JSON.stringify({version:1,identity:snapshot.identity})+'\n';
  if(Buffer.byteLength(record)>4096)return 'HOLD';
  dirfd=openSync(parent,constants.O_RDONLY|constants.O_DIRECTORY|constants.O_NOFOLLOW);
  fd=openSync(path,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
  writeFileSync(fd,record,'utf8');
  fsyncSync(fd);
  fsyncSync(dirfd);
  return 'CREATED';
 }catch{return 'HOLD';}
 finally{if(fd!==undefined)closeSync(fd);if(dirfd!==undefined)closeSync(dirfd);}
}
