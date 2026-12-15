import {preflight} from './contracts.js';

export function deferredDevice(blocks,catalog,index,env){
 if(env.android||!env.target||index<0)return null;
 const {errors,devices}=preflight(blocks,catalog,{...env,start:index,android:true});
 if(errors.length||!devices.length||devices[0]<=index+1)return null;
 return devices[0];
}

// Never add capabilities, remove a gate or change the completed prefix.
export function optionsFor(blocks,catalog,index,env,trace=[]){
 const current=catalog.get(blocks[index]?.key);
 const attempts=trace.filter(r=>r.step===index+1&&r.replan);
 if(!current||current.capabilities.length||!index||attempts.length>=2)return [];
 const seen=new Set(attempts.map(r=>r.replan.from));
 const options=[];
 for(const m of catalog.values()){
  if(m.capabilities.length||m.input!==current.input||m.output!==current.output)continue;
  if(seen.has(m.key))continue;
  const replacement={key:m.key,revision:m.sha,version:m.version};
  const proposed=blocks.map((b,i)=>i===index?replacement:b);
  if(preflight(proposed,catalog,{...env,start:index,android:true}).errors.length)continue;
  options.push({replacement,retry:m.key===current.key,signature:JSON.stringify(proposed)});
 }
 return options.sort((a,b)=>Number(b.retry)-Number(a.retry));
}

export function askPlan(panel,title,message,choices,signal){
 signal.throwIfAborted();
 panel.hidden=false;panel.replaceChildren();
 const head=document.createElement('strong'),info=document.createElement('p');
 head.textContent=title;info.textContent=message;panel.append(head,info);
 return new Promise((resolve,reject)=>{
  const cancel=()=>reject(Error('Stopped'));
  signal.addEventListener('abort',cancel,{once:true});
  for(const [label,value] of [...choices,['Decline plan',null]]){
   const button=document.createElement('button');button.type='button';
   button.className=value?'primary':'secondary';button.textContent=label;
   button.style.cssText='display:block;width:100%;margin-top:8px;white-space:normal;overflow-wrap:anywhere;height:auto';
   button.onclick=()=>resolve(value);panel.append(button);
  }
  panel.scrollIntoView({block:'nearest'});
  panel.cleanup=()=>signal.removeEventListener('abort',cancel);
 }).finally(()=>{panel.cleanup();panel.hidden=true;panel.replaceChildren()});
}

export function allowManualDrafts(verified){
 const generator=verified[1];
 return !!generator&&[3,4].every(i=>!verified[i]?.requiresSkills||Array.isArray(verified[i].requiresSkills))&&[3,4].every(i=>verified[i]&&!(verified[i].requiresSkills||[]).some(d=>d.id===generator.name&&(!d.repo||d.repo===generator.repo)));
}
