import {openSync,closeSync,fstatSync,readFileSync,realpathSync,constants} from 'node:fs';
import {resolve,dirname} from 'node:path';
export function verifyIdentityAnchor(anchorPath,identity){
 if(process.env.RC12_LOCAL_ONLY!=='true'||typeof anchorPath!=='string'||!anchorPath||!identity)return 'HOLD';
 let fd;
 try{
  const path=resolve(anchorPath);
  if(realpathSync(path)!==path||realpathSync(dirname(path))!==dirname(path))return 'HOLD';
  if(typeof constants.O_NOFOLLOW!=='number')return 'HOLD';
  fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  const stat=fstatSync(fd);
  if(!stat.isFile()||stat.size<1||stat.size>4096)return 'HOLD';
  const record=JSON.parse(readFileSync(fd,'utf8'));
  if(record?.version!==1||!record.identity)return 'HOLD';
  for(const key of ['path','dev','ino']){
   if(typeof identity[key]!=='string'||!identity[key]||record.identity[key]!==identity[key])return 'HOLD';
  }
  return 'MATCH';
 }catch{return 'HOLD';}
 finally{if(fd!==undefined)closeSync(fd);}
}
