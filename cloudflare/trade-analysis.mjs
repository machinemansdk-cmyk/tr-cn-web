// Compare like-for-like aggregate observations; missing data is never zero.
export function compareTrade(previous,current){
 const valid=r=>r&&Number.isInteger(r.year)&&Number.isFinite(r.valueUSD)&&r.valueUSD>=0;
 if(!valid(previous)||!valid(current)||current.year!==previous.year+1||["reporter","partner","hs","flow"].some(k=>previous[k]!==current[k]))return {state:"HOLD",reason:"missing or incomparable records"};
 const unitValue=r=>Number.isFinite(r.netWeightKg)&&r.netWeightKg>0?r.valueUSD/r.netWeightKg:null;
 return {state:"received",previousYear:previous.year,currentYear:current.year,previousUSD:previous.valueUSD,currentUSD:current.valueUSD,changeUSD:current.valueUSD-previous.valueUSD,growthPercent:previous.valueUSD>0?(current.valueUSD/previous.valueUSD-1)*100:null,unitValueUSDPerKg:unitValue(current),previousUnitValueUSDPerKg:unitValue(previous),reported:previous.reported===true&&current.reported===true,companyLevel:false,outreachAllowed:false};
}
