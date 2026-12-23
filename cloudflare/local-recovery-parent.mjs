import {fileURLToPath,pathToFileURL} from 'node:url';
import {superviseLocalProcess} from './local-process-supervisor.mjs';

export async function runLocalRecoveryParent({baseUrl,signal,maxRestarts=2,sleep,fetcher=fetch}={}){
  let url;
  try{url=new URL(baseUrl);}catch{return {state:'HOLD',restarts:0};}
  if(process.env.RC12_LOCAL_ONLY!=='true'||url.protocol!=='http:'||url.hostname!=='127.0.0.1'||!url.port||url.username||url.password||url.pathname!=='/'||url.search||url.hash)return {state:'HOLD',restarts:0};
  return superviseLocalProcess({
    script:fileURLToPath(new URL('./local-recovery-child.mjs',import.meta.url)),
    args:[url.href],signal,maxRestarts,sleep,
    checkControl:async()=>{
      const timeout=AbortSignal.timeout(3000);
      const r=await fetcher(new URL('/test/control',url),{redirect:'error',cache:'no-store',signal:signal?AbortSignal.any([signal,timeout]):timeout});
      if(!r.ok)return 'HOLD';
      const data=await r.json();
      return data.state==='RUN'?'RUN':data.state==='STOP'?'STOP':'HOLD';
    }
  });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const result=await runLocalRecoveryParent({baseUrl:process.argv[2]});
 console.log(JSON.stringify(result));
 process.exitCode=result.state==='COMPLETE'?0:result.state==='STOP'?2:1;
}
