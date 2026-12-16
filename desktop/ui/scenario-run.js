import {audit} from './security-audit.js';
import {authorizeSuite} from './mission-policy.js';
import {assertionPlan,verifyReport} from './evidence.js';
export function bindRoutePlannerContext(plans,packageName){
 if(packageName!=='pl.asqo.trails')return plans;
 return plans.map(plan=>plan.map(entry=>{
  if(!/^Given .*Szlak QA.*tras/iu.test(entry.step))return entry;
  return {...entry,actions:entry.actions.map(action=>
   action.op==='visible' && action.label.trim().toLowerCase()==='szlak qa'
    ? {...action,label:'Zaplanuj wędrówkę'} : action)};
 }));
}
const pendingKey='qa-android-pending:';
const activeRuns=new Set();
export function recoveryPanel(root,bridge,onResult){
 const panel=document.createElement('section');panel.className='panel';root.after(panel);
 const pending=()=>Object.keys(localStorage).filter(key=>key.startsWith(pendingKey)&&!activeRuns.has(key.slice(pendingKey.length)));
 const message=document.createElement('p');
 function draw(){
  const keys=pending();panel.hidden=!keys.length;panel.replaceChildren();
  for(const key of keys){
   const run=JSON.parse(localStorage.getItem(key));if(!run)continue;
   const title=document.createElement('strong');title.textContent='Interrupted Android run · '+run.target;
   panel.append(title);
   for(const stop of [false,true]){
    const button=document.createElement('button');button.className='secondary';button.textContent=stop?'Request stop':'Retrieve run result';panel.append(button);
    button.onclick=async()=>{
     try{
      if(stop){run.stop=true;localStorage.setItem(key,JSON.stringify(run))}
      if(!bridge.connected())throw Error('Reconnect the original Android adapter.');
      const report=await bridge.command('scenario-result',{runId:run.id});
      if(report.runId!==run.id)throw Error('Unexpected run ID.');
      if(report.status==='running'){
       if(run.stop)await bridge.command('stop-scenarios',{runId:run.id});
       message.textContent=run.stop?'Stop requested. Retrieve the final result.':'Still running on the phone.';return;
      }
      if(!['completed','failed'].includes(report.status))throw Error('Unknown device status.');
      if(report.status==='completed')report.rows=await verifyReport(bridge,run,report,[],true);
      onResult(run,report);
      localStorage.removeItem(key);draw();
     }catch(e){message.textContent=e.message}
    };
   }
  }
  panel.append(message);
 }
 window.addEventListener('qa-recovery',draw);window.addEventListener('pageshow',draw);draw();
}
export async function runOnPhone(bridge,code,scenarios,images,signal,plans,packageName,managedReturn=false,missionId=null,guard=()=>{}){
 signal.throwIfAborted();
 scenarios=[...scenarios];
 let bound;
 try{bound=authorizeSuite(scenarios,bindRoutePlannerContext(plans,packageName))}
 catch(error){
  const reason=error.message?.includes('sensitive action')?'restricted-control':error.message?.includes('maximum 100')?'limit':'invalid-plan';
  audit('mission','scenario-plan','DENY',reason,{missionId});throw error;
 }
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(code.trimEnd()));
 const skillDigest=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
 const runId=crypto.randomUUID();
 const wait=()=>new Promise(resolve=>setTimeout(resolve,750));
 const key=pendingKey+runId;
 const cancel=()=>{
  const stopping=bridge.command('stop-scenarios',{runId}).catch(()=>{});
  try{const saved=localStorage.getItem(key);if(saved)localStorage.setItem(key,JSON.stringify({...JSON.parse(saved),stop:true}))}catch{}
  return stopping;
 };
 signal.throwIfAborted();
 signal.addEventListener('abort',cancel,{once:true});
 try {
  if(!packageName||packageName!==bridge.target.value)throw Error('Selected app changed. Start the run again.');
  if(bridge.report()?.status==='running')throw Error('Exploration is running. Open Connect → Android adapter and press Stop.');
  guard();
  const selected=await bridge.command('select-app',{packageName});
  signal.throwIfAborted();
  if(selected?.packageName!==packageName||bridge.target.value!==packageName)throw Error('Android adapter could not confirm the selected app. Select it again in Connect.');
  guard(selected);
  audit('mission','scenario-plan','ALLOW','policy',{missionId,runId});
  const checkpoint={assertions:assertionPlan(scenarios,bound),id:runId,missionId,target:packageName,build:selected.build||null,project:localStorage.getItem('qa-project-repo'),started:Date.now(),scenarios,skillDigest};
  activeRuns.add(runId);localStorage.setItem(key,JSON.stringify(checkpoint));
  try { await bridge.command('run-scenarios',{runId,scenarios,skillDigest,plans:bound,packageName,managedReturn}); }
  catch(e){
   if(e.message.includes('Unsupported Android adapter command'))throw Error('Install the updated Android adapter to run scenarios on the phone.');
   if(!/disconnected|did not respond/i.test(e.message)){localStorage.removeItem(key);throw e;}
  }
  let disconnectedAt=0;
  for(;;){
   signal.throwIfAborted();
   if(document.hidden&&!managedReturn){await wait();continue;}
   if(!bridge.connected()){
    disconnectedAt ||= Date.now();
    if(Date.now()-disconnectedAt>30000)throw Error('Reconnect Android adapter to retrieve the scenario result.');
    await wait();continue;
   }
   disconnectedAt=0;
   let report;
   try{report=await bridge.command('scenario-result',{runId});}
   catch(e){signal.throwIfAborted();if(!bridge.connected()){await wait();continue;}throw e;}
   signal.throwIfAborted();
   if(report.status==='failed'){localStorage.removeItem(key);throw Error(report.error||'Scenario execution failed.');}
   if(report.status==='completed'){
    const checked=await verifyReport(bridge,checkpoint,report,images);
    signal.throwIfAborted();
    localStorage.removeItem(key);return checked;
   }
   await wait();
  }
 } finally {activeRuns.delete(runId);window.dispatchEvent(new Event('qa-recovery'));signal.removeEventListener('abort',cancel);}
}
