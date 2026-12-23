// Local-only child entry. The parent supplies an isolated loopback Worker URL.
export async function runChildCycle({baseUrl,fetcher=fetch,signal}={}){
  if(process.env.RC12_LOCAL_ONLY!=='true'||process.env.RESEARCH_ENABLED!=='false')return 1;
  let url;
  try{url=new URL(baseUrl);}catch{return 1;}
  if(url.protocol!=='http:'||url.hostname!=='127.0.0.1'||!url.port||url.username||url.password||url.pathname!=='/'||url.search||url.hash)return 1;
  // A failed read-only startup probe is safe to retry; never retry an ambiguous write.
  try{
    const probe=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(3000)});
    if(probe.status!==404)return 1;
  }catch{return signal?.aborted?1:75;}
  if(signal?.aborted)return 1;
  try{
    const response=await fetcher(new URL('/test/cycle-once',url),{method:'POST',redirect:'error',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(30000)]):AbortSignal.timeout(30000)});
    if(!response.ok)return 1;
    const result=await response.json();
    // Exit 10 is reserved for an explicit, zero-progress idle cycle; never retry ambiguous writes.
    if(result.state==='IDLE'&&result.completed===0&&result.cycles===0)return 10;
    return result.state==='COMPLETE'&&result.completed===1&&result.cycles===1?0:1;
  }catch{return 1;}
}
import {pathToFileURL} from 'node:url';
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)process.exitCode=await runChildCycle({baseUrl:process.argv[2]});
