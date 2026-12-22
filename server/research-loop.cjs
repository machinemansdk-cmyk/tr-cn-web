"use strict";
// Bounded event-driven loop; never retry uncertain requests or spin on unchanged state.
async function run({advance,store,id,signal}){
 for(let i=0;i<3;i++){
  if(signal.aborted)return {state:"STOP"};
  const before=await store.load(id);
  if(!before)return {state:"HOLD",reason:"missing task"};
  const result=await advance();
  if(result.state!=="ready")return result;
  const after=await store.load(id);
  if(!after||after.revision<=before.revision||after.records.length<=before.records.length)return {state:"HOLD",reason:"no durable progress"};
 }
 return {state:"HOLD",reason:"step bound reached"};
}
module.exports={run};
