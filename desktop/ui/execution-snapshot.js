const list=v=>Array.isArray(v)?v:[];
const str=v=>typeof v==='string'&&v.trim()?v:null;
const number=v=>Number.isFinite(v)?v:null;
const ref=s=>({repo:str(s?.repo),revision:str(s?.revision),version:str(s?.version)});
export function capture(run,id,legacy=false){
 const c=run.context||{},w=c.workflow||{};
 const steps=list(c.steps).filter(Boolean);
 const documents=new Map();
 function add(doc){
  if(!str(doc?.path))return;
  const item={repo:str(doc.repo),path:str(doc.path),revision:str(doc.revision),status:str(doc.status)};
  documents.set(JSON.stringify(item),item);
 }
 list(c.evidence?.qaSources).forEach(add);
 for(const step of steps){
  list(step.qaContext?.documents).forEach(add);
  for(const path of list(step.qaContext?.lessons))add({repo:step.repo,path,revision:step.revision,status:'lesson'});
 }
 return {schema:1,id,legacy,start:number(run.start),mission:str(run.name),status:str(run.status),
  project:str(c.project)||str(c.applicationRepository),target:str(c.target),build:str(c.build),
  inputRevision:str(c.inputRevision),workflow:{id:str(w.id),...ref(w),revision:str(w.revision)||str(c.workflowRevision),modified:!!w.modified},
  models:list(run.models).map(str).filter(Boolean),
  routing:list(run.routes).map(r=>({task:str(r?.task),mode:str(r?.mode),actual:str(r?.actual)})),
  plan:list(c.plan).map(b=>({key:str(b?.key),repo:str(b?.repo),version:str(b?.version),revision:str(b?.revision)})),
  attempts:list(run.routes).flatMap(r=>list(r?.attempts).map(a=>str(a?.model)).filter(Boolean)),
  documents:[...documents.values()],approval:str(c.decision),
  steps:steps.map(s=>({name:str(s.name),...ref(s),model:str(s.model),state:str(s.state),decision:str(s.decision),
   untilStep:Number.isInteger(s.untilStep)?s.untilStep:null,
   replan:s.replan?{from:str(s.replan.from),to:str(s.replan.to)}:null})),
  usage:{input:number(run.input),output:number(run.output),usd:number(run.usd)}};
}
export function comparable(a,b){
 return !!a.start&&!!b.start&&a.start>b.start&&a.mission===b.mission&&a.target===b.target&&a.project===b.project&&
  !!(a.target||a.project)&&a.workflow.id===b.workflow.id&&a.workflow.repo===b.workflow.repo;
}
const join=xs=>xs.filter(Boolean).join(' · ');
const source=s=>join([s.repo,s.version&&'v'+s.version,s.revision]);
export function fields(s){
 const rows=new Map([
  ['Mission',s.mission],['Project',s.project],['Target',s.target],['Build',s.build],['Input revision',s.inputRevision],
  ['Workflow',join([s.workflow.id,source(s.workflow),s.workflow.modified&&'Edited'])],
  ['Models',s.models.join(', ')],['Routing attempts',s.attempts.join(' → ')],
  ['Approval',s.approval],['Outcome',s.status],['Input tokens',s.usage.input?.toString()],['Output tokens',s.usage.output?.toString()],['Estimated USD',s.usage.usd?.toFixed(6)]]);
 s.routing.forEach((v,i)=>rows.set('Model call '+(i+1),join([v.task,v.mode,v.actual])));
 if(s.plan.length)rows.set('Planned steps',s.plan.map(b=>join([b.key,b.version,b.revision])).join(' → '));
 s.steps.forEach((v,i)=>rows.set('Step '+(i+1),join([v.name,source(v),v.model,v.state,v.decision,v.untilStep&&'through '+v.untilStep,v.replan&&v.replan.from+' → '+v.replan.to])));
 s.documents.map(d=>join([d.repo,d.path,d.revision,d.status])).sort().forEach((v,i)=>rows.set('QA source '+(i+1),v));
 return rows;
}
export function changes(a,b){
 const now=fields(a),before=fields(b);
 return [...new Set([...now.keys(),...before.keys()])].filter(k=>(now.get(k)||null)!==(before.get(k)||null))
  .map(k=>[k,before.get(k)||'—',now.get(k)||'—']);
}
export function snapshotPanel(current,previous){
 const panel=document.createElement('details');
 panel.className='execution-snapshot';panel.dataset.group='snapshot-'+current.id;
 function line(tag,value){
  const node=document.createElement(tag);node.textContent=value;panel.append(node);return node;
 }
 const diff=previous?changes(current,previous):[];
 line('summary','Mission Execution Snapshot'+(current.legacy?' · partial':'')+(previous?' · '+diff.length+(diff.length===1?' change':' changes'):''));
 line('small','Run '+current.id+' · Missing or inapplicable values appear as —');
 if(previous){
  line('strong','Compared with '+new Date(previous.start).toLocaleString('en-GB'));
  if(!diff.length)line('div','No differences in recorded fields.');
  for(const [key,old,value] of diff){
   const box=line('div','');box.className='snapshot-change';
   for(const [tag,text] of [['strong',key],['small','Before · '+old],['span','Now · '+value]]){
    const part=document.createElement(tag);part.textContent=text;box.append(part);
   }
  }
 }else line('div','No earlier matching mission, project and target.');
 line('strong','Recorded configuration');
 for(const [key,value] of fields(current)){
  const group=line('div','');const label=document.createElement('small');label.textContent=key;
  group.append(label,value||'—');
 }
 const download=line('button','Export snapshot JSON');download.type='button';download.className='secondary';
 download.onclick=()=>{
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([JSON.stringify(current,null,2)],{type:'application/json'}));
  link.download='mission-'+current.id+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
 };
 return panel;
}
