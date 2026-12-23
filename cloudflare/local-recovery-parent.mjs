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
      for(let attempt=0;attempt<3;attempt++){
        if(signal?.aborted)return 'STOP';
        const timeout=AbortSignal.timeout(3000);
        let r;
        try{
          r=await fetcher(new URL('/test/control',url),{redirect:'error',cache:'no-store',signal:signal?AbortSignal.any([signal,timeout]):timeout});
        }catch(error){
          if(signal?.aborted)return 'STOP';
          if(attempt===2)return 'HOLD';
          await (sleep??(ms=>new Promise(resolve=>setTimeout(resolve,ms))))(1000*2**attempt);
          continue;
        }
        if(!r.ok)return 'HOLD';
        const data=await r.json();
        return data.state==='RUN'?'RUN':data.state==='STOP'?'STOP':'HOLD';
      }
      return 'HOLD';
    }
  });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const result=await runLocalRecoveryParent({baseUrl:process.argv[2]});
 console.log(JSON.stringify(result));
 process.exitCode=result.state==='COMPLETE'?0:result.state==='STOP'?2:1;
}
