// Only explicitly classified retryable failures may restart. Never clear durable controls.
export async function superviseRecovery({run,checkControl,maxRestarts=2,signal,sleep=ms=>new Promise(r=>setTimeout(r,ms))}={}){
  if(typeof run!=='function'||typeof checkControl!=='function'||!Number.isSafeInteger(maxRestarts)||maxRestarts<0||maxRestarts>5)throw new TypeError('Invalid recovery options');
  let restarts=0;
  for(;;){
    if(signal?.aborted)return {state:'STOP',restarts};
    let control;
    try{control=await checkControl();}catch{return {state:'HOLD',restarts};}
    if(signal?.aborted||control==='STOP')return {state:'STOP',restarts};
    if(control!=='RUN')return {state:'HOLD',restarts};
    try{
      const result=await run({signal});
      return {state:signal?.aborted?'STOP':result?.state==='COMPLETE'?'COMPLETE':result?.state==='STOP'?'STOP':result?.state==='IDLE'&&Number.isSafeInteger(result.completed)&&result.completed>=0?'IDLE':'HOLD',restarts,result};
    }catch(error){
      if(signal?.aborted)return {state:'STOP',restarts};
      if(error?.code!=='RETRYABLE_STARTUP_FAILURE'||restarts>=maxRestarts)return {state:'HOLD',restarts};
      await sleep(1000*2**restarts);
      restarts++;
    }
  }
}
