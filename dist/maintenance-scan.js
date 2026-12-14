// One local pass. Never infer a skill defect from a failed application assertion.
export function scanRevisions(runs){
 const groups=new Map();
 for(const run of runs.slice(0,50)){
  const counted=new Set();
  for(const step of run.steps){
   if(!step.error||!step.name||!step.repo||!step.revision)continue;
   const key=JSON.stringify([run.target,run.build,step.repo,step.name,step.revision]);
   if(counted.has(key))continue;
   counted.add(key);
   const item=groups.get(key)||{...step,target:run.target,build:run.build,count:0};
   item.count++;groups.set(key,item);
  }
 }
 return [...groups.values()].filter(x=>x.count>=2).sort((a,b)=>b.count-a.count).slice(0,5);
}
if(typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope){
 self.onmessage=({data})=>self.postMessage(scanRevisions(data));
}
