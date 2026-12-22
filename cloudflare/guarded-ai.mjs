import adapter from "../server/ai-adapter.cjs";
import {control} from "./control.mjs";
// The period and provider policy must be supplied by trusted runtime configuration.
export function guardedRequest(db,period,transport=globalThis.fetch){
 const gate=control(db);
 return async function request(args){
  if(await gate.stopped())return {state:"HOLD",reason:"persistent STOP"};
  return adapter.requestAI({...args,fetcher:async(url,options)=>{
   if(options.signal?.aborted||!await gate.reserve(args.provider,period)||await gate.stopped()||options.signal?.aborted)throw Error("request blocked");
   return transport(url,options);
  }});
 };
}
