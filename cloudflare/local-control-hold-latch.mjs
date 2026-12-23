import {openSync,closeSync,fsyncSync,writeFileSync,realpathSync,lstatSync,constants} from 'node:fs';
import {resolve,dirname} from 'node:path';
// Marker is independent of D1. Any existing marker, including partial writes, blocks execution.
function location(anchorPath){
 if(process.env.RC12_LOCAL_ONLY!=='true'||typeof anchorPath!=='string'||!anchorPath)throw new Error('Invalid local anchor');
 const anchor=resolve(anchorPath),parent=dirname(anchor);
 if(realpathSync(parent)!==parent)throw new Error('Invalid parent');
 return {path:anchor+'.hold',parent};
}
export function readPersistentHold(anchorPath){
 try{
  const {path}=location(anchorPath);
  try{lstatSync(path);return 'HOLD';}
  catch(e){return e?.code==='ENOENT'?'CLEAR':'HOLD';}
 }catch{return 'HOLD';}
}
export function persistIdentityHold(anchorPath){
 let fd,dirfd;
 try{
  const {path,parent}=location(anchorPath);
  if(typeof constants.O_NOFOLLOW!=='number'||typeof constants.O_DIRECTORY!=='number')return 'HOLD_UNCONFIRMED';
  dirfd=openSync(parent,constants.O_RDONLY|constants.O_DIRECTORY|constants.O_NOFOLLOW);
  fd=openSync(path,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
  writeFileSync(fd,'DATABASE_IDENTITY_MISMATCH\n','utf8');
  fsyncSync(fd);fsyncSync(dirfd);
  return 'HOLD_PERSISTED';
 }catch{return 'HOLD_UNCONFIRMED';}
 finally{if(fd!==undefined)closeSync(fd);if(dirfd!==undefined)closeSync(dirfd);}
}
