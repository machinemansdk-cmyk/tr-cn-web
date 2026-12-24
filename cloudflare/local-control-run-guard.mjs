import {openSync,closeSync,fsyncSync,writeFileSync,realpathSync,fstatSync,lstatSync,constants} from 'node:fs';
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

// Read-only ownership check; does not authorize removal.
export function verifyOwnedRunGuard(anchorPath){
 try{
  if(process.env.RC12_LOCAL_ONLY!=='true'||typeof anchorPath!=='string'||!anchorPath)return 'HOLD';
  const anchor=resolve(anchorPath),path=anchor+'.running';
  if(realpathSync(dirname(anchor))!==dirname(anchor))return 'HOLD';
  const expected=ownedLocks.get(path);
  if(!expected)return 'HOLD';
  const stat=lstatSync(path,{bigint:true});
  return stat.isFile()&&String(stat.dev)===expected.dev&&String(stat.ino)===expected.ino?'MATCH':'HOLD';
 }catch{return 'HOLD';}
}

// Preliminary read-only checks, not permission to unlink or proof of execution outcome.
export function checkRunGuardRelease(anchorPath,identity){
 try{
  if(verifyOwnedRunGuard(anchorPath)!=='MATCH'||readPersistentHold(anchorPath)!=='CLEAR'||verifyIdentityAnchor(anchorPath,identity)!=='MATCH')return 'HOLD';
  return 'CHECKS_MATCH';
 }catch{return 'HOLD';}
}

// Structural result check only; durable outcome evidence is separately required.
export function checkRunGuardOutcome(result){
 try{
  if(!result||!Number.isSafeInteger(result.completed)||result.completed<0)return 'HOLD';
  if(result.state==='COMPLETE'&&result.completed>0)return 'RESULT_MATCH';
  if(result.state==='IDLE'&&result.completed===0)return 'RESULT_MATCH';
  return 'HOLD';
 }catch{return 'HOLD';}
}
