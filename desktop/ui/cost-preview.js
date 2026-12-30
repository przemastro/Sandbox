import {deviceRequest} from './device-ai.js';
import {selectModel} from './model-selection.js';

// Heuristics for unknown output lengths. Prices mirror the server ledger (USD / 1M).
const profiles={
 'semantic-review':['Review criteria',520,580],
 'mission-chat':['Plan',850,430],
 'load-stories':['Analyze stories',180,140],
 'prepare-gherkin':['Draft scenarios',240,210],
 'execute-android':['Plan Android actions',830,390],
 'execution-report':['Report',230,170],
 'inspect-app':['Explore',320,55],
 'maintenance-candidate':['Propose lesson',250,350],
 'maintenance-evaluation':['Review outputs',240,420]
};
const key='qa-token-profile-v1';
export function rememberUsage(input,response){
 const usage=response?.usage;
 if(!usage||!profiles[input.task]||!Number.isSafeInteger(usage.output)||usage.output<=0||usage.output>=3000)return;
 try{
  const profile=JSON.parse(localStorage.getItem(key)||'{}');
  const name=input.task+'@'+response.routing?.attempts?.at(-1)?.model;
  profile[name]=[...(profile[name]||[]),Math.ceil(usage.output/Math.max(1,input.stories.length))].slice(-20);
  localStorage.setItem(key,JSON.stringify(profile));
 }catch{}
}
export function cost(model,input,output){
 if(model==='gpt-6.3-astra')return (8*input+40*output)/1e6;
 if(model==='gpt-5.4-mini')return (.75*input+4.5*output)/1e6;
 const factor=model==='gpt-4.1-mini'?4:20;
 return factor*(input+4*output)/1e7;
}
export function projectCost(jobs,policy,history={}){
 let low=0,high=0,peak=0,fallback=0;
 const lines=[];
 for(const job of jobs){
  const {task,skill={},records=[],repeat=1,extra=0,map}=job;
  const [label,overhead,typical]=profiles[task];
  const count=Math.max(1,records.length);
  const input={...policy,task,stories:records,skill:skill.instructions||'',skillComplexity:skill.requirements?.complexity||skill.complexity,modelCapabilities:skill.modelCapabilities??skill.requirements?.model_capabilities,routeHints:skill.routeHints??skill.routing,qaContext:skill.context,applicationMap:map};
  const route=selectModel(input,count,records.join('').length+extra);
  if(route.error)return {error:route.error};
  const bytes=new TextEncoder().encode(JSON.stringify({records,skill:input.skill,context:skill.context,map})).length+extra;
  const samples=history[task+'@'+route.model]||[];
  const output=Math.min(3000,count*(samples.length>=3?[...samples].sort((a,b)=>a-b)[Math.floor(samples.length/2)]:typical));
  if(policy.provider==='ollama'){
   lines.push({label,adaptive:false,model:route.model,repeat,count,min:0,max:0,samples:0,output});
   continue;
  }
  const adaptive=['auto','resilient'].includes(policy.mode)&&input.routeHints?.cost_tier!=='low'&&input.routeHints?.preferred_model!=='gpt-4.1'&&input.skillComplexity!=='high'&&!task.startsWith('maintenance-');
  const upper=adaptive?'gpt-4.1':route.model;
  const min=cost(adaptive?'gpt-4.1-mini':route.model,overhead+Math.ceil(bytes/4),Math.ceil(output*.5));
  const max=cost(upper,overhead+Math.ceil(bytes/2),Math.min(3000,Math.ceil(output*1.6)))*repeat;
  const hold=cost(upper,bytes+overhead*4+1024,3000);
  peak=Math.max(peak,high+max*(repeat-1)/repeat+hold);
  const backup=route.fallback||(adaptive&&policy.mode==='resilient'&&[undefined,'allow-one-step-up'].includes(input.routeHints?.fallback)?'gpt-4.1':null);
  if(backup)fallback+=cost(backup,overhead+Math.ceil(bytes/2),Math.min(3000,Math.ceil(output*1.6)))*repeat;
  low+=min;high+=max;
  lines.push({label,adaptive,model:route.model,repeat,count,min,max,samples:samples.length,output});
 }
 return {low,high,peak,lines,fallback};
}
export function compareBudget(estimate,scopes){
 const limits=scopes.filter(s=>s.limit!==null).map(s=>({name:s.name,left:Math.max(0,s.limit-s.spent)})).sort((a,b)=>a.left-b.left);
 const tight=limits[0];
 const risk=!tight||!estimate.lines.length?'none':tight.left<estimate.low?'short':tight.left<estimate.high?'range':tight.left<estimate.peak?'hold':tight.left<estimate.high+estimate.fallback?'fallback':'none';
 return {risk,tight,spent:scopes.find(s=>s.name==='mission')?.spent||0};
}
export function chatJobs(steps,stories,features){
 const jobs=[];let drafted=false;
 for(const s of steps){
  if(s.isolated)continue;
  if(s.inspect)jobs.push({task:'inspect-app',skill:s.skill,repeat:6,extra:2400});
  else if(s.index===1){jobs.push({task:'prepare-gherkin',skill:s.skill,records:stories});drafted=true}
  else if(s.index===3)jobs.push({task:'execute-android',skill:s.skill,records:drafted?stories:features,extra:drafted?stories.length*500:0});
 }
 return jobs;
}
const money=n=>n?'$'+n.toFixed(5):'$0';
const range=(a,b)=>money(a)+(a===b?'':' – '+money(b));
const cache=new Map();
export function invalidateEstimate(){cache.clear()}
async function balance(id){
 const mission=id||'preview',entry=cache.get(mission);
 if(entry&&Date.now()-entry.time<5000)return entry.request;
 const request=deviceRequest('/api/budget?mission='+encodeURIComponent(mission),{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6000)}).then(async r=>{
  const data=await r.json();if(!r.ok||!Array.isArray(data.scopes))throw Error('Budget unavailable');return data.scopes;
 });
 if(cache.size>15)cache.clear();
 cache.set(mission,{time:Date.now(),request});return request;
}
export function costPanel(host,jobs,id,caption='Remaining AI cost'){
 const field=name=>document.getElementById(name)?.value;
 let history={};try{history=JSON.parse(localStorage.getItem(key)||'{}')||{}}catch{}
 const estimate=projectCost(jobs,{provider:field('model-engine')||'openai',mode:field('model-route')||'auto',model:field('model-id')},history);
 const heading=document.createElement('strong'),status=document.createElement('p'),details=document.createElement('details'),summary=document.createElement('summary');
 const expanded=host.querySelector?.('details')?.open;
 host.className='qa-cost';host.replaceChildren(details);
 details.open=!!expanded;
 summary.append(heading);details.append(summary,status);
 heading.textContent=estimate.error||caption+' · '+range(estimate.low,estimate.high);
 if(estimate.error){host.replaceChildren(heading);return;}
 summary.title=caption;
 const line=t=>{const p=document.createElement('p');p.textContent=t;details.append(p)};
 for(const part of estimate.lines)line(part.label+' · '+(part.adaptive?'GPT-4.1 mini or GPT-4.1 · baseline '+part.model:part.model)+' · '+(part.repeat>1?'1–'+part.repeat+' calls':part.count+' input(s)')+' · '+range(part.min,part.max)+' · ~'+part.output+' output tokens/call'+(part.samples>=3?' based on '+part.samples+' recent samples':' (assumed)'));
 if(!jobs.length)line('Local steps have no additional model charge.');
 else{
  if(estimate.lines.some(p=>p.adaptive))line('Range includes both models. The server checks recent skill results before sending. See Model routing in run history for the final choice.');
  line('USD estimate, not a cap. Assumes 2–4 input bytes/token, task overhead and variable outputs. No cache discount. Context and routing can change.');
  line('Approximate funds needed including temporary holds · '+money(estimate.peak));
  if(estimate.fallback)line('Optional upgrades could add about '+money(estimate.fallback)+'.');
 }
 status.textContent='Checking remaining budget…';
 balance(id).then(scopes=>{
  const {tight,risk,spent}=compareBudget(estimate,scopes);
  status.textContent=(spent?'Mission spend incl. holds '+money(spent)+' · ':'')+(tight?'Available '+money(tight.left)+' ('+tight.name+')':'No limit set');
  if(risk!=='none'){
   status.textContent+=' · '+({short:'Likely over budget',range:'May exceed limit',hold:'Reservation may exceed limit',fallback:'Fallback may exceed limit'})[risk];
   status.className='cost-warning';if(details.parentNode===host)host.append(status);
  }
 }).catch(()=>{if(details.parentNode===host)host.append(status);status.textContent='Live budget unavailable · estimate only'});
 return estimate;
}
