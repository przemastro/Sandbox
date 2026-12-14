export const DEFAULT_LIMIT=6;
export const mapLimit=value=>[6,12,18].includes(value)?value:DEFAULT_LIMIT;
export function coverageTracker(report){
 const seen=new Set(),available=new Set(),used=new Set();
 const limit=mapLimit(report.limit);
 let repeated=0;
 const metrics=report.coverage={limit,unique:0,controls:0,tried:0,reason:'In progress',partial:true};
 return {
  observe(screen,controls){
   const key=JSON.stringify([screen.window,screen.nodes.map(n=>[n.text||n.description,!!n.clickable])]);
   repeated=seen.has(key)?repeated+1:0;seen.add(key);
   const id=n=>JSON.stringify([key,n.id,n.text||n.description]);
   for(const n of controls)available.add(id(n));
   metrics.unique=seen.size;metrics.controls=available.size;
   const choices=controls.filter(n=>!used.has(id(n))).map(n=>({id:n.id,label:n.text||n.description}));
   return {choices,reason:repeated>=3?'No new screen in 3 observations':report.screens.length>=limit?'Observation limit reached':null,
    tapped(node){used.add(id(node));metrics.tried=used.size}};
  },
  finish(reason,partial=true){metrics.reason=reason;metrics.partial=partial}
 };
}
export function coverageText(m){
 return m.unique+' distinct views · '+m.tried+' / '+m.controls+' observed controls tapped · '+m.reason;
}
