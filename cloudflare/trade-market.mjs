// Public aggregate trade statistics, not company-level customs records.
export async function lookupTrade({year,reporter,partner,hs,flow},{transport=globalThis.fetch,signal=AbortSignal.timeout(12000)}={}){
 if(!Number.isInteger(year)||year<2000||year>new Date().getUTCFullYear()||!Number.isInteger(reporter)||reporter<1||reporter>999||!Number.isInteger(partner)||partner<0||partner>999||typeof hs!=="string"||!/^\d{4}(\d{2})?$/.test(hs)||!["X","M"].includes(flow))return {state:"HOLD",reason:"invalid query"};
 const url=new URL("https://comtradeapi.un.org/public/v1/preview/C/A/HS");
 for(const [k,v] of Object.entries({period:year,reporterCode:reporter,partnerCode:partner,cmdCode:hs,flowCode:flow,partner2Code:0,customsCode:"C00",motCode:0,maxRecords:10}))url.searchParams.set(k,String(v));
 try{
  if(signal.aborted)return {state:"HOLD"};
  const response=await transport(url.href,{method:"GET",redirect:"error",credentials:"omit",signal,headers:{Accept:"application/json"}});
  if(!response.ok||response.redirected||!response.body)return {state:"HOLD",reason:response.status===429?"upstream rate limit":"upstream unavailable",httpStatus:response.status,retryAfter:response.headers?.get("Retry-After")?.slice(0,128)||null};
  const reader=response.body.getReader();let size=0,text="";const decoder=new TextDecoder();
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>262144)return {state:"HOLD",reason:"response too large"};text+=decoder.decode(value,{stream:true});}text+=decoder.decode();}finally{await reader.cancel().catch(()=>{});}
  const data=JSON.parse(text).data;
  if(!Array.isArray(data))return {state:"HOLD",reason:"invalid response"};
  const records=data.filter(x=>String(x.period)===String(year)&&Number(x.reporterCode)===reporter&&Number(x.partnerCode)===partner&&String(x.cmdCode)===hs&&x.flowCode===flow&&Number.isFinite(x.primaryValue)&&x.primaryValue>=0).slice(0,10).map(x=>({year,reporter,partner,hs,flow,valueUSD:x.primaryValue,netWeightKg:Number.isFinite(x.netWgt)&&x.netWgt>=0?x.netWgt:null,reported:x.isReported===true}));
  return {state:"received",records,source:url.href,companyLevel:false,outreachAllowed:false};
 }catch{return {state:"HOLD",reason:"request failed"};}
}
