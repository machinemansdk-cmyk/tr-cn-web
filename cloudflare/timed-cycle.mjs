// Sequential bounded cycles. Durable task state remains owned by the D1 engine.
export async function runCycles({runCycle,maxCycles=3,signal}={}){
  if(typeof runCycle!=='function'||!Number.isSafeInteger(maxCycles)||maxCycles<1||maxCycles>100)throw new TypeError('Invalid cycle options');
  let cycles=0,completed=0;
  while(cycles<maxCycles){
    if(signal?.aborted)return {state:'STOP',cycles,completed};
    const r=await runCycle({signal});
    if(!r||!Number.isSafeInteger(r.completed)||r.completed<0)return {state:'HOLD',cycles,completed};
    completed+=r.completed;
    if(r.state==='STOP'||r.state==='HOLD'||r.state==='IDLE')return {state:r.state,cycles,completed};
    if(r.state!=='COMPLETE'||r.completed===0)return {state:'HOLD',cycles,completed};
    cycles++;
  }
  return {state:'COMPLETE',cycles,completed};
}
