// Default STOP; missing or failed storage never authorizes a request.
export function control(db){
 async function stopped(){
  try{return (await db.prepare("SELECT stopped FROM runtime_control WHERE id=1").first())?.stopped!==0;}
  catch{return true;}
 }
 async function reserve(provider,period){
  if(typeof provider!=="string"||!provider||typeof period!=="string"||!period)return false;
  try{
   const r=await db.prepare("UPDATE quota SET remaining=remaining-1 WHERE provider=? AND period=? AND remaining>0 AND EXISTS (SELECT 1 FROM runtime_control WHERE id=1 AND stopped=0)").bind(provider,period).run();
   return r.meta.changes===1;
  }catch{return false;}
 }
 return {stopped,reserve};
}
