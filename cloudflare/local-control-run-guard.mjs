import {openSync,closeSync,fsyncSync,writeFileSync,realpathSync,fstatSync,constants} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {readPersistentHold} from './local-control-hold-latch.mjs';
import {verifyIdentityAnchor} from './local-control-identity-anchor.mjs';
const ownedLocks=new Map();
// An existing guard is never automatically reclaimed, even after process exit.
export function acquireRunGuard(anchorPath,identity){
 let fd,dirfd,ready=false,lockIdentity,lockPath;
 try{
  if(readPersistentHold(anchorPath)!=='CLEAR'||verifyIdentityAnchor(anchorPath,identity)!=='MATCH')return 'HOLD';
  const anchor=resolve(anchorPath),parent=dirname(anchor);
  if(realpathSync(parent)!==parent||typeof constants.O_NOFOLLOW!=='number'||typeof constants.O_DIRECTORY!=='number')return 'HOLD';
  dirfd=openSync(parent,constants.O_RDONLY|constants.O_DIRECTORY|constants.O_NOFOLLOW);
  fd=openSync(anchor+'.running',constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
  lockPath=anchor+'.running';
  const stat=fstatSync(fd,{bigint:true});
  lockIdentity={dev:String(stat.dev),ino:String(stat.ino)};
  writeFileSync(fd,'UNRESOLVED_EXECUTION\n','utf8');
  fsyncSync(fd);fsyncSync(dirfd);
  ready=readPersistentHold(anchorPath)==='CLEAR'&&verifyIdentityAnchor(anchorPath,identity)==='MATCH';
 }catch{ready=false;}
 finally{
  if(fd!==undefined)try{closeSync(fd);}catch{ready=false;}
  if(dirfd!==undefined)try{closeSync(dirfd);}catch{ready=false;}
 }
 if(ready)ownedLocks.set(lockPath,lockIdentity);
 return ready?'ACQUIRED':'HOLD';
}
