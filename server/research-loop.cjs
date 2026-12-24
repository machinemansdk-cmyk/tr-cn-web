"use strict";
// Bounded event-driven loop; never retry uncertain requests or spin on unchanged state.
async function run({advance,store,id,signal,recheckControl}){
 for(let i=0;i<3;i++){
  if(signal.aborted)return {state:"STOP"};
  const before=await store.load(id);
  if(!before)return {state:"HOLD",reason:"missing task"};
  const result=await advance();
  if(result.state==="RECONCILED"){
   if(typeof recheckControl!=="function")return {state:"HOLD",reason:"control recheck required"};
   let allowed;try{allowed=await recheckControl();}catch{return {state:"HOLD",reason:"control recheck failed"};}
   if(signal.aborted||allowed===false)return {state:"STOP"};
   if(allowed!==true)return {state:"HOLD",reason:"control recheck uncertain"};
  }else if(result.state!=="ready")return result;
  const after=await store.load(id);
  if(!after||after.revision<=before.revision||after.records.length<=before.records.length)return {state:"HOLD",reason:"no durable progress"};
 }
 return {state:"HOLD",reason:"step bound reached"};
}
module.exports={run};
