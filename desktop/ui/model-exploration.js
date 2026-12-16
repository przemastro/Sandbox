import {restricted} from './mission-policy.js';
import {coverageTracker,mapLimit} from './coverage.js';
import {missionSteps} from './mission-engine.js';
export async function exploreScreens(bridge, report, decide, signal, update,guard=()=>{}) {
 const target=report.packageName;
 const check=()=>{
  guard();
  signal.throwIfAborted();
  if(!bridge.connected()||bridge.target.value!==target)throw Error('Target or connection changed.');
 };
 const send=explorationContract(bridge,target,signal,mapLimit(report.limit));
 async function observe(){
  check();
  const view=await send('inspect');
  check();
  if(view.packageName!==target)throw Error('Selected application is no longer in the foreground.');
  const readable=view.nodes.filter(n=>!n.editable && n.bounds?.length===4);
  const nodes=readable.map(n=>{
   if(n.text||n.description||!n.clickable)return n;
   const labels=readable.filter(child=>child.id.startsWith(n.id+'.')).map(child=>child.text||child.description).filter(Boolean);
   return {...n,description:[...new Set(labels)].join(' · ')};
  }).filter(n=>n.text||n.description);
  const controls=nodes.filter(n=>!restricted(n.text)&&!restricted(n.description)&&n.enabled&&n.clickable&&n.bounds[0]>=view.originX&&n.bounds[1]>=view.originY&&n.bounds[2]<=view.originX+view.width&&n.bounds[3]<=view.originY+view.height);
  return {view,nodes,controls};
 }
 check();
 const selected=await send('select-app',{packageName:target});
 guard(selected);
 check();
 const prepare=()=>send('prepare-scenario-app',{packageName:target});
 try{await prepare()}catch(error){
  if(!error.message.includes('did not respond to prepare-scenario-app'))throw error;
  check();
  try{await prepare()}catch(retryError){
   if(!retryError.message.includes('did not respond to prepare-scenario-app'))throw retryError;
   throw Error('Android adapter did not confirm app readiness after two attempts. Open the selected app on the phone and check the Bridge connection and accessibility service.');
  }
 }
 const tracker=coverageTracker(report);
 for(const [index] of missionSteps(Array.from({length:mapLimit(report.limit)}),signal)){
  const {view,nodes,controls}=await observe();
  const screen={screenNumber:index+1,window:view.window||target,nodes};
  try{
   const capture=await send('screen');
   if(capture.packageName===target&&capture.window===view.window)screen.screenshot=capture.screenshot;
  }catch{signal.throwIfAborted()}
  check();report.screens.push(screen);
  const visit=tracker.observe(screen,controls),choices=visit.choices;
  if(visit.reason)tracker.finish(visit.reason);
  await update();check();if(visit.reason)break;
  const action=await decide({labels:nodes.map(n=>n.text||n.description),choices:structuredClone(choices),previous:structuredClone(report.steps)});
  check();
  if(action==='stop'){tracker.finish('Inspector stopped · safe navigation boundary',false);report.steps.push({screen:index+1,action});break}
  const current=await observe();
  if(current.view.window!==view.window)throw Error('Application window changed during planning.');
  if(action==='scroll')await send('scroll',{direction:'down'});
  else if(action==='back'&&index>0)await send('back');
  else{
   const n=current.controls.find(n=>action==='tap '+n.id);
   const expected=choices.find(choice=>action==='tap '+choice.id);
   if(!expected)throw Error('Model selected an unavailable control.');
   if(!n||current.controls.filter(c=>c.id===n.id).length!==1||expected.label!==(n.text||n.description)){
    report.steps.push({screen:index+1,action:'reobserve',label:expected.label,reason:'Control changed before tap; no tap sent.'});
    await update();
    continue;
   }
   const [l,t,r,b]=n.bounds;
   if(!n.bounds.every(Number.isFinite)||l>=r||t>=b)throw Error('Mission policy: invalid control bounds.');
   check();
   await send('tap',{x:(l+r)/2-current.view.originX,y:(t+b)/2-current.view.originY});visit.tapped(n);
  }
  report.steps.push({screen:index+1,action,label:choices.find(n=>action==='tap '+n.id)?.label});
  await new Promise(resolve=>setTimeout(resolve,650));
 }
 check();
 report.status='completed';
 return report;
}

// Bind allowed actions and target once, independent of subsequent AI responses.
export function explorationContract(bridge,target,signal,limit){
 let remaining=mapLimit(limit);
 return (op,fields={})=>{
  signal.throwIfAborted();
  if(!target||!bridge.connected()||bridge.target.value!==target)throw Error('Target or connection changed.');
  if(['select-app','prepare-scenario-app'].includes(op)){
   if(fields.packageName!==target)throw Error('Mission policy: wrong application.');
  }else if(['tap','back','scroll'].includes(op)){
   if(remaining<=0)throw Error('Mission policy: navigation limit reached.');
   remaining--;
  }else if(!['inspect','screen'].includes(op))throw Error('Mission policy: outside exploration scope.');
  return bridge.command(op,fields);
 };
}
