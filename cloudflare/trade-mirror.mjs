export function compareMirror(exportRecord,importRecord){
 const a=exportRecord,b=importRecord;
 if(!a||!b||a.flow!=="X"||b.flow!=="M"||a.year!==b.year||a.hs!==b.hs||a.reporter!==b.partner||a.partner!==b.reporter||a.partner===0||a.reporter===0)return {state:"incomparable"};
 if(![a.valueUSD,b.valueUSD,a.netWeightKg,b.netWeightKg].every(x=>typeof x==="number"&&Number.isFinite(x)&&x>=0))return {state:"incomparable"};
 const ratio=(x,y)=>y>0?x/y:null;
 const valueRatio=ratio(b.valueUSD,a.valueUSD),weightRatio=ratio(b.netWeightKg,a.netWeightKg);
 const discrepancy=valueRatio===null||weightRatio===null||valueRatio>1.25||valueRatio<0.8||weightRatio>1.25||weightRatio<0.8;
 return {state:"received",year:a.year,hs:a.hs,exportRecord:a,importRecord:b,valueRatio,weightRatio,exportUnitUSDPerTonne:ratio(a.valueUSD*1000,a.netWeightKg),importUnitUSDPerTonne:ratio(b.valueUSD*1000,b.netWeightKg),discrepancy,thresholdRatio:[0.8,1.25],bothReported:a.reported===true&&b.reported===true,requiresReconciliation:discrepancy||a.reported!==true||b.reported!==true,companyLevel:false,outreachAllowed:false};
}
