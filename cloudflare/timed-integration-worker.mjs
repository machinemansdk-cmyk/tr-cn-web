import {tick} from './tick.mjs';
import {openStore} from './d1-store.mjs';
import {control} from './control.mjs';
import {runLocalResearch,runLocalResearchCycles,runRecoverableLocalResearch} from './timed-local-entry.mjs';

// Test-only Worker entry, never referenced by production configuration.
export default {
  async fetch(request,env){
    const url=new URL(request.url);
    if(url.pathname==='/test/control' && request.method==='GET' && env.RC12_LOCAL_ONLY==='true'){
      const stopped=env.RESEARCH_ENABLED!=='true'||!env.DB||await control(env.DB).stopped();
      return Response.json({state:stopped?'STOP':'RUN',...(typeof env.RC12_INSTANCE_ID==='string'&&env.RC12_INSTANCE_ID?{instanceId:env.RC12_INSTANCE_ID}:{})},{headers:{'Cache-Control':'no-store'}});
    }
    if(url.pathname==='/test/inflight-recovery'&&request.method==='POST'&&env.RC12_LOCAL_ONLY==='true'){
      try{
        const id='rc12-inflight-recovery-fixture',store=openStore(env.DB);
        const before=await store.load(id);
        if(!before||before.state!=='inflight'||before.resultExecutionId!=='rc12-inflight-execution'||before.resultRevisionBefore!==before.revision)return Response.json({state:'HOLD'},{status:409});
        let calls=0;
        const result=await tick({DB:env.DB,RESEARCH_ENABLED:'true',RC12_RESULT_RECEIPTS_ENABLED:'true'},{transport:async()=>{calls++;throw Error('Unexpected dispatch');}});
        const after=await store.load(id);
        const unchanged=JSON.stringify(before)===JSON.stringify(after);
        const passed=result.state==='HOLD'&&result.reason==='persisted request outcome uncertain'&&calls===0&&unchanged;
        return Response.json({state:passed?'PASS':'HOLD',tickState:result.state,calls,unchanged},{status:passed?200:409});
      }catch{return Response.json({state:'HOLD'},{status:409});}
    }
    if(url.pathname==='/test/research-receipt-continuation'&&request.method==='POST'&&env.RC12_LOCAL_ONLY==='true'){
      try{
        if(env.RESEARCH_ENABLED!=='true'||!env.DB||await control(env.DB).stopped())return Response.json({state:'HOLD'},{status:409});
        const id='rc12-research-receipt-fixture',store=openStore(env.DB);
        const initial=await store.load(id);
        const ready=await env.DB.prepare("SELECT id FROM tasks WHERE json_extract(body,'$.state')='ready' ORDER BY id LIMIT 2").all();
        if(initial?.revision!==0||initial.prompt!=='Synthetic research receipt fixture'||ready.results?.length!==1||ready.results[0].id!==id)return Response.json({state:'HOLD'},{status:409});
        const providers=['qwen','gemini'].map((id,i)=>({id,region:i?'international':'china',authorized:true,available:true,cost:0,remaining:1,model:'mock',key:'mock',policy:{authorized:true,zeroCostConfirmed:true,hardSpendCapConfirmed:true,remaining:1}}));
        let calls=0, lost=0;
        const db={prepare:env.DB.prepare.bind(env.DB),batch:async statements=>{const result=await env.DB.batch(statements);if(!lost&&statements.length===3){lost++;throw Error('Synthetic committed response loss');}return result;}};
        const result=await tick({DB:db,RESEARCH_ENABLED:'true',RC12_RESULT_RECEIPTS_ENABLED:'true',RC12_RECEIPT_CONTINUATION_ENABLED:'true',PROVIDER_CONFIG:JSON.stringify(providers)},{transport:async()=>{calls++;return Response.json({choices:[{message:{content:'synthetic evidence'}}]});}});
        const task=await store.load(id);
        const rows=await env.DB.prepare('SELECT execution_id,revision_before,revision_after FROM execution_receipts WHERE task_id=? ORDER BY revision_before').bind(id).all();
        const receipts=rows.results||[];
        const passed=result.state==='ready_for_synthesis'&&lost===1&&calls===2&&task?.revision===5&&task.records?.length===2&&receipts.length===2&&receipts.every((r,i)=>r.revision_before===i*2+1&&r.revision_after===i*2+2)&&receipts[0].execution_id!==receipts[1].execution_id;
        return Response.json({state:passed?'PASS':'HOLD',tickState:result.state,calls,lost,revision:task?.revision,records:task?.records?.length,receiptCount:receipts.length},{status:passed?200:409});
      }catch{return Response.json({state:'HOLD'},{status:409});}
    }
    if(url.pathname==='/test/research-receipt-control-failure'&&request.method==='POST'&&env.RC12_LOCAL_ONLY==='true'){
      try{
        if(env.RESEARCH_ENABLED!=='true'||!env.DB||await control(env.DB).stopped())return Response.json({state:'HOLD'},{status:409});
        const id='rc12-research-receipt-fixture',store=openStore(env.DB);
        const initial=await store.load(id);
        const ready=await env.DB.prepare("SELECT id FROM tasks WHERE json_extract(body,'$.state')='ready' ORDER BY id LIMIT 2").all();
        if(initial?.revision!==0||initial.prompt!=='Synthetic research receipt fixture'||ready.results?.length!==1||ready.results[0].id!==id)return Response.json({state:'HOLD'},{status:409});
        const providers=['qwen','gemini'].map((id,i)=>({id,region:i?'international':'china',authorized:true,available:true,cost:0,remaining:1,model:'mock',key:'mock',policy:{authorized:true,zeroCostConfirmed:true,hardSpendCapConfirmed:true,remaining:1}}));
        let calls=0, lost=0, controlFailures=0;
        const db={prepare:sql=>{if(lost&&/SELECT.*stopped.*runtime_control/i.test(sql)){controlFailures++;throw Error('Synthetic control read failure');}return env.DB.prepare(sql);},batch:async statements=>{const result=await env.DB.batch(statements);if(!lost&&statements.length===3){lost++;throw Error('Synthetic committed response loss');}return result;}};
        const result=await tick({DB:db,RESEARCH_ENABLED:'true',RC12_RESULT_RECEIPTS_ENABLED:'true',RC12_RECEIPT_CONTINUATION_ENABLED:'true',PROVIDER_CONFIG:JSON.stringify(providers)},{transport:async()=>{calls++;return Response.json({choices:[{message:{content:'synthetic evidence'}}]});}});
        const task=await store.load(id);
        const rows=await env.DB.prepare('SELECT execution_id,revision_before,revision_after FROM execution_receipts WHERE task_id=? ORDER BY revision_before').bind(id).all();
        const receipts=rows.results||[];
        const passed=result.state==='HOLD'&&lost===1&&controlFailures===1&&calls===1&&task?.revision===2&&task.records?.length===1&&receipts.length===1&&receipts[0].revision_before===1&&receipts[0].revision_after===2;
        return Response.json({state:passed?'PASS':'HOLD',tickState:result.state,calls,lost,controlFailures,revision:task?.revision,records:task?.records?.length,receiptCount:receipts.length},{status:passed?200:409});
      }catch{return Response.json({state:'HOLD'},{status:409});}
    }
    if(url.pathname==='/test/research-receipt-stop'&&request.method==='POST'&&env.RC12_LOCAL_ONLY==='true'){
      try{
        if(env.RESEARCH_ENABLED!=='true'||!env.DB||await control(env.DB).stopped())return Response.json({state:'HOLD'},{status:409});
        const id='rc12-research-receipt-fixture',store=openStore(env.DB);
        const initial=await store.load(id);
        const ready=await env.DB.prepare("SELECT id FROM tasks WHERE json_extract(body,'$.state')='ready' ORDER BY id LIMIT 2").all();
        if(initial?.revision!==0||initial.prompt!=='Synthetic research receipt fixture'||ready.results?.length!==1||ready.results[0].id!==id)return Response.json({state:'HOLD'},{status:409});
        const providers=['qwen','gemini'].map((id,i)=>({id,region:i?'international':'china',authorized:true,available:true,cost:0,remaining:1,model:'mock',key:'mock',policy:{authorized:true,zeroCostConfirmed:true,hardSpendCapConfirmed:true,remaining:1}}));
        let calls=0, lost=0;
        const db={prepare:env.DB.prepare.bind(env.DB),batch:async statements=>{const result=await env.DB.batch(statements);if(!lost&&statements.length===3){lost++;await env.DB.prepare('UPDATE runtime_control SET stopped=1 WHERE id=1').run();throw Error('Synthetic committed response loss');}return result;}};
        const result=await tick({DB:db,RESEARCH_ENABLED:'true',RC12_RESULT_RECEIPTS_ENABLED:'true',RC12_RECEIPT_CONTINUATION_ENABLED:'true',PROVIDER_CONFIG:JSON.stringify(providers)},{transport:async()=>{calls++;return Response.json({choices:[{message:{content:'synthetic evidence'}}]});}});
        const task=await store.load(id);
        const rows=await env.DB.prepare('SELECT execution_id,revision_before,revision_after FROM execution_receipts WHERE task_id=? ORDER BY revision_before').bind(id).all();
        const receipts=rows.results||[];
        const passed=result.state==='STOP'&&lost===1&&calls===1&&task?.revision===2&&task.records?.length===1&&receipts.length===1&&receipts[0].revision_before===1&&receipts[0].revision_after===2&&await control(env.DB).stopped();
        return Response.json({state:passed?'PASS':'HOLD',tickState:result.state,calls,lost,revision:task?.revision,records:task?.records?.length,receiptCount:receipts.length},{status:passed?200:409});
      }catch{return Response.json({state:'HOLD'},{status:409});}
    }
    if(url.pathname==='/test/research-receipt'&&request.method==='POST'&&env.RC12_LOCAL_ONLY==='true'){
      try{
        if(env.RESEARCH_ENABLED!=='true'||!env.DB||await control(env.DB).stopped())return Response.json({state:'HOLD'},{status:409});
        const id='rc12-research-receipt-fixture',store=openStore(env.DB);
        const initial=await store.load(id);
        const ready=await env.DB.prepare("SELECT id FROM tasks WHERE json_extract(body,'$.state')='ready' ORDER BY id LIMIT 2").all();
        if(initial?.revision!==0||initial.prompt!=='Synthetic research receipt fixture'||ready.results?.length!==1||ready.results[0].id!==id)return Response.json({state:'HOLD'},{status:409});
        const providers=['qwen','gemini'].map((id,i)=>({id,region:i?'international':'china',authorized:true,available:true,cost:0,remaining:1,model:'mock',key:'mock',policy:{authorized:true,zeroCostConfirmed:true,hardSpendCapConfirmed:true,remaining:1}}));
        let calls=0;
        const result=await tick({DB:env.DB,RESEARCH_ENABLED:'true',RC12_RESULT_RECEIPTS_ENABLED:'true',PROVIDER_CONFIG:JSON.stringify(providers)},{transport:async()=>{calls++;return Response.json({choices:[{message:{content:'synthetic evidence'}}]});}});
        const task=await store.load(id);
        const rows=await env.DB.prepare('SELECT execution_id,revision_before,revision_after FROM execution_receipts WHERE task_id=? ORDER BY revision_before').bind(id).all();
        const receipts=rows.results||[];
        const passed=result.state==='ready_for_synthesis'&&calls===2&&task?.revision===5&&task.records?.length===2&&receipts.length===2&&receipts.every((r,i)=>r.revision_before===i*2+1&&r.revision_after===i*2+2)&&receipts[0].execution_id!==receipts[1].execution_id;
        return Response.json({state:passed?'PASS':'HOLD',tickState:result.state,calls,revision:task?.revision,records:task?.records?.length,receiptCount:receipts.length},{status:passed?200:409});
      }catch{return Response.json({state:'HOLD'},{status:409});}
    }
    if(url.pathname==='/test/receipt-lookup'&&request.method==='GET'&&env.RC12_LOCAL_ONLY==='true'){
      try{
        const store=openStore(env.DB);
        const result=await store.readExecutionReceipt('rc12-receipt-fixture',0,'rc12-receipt-execution');
        return Response.json(result,{status:result.state==='RECEIPT_MATCH'?200:409,headers:{'Cache-Control':'no-store'}});
      }catch{return Response.json({state:'HOLD'},{status:409,headers:{'Cache-Control':'no-store'}});}
    }
    if(url.pathname==='/test/receipt-transaction'&&request.method==='POST'&&env.RC12_LOCAL_ONLY==='true'){
      if(env.RESEARCH_ENABLED!=='true'||!env.DB||await control(env.DB).stopped())return Response.json({state:'HOLD'},{status:409});
      try{
        const id='rc12-receipt-fixture',executionId='rc12-receipt-execution';
        const store=openStore(env.DB);
        const initial=await store.load(id);
        if(initial?.revision!==0||initial.prompt!=='Synthetic receipt acceptance fixture')return Response.json({state:'HOLD'},{status:409});
        const committed=await store.compareAndSetWithReceipt(id,0,{state:'fixture_complete'},executionId);
        const duplicate=await store.compareAndSetWithReceipt(id,1,{state:'unexpected'},executionId);
        const stale=await store.compareAndSetWithReceipt(id,0,{state:'unexpected'},executionId+'-stale');
        const task=await store.load(id);
        const receipts=await env.DB.prepare('SELECT execution_id,revision_before,revision_after FROM execution_receipts WHERE task_id=?').bind(id).all();
        const row=receipts.results?.[0];
        const passed=committed==='COMMITTED'&&duplicate==='HOLD'&&stale==='HOLD'&&task?.revision===1&&task.state==='fixture_complete'&&receipts.results?.length===1&&row.execution_id===executionId&&row.revision_before===0&&row.revision_after===1;
        return Response.json({state:passed?'PASS':'HOLD',committed,duplicate,stale,revision:task?.revision,receiptCount:receipts.results?.length},{status:passed?200:409});
      }catch{return Response.json({state:'HOLD'},{status:409});}
    }
    if(!['/test/timed','/test/cycles','/test/cycles-stop','/test/cycle-once','/test/recovery','/test/recovery-stop'].includes(url.pathname) || request.method!=='POST' || env.RC12_LOCAL_ONLY!=='true') return new Response('Not found',{status:404});
    if(url.pathname==='/test/recovery'||url.pathname==='/test/recovery-stop'){
      let attempts=0;
      const result=await runRecoverableLocalResearch(env,{maxCycles:2,maxTicks:1,intervalMs:1000,
        backoffSleep:async()=>{if(url.pathname==='/test/recovery-stop')await env.DB.prepare('UPDATE runtime_control SET stopped=1 WHERE id=1').run();},
        startup:async()=>{if(++attempts===1)throw Object.assign(new Error('Synthetic startup failure'),{code:'RETRYABLE_STARTUP_FAILURE'});}
      });
      return Response.json({...result,attempts});
    }
    if(url.pathname==='/test/cycles-stop'){
      let waits=0;
      const result=await runLocalResearchCycles(env,{intervalMs:1000,maxTicks:1,maxCycles:2,
        sleep:async()=>{
          if(++waits===2) await env.DB.prepare('UPDATE runtime_control SET stopped=1').run();
        }
      });
      return Response.json(result);
    }
    if(url.pathname==='/test/cycle-once') return Response.json(await runLocalResearchCycles(env,{intervalMs:1000,maxTicks:1,maxCycles:1}));
    const result=url.pathname==='/test/cycles'
      ? await runLocalResearchCycles(env,{intervalMs:1000,maxTicks:1,maxCycles:2})
      : await runLocalResearch(env,{intervalMs:1000,maxTicks:2});
    return Response.json(result);
  }
};
