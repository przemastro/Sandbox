import {githubRequest} from './network-policy.js';
import {resultView} from './result-view.js';

import {historyLabel} from './run-display.js';
import {coverageText} from './coverage.js';
import {replayPanel} from './replay.js';
import {capture,comparable,snapshotPanel} from './execution-snapshot.js';
import {storedMap,showMap,exportMapPDF} from './application-map.js';
import {applicationRepo,projectToken,validRepo} from './source-config.js';
import {reviewControls} from './history-review.js';
import {iconButton} from './ui-icons.js';
const prefix='qa-run-history:';
// A newly opened desktop session has no live Android exploration from a previous window.
if(globalThis.window?.desktopHost){
 try{
  for(const key of Object.keys(localStorage).filter(k=>k.startsWith(prefix))){
   try{
    const row=JSON.parse(localStorage.getItem(key))
    if(row.name==='Map Application'&&row.status==='Running'&&row.context?.reason==='Interrupted'){
     row.status='Stopped'
     if(row.snapshot)row.snapshot.status='Stopped'
     localStorage.setItem(key,JSON.stringify(row))
    }
   }catch{}
  }
 }catch{}
}
export function confirmDeletion(title, description, onDelete){
 const dialog=document.getElementById('delete-confirm');
 if(dialog.open)return;
 dialog.querySelector('h2').textContent=title;
 dialog.querySelector('p').textContent=description;
 dialog.returnValue='cancel';
 dialog.addEventListener('close',()=>{
  if(dialog.returnValue==='delete')onDelete();
 },{once:true});
 dialog.showModal();
}
const pendingWrites=new Map();
async function archive(key){
 if(pendingWrites.has(key))return;
 pendingWrites.set(key,true);
 let last='';
 try{
  while(true){
   const record=JSON.parse(localStorage.getItem(key));
   if(!record)return;
   const {archiveStatus,review,skillReviews,replay,...data}=record;
   const repo=data.context?.project||data.context?.applicationRepository;
   const token=validRepo(repo)&&projectToken(repo);
   if(!token)return;
   const body=JSON.stringify(data,null,2);
   if(body===last)return;
   last=body;
   const id=key.slice(prefix.length);
   const url='https://api.github.com/repos/'+repo+'/contents/qa/runs/'+encodeURIComponent(id)+'.json';
   const request={};
   const before=await githubRequest(repo,token,url,request);
   if(!before.ok&&before.status!==404)throw Error('GitHub HTTP '+before.status);
   const sha=before.ok?(await before.json()).sha:undefined;
   const content=btoa(Array.from(new TextEncoder().encode(body),b=>String.fromCharCode(b)).join(''));
   const res=await githubRequest(repo,token,url,{...request,method:'PUT',body:JSON.stringify({message:'Record QA run '+id,content,sha})});
   if(!res.ok)throw Error('GitHub HTTP '+res.status);
   const current=JSON.parse(localStorage.getItem(key));
   if(!current)return;
   const {archiveStatus:_,review:r,skillReviews:sr,replay:localReplay,...rest}=current;
   if(JSON.stringify(rest,null,2)!==body)continue;
   current.archiveStatus='Saved to '+repo+'/qa/runs';localStorage.setItem(key,JSON.stringify(current));return;
  }
 }catch(e){
  const current=JSON.parse(localStorage.getItem(key));
  if(current){current.archiveStatus='Pending · '+e.message;localStorage.setItem(key,JSON.stringify(current))}
 }finally{pendingWrites.delete(key);renderRuns()}
}
function outcomes(row){
 const data=row.context;
 const rows=Array.isArray(data?.evidence)?data.evidence:(Array.isArray(data?.steps)?data.steps:[]).flatMap(s=>Array.isArray(s?.evidence)?s.evidence:[]);
 return rows.filter(r=>['Pass','Fail','Inconclusive'].includes(r?.result));
}
function metrics(rows){
 const groups=new Map();
 for(const row of rows){
  const flow=row.name.split(' · ')[0],model=row.models.join(', ')||(row.requested?'Unknown model':'No model');
  const key=flow+' / '+model;
  const g=groups.get(key)||{runs:0,failed:0,ms:0,timed:0,input:0,output:0,usage:0,pass:0,fail:0,uncertain:0,observations:0,calls:0};
  g.runs++;g.calls+=row.requested||0;
  if(/^failed$/i.test(row.status))g.failed++;
  if(row.elapsed!=null){g.ms+=row.elapsed;g.timed++}
  if(row.input!=null&&row.output!=null){g.input+=row.input;g.output+=row.output;g.usage++}
  const evidence=row.context?.evidence;
  for(const e of outcomes(row)){if(e.result==='Inconclusive')g.uncertain++;if(e.result==='Pass')g.pass++;if(e.result==='Fail')g.fail++}
  g.observations+=evidence?.observations||0;groups.set(key,g);
 }
 const values=[...groups.values()];
 const sum=k=>values.reduce((n,g)=>n+g[k],0);
 const fmt=n=>n.toLocaleString('en-GB');
 const node=(tag,text,cls)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!=null)el.textContent=text;return el};
 const dashboard=node('div',null,'qa-dashboard');
 if(!rows.length){dashboard.append(node('p','Metrics will appear after a recorded run.'));return dashboard}
 const cards=node('div',null,'qa-kpis');
 const duration=g=>g.timed?(g.ms/g.timed/1000).toLocaleString('en-GB',{maximumFractionDigits:1})+' s':'—';
 const priced=rows.filter(r=>Number.isFinite(r.usd));
 for(const [caption,value] of [['Recorded runs',fmt(rows.length)],['Average duration',duration({ms:sum('ms'),timed:sum('timed')})],['Model calls',fmt(sum('calls'))],['Known estimated cost',priced.length?'$'+priced.reduce((n,r)=>n+r.usd,0).toFixed(4):'—']]){
  const card=node('div');card.append(node('small',caption),node('strong',value));cards.append(card);
 }
 dashboard.append(cards);
 const charts=node('div',null,'qa-charts');
 function donut(title,labels,counts,colors,note){
  const panel=node('section',null,'qa-chart'),ring=node('div',null,'qa-ring'),legend=node('ul');
  const total=counts.reduce((a,b)=>a+b,0);let degrees=0;
  const stops=counts.map((v,i)=>{const start=degrees;degrees+=total?v/total*360:0;return colors[i]+' '+start+'deg '+degrees+'deg'});
  if(total)ring.style.background='conic-gradient('+stops.join(',')+')';
  ring.setAttribute('aria-hidden','true');ring.append(node('strong',fmt(total)));
  labels.forEach((label,i)=>{const li=node('li'),dot=node('i');dot.style.background=colors[i];li.append(dot,node('span',label),node('b',fmt(counts[i])));legend.append(li)});
  const body=node('div',null,'qa-chart-body');body.append(ring,legend);panel.append(node('h3',title),body,node('small',note));charts.append(panel);
 }
 donut('Scenario results',['Passed','Failed','Inconclusive'],[sum('pass'),sum('fail'),sum('uncertain')],['#37ab91','#e47369','#f2bc62'],'Recorded scenario verdicts');
 donut('Model tokens',['Input','Output'],[sum('input'),sum('output')],['#659cef','#c08cec'],'Input/output recorded for '+sum('usage')+' of '+rows.length+' runs');
 dashboard.append(charts,node('h3','By workflow and model'));
 const list=node('div',null,'qa-groups');
 for(const [label,g] of groups){
  const card=node('article'),dl=node('dl');
  card.append(node('h4',label));
  for(const [k,v] of [['Runs',fmt(g.runs)],['Failed runs',fmt(g.failed)],['Avg duration',duration(g)],['Calls',fmt(g.calls)],['Input / output',g.usage?fmt(g.input)+' / '+fmt(g.output):'—'],['Pass / fail / inconclusive',fmt(g.pass)+' / '+fmt(g.fail)+' / '+fmt(g.uncertain)],['Screen observations',fmt(g.observations)]]){
   const cell=node('div');cell.append(node('dt',k),node('dd',v));dl.append(cell);
  }
  card.append(dl);list.append(card);
 }
 dashboard.append(list);return dashboard;
}
export function saveRun(id, name, start, elapsed, status, calls=[],context){
 const replay=context?.localReplay;if(replay){context={...context};delete context.localReplay}
 const models=[...new Set(calls.map(c=>c.model).filter(Boolean))];
 let tokens=0, usd=0;
 for(const {model,usage} of calls){
  if(!usage){tokens=null;usd=null;continue}
  if(tokens!==null)tokens+=usage.total;
  const rates=/^gpt-5\.4-mini(?:-\d{4}-\d{2}-\d{2})?$/.test(model)?[.75,.075,4.5]:/^gpt-4\.1-mini(?:-2025-04-14)?$/.test(model)?[.4,.1,1.6]:
   /^gpt-4\.1(?:-2025-04-14)?$/.test(model)?[2,.5,8]:null;
  if(!rates){usd=null;continue}
  const cached=usage.cached||0;
  if(usd!==null)usd+=((usage.input-cached)*rates[0]+cached*rates[1]+usage.output*rates[2])/1e6;
 }
 const measured=calls.every(c=>c.usage);
 const entry={routes:calls.map(c=>c.routing).filter(Boolean),input:measured?calls.reduce((n,c)=>n+c.usage.input,0):null,output:measured?calls.reduce((n,c)=>n+c.usage.output,0):null,name,start,elapsed,status,models,tokens,usd,requested:calls.length,context:context&&{build:context.target?sessionStorage.getItem('qa-installed-build:'+context.target):null,...context,applicationRepository:applicationRepo(context.target),project:Object.hasOwn(context,'project')?context.project:localStorage.getItem('qa-project-repo')||null}};
 try{const old=JSON.parse(localStorage.getItem(prefix+id));entry.snapshot=capture(entry,id);if(replay)entry.replay=replay;
 if(old?.snapshot?.start===start&&old?.snapshot){
  for(const key of ['project','target','build'])entry.snapshot[key]=old.snapshot[key]??entry.snapshot[key];
 }
 if(old?.skillReviews&&JSON.stringify(old.context)===JSON.stringify(entry.context)&&old.status===status)entry.skillReviews=old.skillReviews;if(old?.review&&JSON.stringify(old.context)===JSON.stringify(entry.context)&&old.status===status)entry.review=old.review;localStorage.setItem(prefix+id,JSON.stringify(entry));renderRuns()}
 catch{document.getElementById('run-stats').textContent='Local history storage unavailable.'}
}
export function renderRuns(){
 const list=document.getElementById('run-list'),stats=document.getElementById('run-stats');
 const runs=[];
 try{for(const key of Object.keys(localStorage).filter(k=>k.startsWith(prefix))){
  try{const row=JSON.parse(localStorage.getItem(key));if(row&&Array.isArray(row.models))runs.push({...row,key})}catch{}
 }}catch{stats.textContent='Local history storage unavailable.';return}
 const openGroups=new Set([...list.querySelectorAll('details[data-group][open]')].map(e=>e.dataset.group));
 const expanded=new Set([...list.querySelectorAll("details[open]")].map(row=>row.dataset.key));
 const clear=document.getElementById("clear-runs");
 clear.disabled=!runs.length;
 clear.onclick=()=>{
  confirmDeletion('Clear run history?', 'Delete all recorded runs on this device?',()=>{
   for(const key of Object.keys(localStorage).filter(k=>k.startsWith(prefix)))localStorage.removeItem(key);
   renderRuns();
  });
 };
 document.getElementById('testing-usage').replaceChildren(metrics(runs));
 runs.sort((a,b)=>b.start-a.start);
 const scan=document.createElement('button'),notice=document.createElement('p');
 scan.className='secondary';scan.textContent='Scan for recurring skill errors';scan.disabled=!runs.length;
 notice.setAttribute('role','status');
 scan.onclick=()=>{
  scan.disabled=true;notice.textContent='Checking up to 50 recent runs on this device…';
  let worker,timer;
  const finish=text=>{clearTimeout(timer);worker?.terminate();scan.disabled=false;notice.textContent=text};
  try{
   worker=new Worker(new URL('./maintenance-scan.js',import.meta.url),{type:'module'});
   timer=setTimeout(()=>finish('Scan timed out.'),5000);
   worker.onerror=()=>finish('Local scan unavailable.');
   worker.onmessage=({data})=>finish(data.length?'Review these revisions with a passing control before changing a skill. '+data.map(s=>s.repo+' / '+s.name+' @ '+String(s.revision).slice(0,8)+' · '+(s.target||'no target')+' · '+(s.build||'unknown build')+' · '+s.count+' runs').join(' | '):'No repeated step errors with a recorded revision in the last '+Math.min(50,runs.length)+' runs.');
   worker.postMessage(runs.slice(0,50).map(({context:c})=>({target:c?.target,build:c?.build,steps:(Array.isArray(c?.steps)?c.steps:[]).filter(s=>s?.error).map(s=>({repo:s.repo,name:s.name,revision:s.revision,error:true}))})));
  }catch{finish('Local scan unavailable.')}
 };
 document.getElementById('testing-usage').append(scan,notice);
 for(const r of runs){
  r.snapshot??=capture(r,r.key.slice(prefix.length),true);
  const c=r.context?.evidence?.coverage;
  if(r.name==='Map Application'&&c?.partial&&!r.context.error&&r.status==='Inconclusive'&&c.reason==='Observation limit reached')r.status='completed';
  if(r.name==='Map Application'&&r.status==='completed'&&c?.partial)r.snapshot={...r.snapshot,status:'Completed · Partial coverage'};
 }
 list.replaceChildren();
 const columns=document.createElement('div')
 columns.className='run-columns'
 for(const field of ['Time','Mission','Status','Duration','Model','Tokens','Cost']){
  const cell=document.createElement('span')
  cell.textContent=field
  columns.append(cell)
 }
 list.append(columns)
 const duration=ms=>ms==null?'Unavailable':(ms/1000).toLocaleString('en-GB',{maximumFractionDigits:1})+' s';
 const money=n=>n==null?'Unavailable':'$'+n.toFixed(6);
 const measured=runs.filter(r=>r.elapsed!=null);
 const total=(field)=>runs.reduce((sum,r)=>sum+(r[field]||0),0);
 stats.replaceChildren()
 stats.className='history-metrics'
 for(const [title,value] of [['Recorded runs',runs.length],['Average duration',duration(measured.length?total('elapsed')/measured.length:null)],['Known tokens',total('tokens').toLocaleString('en-GB')],['Estimated cost',money(total('usd'))]]){
  const tile=document.createElement('span'),number=document.createElement('strong')
  number.textContent=value
  tile.append(title,number)
  stats.append(tile)
 }
 for(const r of runs){
  const row=document.createElement('details'),title=document.createElement('summary'),meta=document.createElement('p');
  row.dataset.key=r.key;row.open=expanded.has(r.key);
  const wrapper=document.createElement('div'),name=document.createElement('strong'),stamp=document.createElement('small');
  wrapper.className='history-entry';name.textContent=r.name;name.title=r.name;
  stamp.textContent=(r.start?new Date(r.start).toLocaleString('en-GB'):'Start time unavailable');
  const result=document.createElement('span');result.className='wf-state';const label=historyLabel(r);result.textContent=label;
  if(label==='Partial Coverage')result.title='Completed · Partial coverage';
  title.append(stamp,name,result)
  for(const v of [duration(r.elapsed),r.models.join(', ')||'—',r.tokens?.toLocaleString('en-GB')??'—',money(r.usd)]){
   const cell=document.createElement('span')
   cell.textContent=v
   cell.title=v
   title.append(cell)
  }
  for(const [label,value] of [['Duration',duration(r.elapsed)],['Models',r.models.join(', ')||(r.requested?'Unavailable':'None')],['Tokens',r.tokens?.toLocaleString('en-GB')??'Unavailable'],['Estimated cost',money(r.usd)]]){
   const metric=document.createElement('span'),caption=document.createElement('small');
   caption.textContent=label;metric.append(caption,value);meta.append(metric);
  }
  const remove=document.createElement('button');
  remove.type='button';remove.className='secondary';remove.classList.add('wf-icon');iconButton(remove,'trash','Delete run · '+r.name);
  remove.append('Delete run');remove.classList.remove('wf-icon');remove.classList.add('delete-run');
  remove.onclick=()=>{
   const started=new Date(r.start).toLocaleString('en-GB');
   confirmDeletion('Delete run?',r.name+' · '+started,()=>{
    localStorage.removeItem(r.key);
    renderRuns();
   });
  };
  const sync=document.createElement('div'),state=document.createElement('strong'),destination=document.createElement('small');
  sync.className='run-archive';sync.setAttribute('role','status');
  const repo=r.context?.project||r.context?.applicationRepository,saved=r.archiveStatus?.startsWith('Saved to ');
  state.textContent=saved?'Run report saved':pendingWrites.has(r.key)?'Saving run report…':'Run report on this device';
  destination.textContent=saved?r.archiveStatus.slice(9):repo?repo+'/qa/runs':'No application repository linked';
  sync.append(state,destination);
  if(!saved&&repo){
   if(projectToken(repo)){
    const action=document.createElement('button');action.className='secondary';action.textContent='Send report to GitHub';action.disabled=pendingWrites.has(r.key);
    action.onclick=()=>{if(!confirm('Upload run details and evidence to '+repo+'?'))return;action.disabled=true;state.textContent='Saving run report…';void archive(r.key)};sync.append(action);
   }else destination.append(' · Connect write access to save');
   if(r.archiveStatus){const error=document.createElement('small');error.textContent=r.archiveStatus;sync.append(error)}
  }
  row.append(title,meta,comparison(r.snapshot,runs.map(p=>p.snapshot).filter(p=>comparable(r.snapshot,p))),reviewControls(r,renderRuns));
  wrapper.dataset.status=label;
  wrapper.dataset.search=[r.name,r.context?.target,r.context?.build,r.context?.project,...r.models,r.status,label].join(' ').toLowerCase();
  wrapper.dataset.tone=label==='Partial Coverage'?'partial':/^completed$/i.test(r.status)?'good':/^(failed|blocked)$/i.test(r.status)?'bad':'other';
  if(r.replay?.blocks?.length&&r.name==='Custom workflow')row.append(replayPanel(r));
  const verified=outcomes(r);
  if(verified.length){
   const evidence=document.createElement('details'),label=document.createElement('summary');
   label.textContent='Scenario evidence · '+verified.length;evidence.append(label);
   for(const [i,result] of verified.entries()){
    const card=document.createElement('div');
    card.innerHTML=resultView(result,i);
    evidence.append(card);
    if(result.result==='Inconclusive')wrapper.classList.add('needs-review');
   }
   row.append(evidence);
  }
  if(r.routes?.length){
   const details=document.createElement('details'),summary=document.createElement('summary');
   summary.textContent='Model routing · '+r.routes.length;details.append(summary);
   for(const route of r.routes){
    const line=document.createElement('p');
    line.textContent=[route.task,route.mode,route.reason,route.attempts.map(a=>a.model+' ('+(a.status||'no response')+')').join(' → '),'Reported model · '+(route.actual||'unavailable')].join(' · ');
    details.append(line);
   }
   row.append(details);
  }
  if(r.name==='Map Application'&&r.context?.evidence?.screens?.length){
   if(r.context.evidence.coverage){const line=document.createElement('p');line.textContent=coverageText(r.context.evidence.coverage);row.append(line)}
   const b=document.createElement('button');b.textContent='View app map';
   const id=r.key.slice(prefix.length),fallback={runId:id,packageName:r.context.target,build:r.context.build,screens:r.context.evidence.screens,steps:r.context.evidence.actions};
   const load=()=>storedMap(id).then(map=>map||fallback,()=>fallback);
   b.className='secondary';b.onclick=async()=>showMap(await load());
   const pdf=document.createElement('button');pdf.textContent='Export PDF';pdf.className='primary';
   pdf.onclick=async()=>exportMapPDF(await load(),pdf);
   const tools=document.createElement('div');tools.className='map-tools';tools.append(b,pdf);row.append(tools);
  }
  for(const group of row.querySelectorAll('details[data-group]'))group.open=openGroups.has(group.dataset.group);row.append(sync,remove);wrapper.append(row);list.append(wrapper);
 }
 const search=document.getElementById('find-run'),filter=document.getElementById('filter-run');
 const empty=document.createElement('p');list.append(empty);
 function apply(){
  let count=0;
  for(const item of list.querySelectorAll('.history-entry')){
   item.hidden=!!((filter.value&&item.dataset.status.toLowerCase()!==filter.value.toLowerCase())||!item.dataset.search.includes(search.value.trim().toLowerCase()));
   if(!item.hidden)count++;
  }
  empty.hidden=!!count;empty.textContent=runs.length?'No matching runs.':'Your first run will appear here.';
 }
 search.oninput=filter.onchange=apply;apply();
}
if(typeof window!=='undefined')window.addEventListener('storage',renderRuns);

function comparison(current,choices){
 const panel=document.createElement('div'),label=document.createElement('label');
 const describe=s=>new Date(s.start).toLocaleString('en-GB')+' · Build '+(s.build||'unknown')+' · '+s.id.slice(0,8);
 label.textContent='Current · '+describe(current);
 const select=document.createElement('select');
 if(choices.length){
  const key='qa-baseline:'+current.id;
  select.setAttribute('aria-label','Reference run');
  for(const s of choices)select.add(new Option('Compare with '+describe(s),s.id));
  const saved=sessionStorage.getItem(key);
  if(choices.some(s=>s.id===saved))select.value=saved;
  select.onchange=()=>{sessionStorage.setItem(key,select.value);update(true)};
  label.append(select);
 }
 const content=document.createElement('div');
 function update(open){
  const snapshot=snapshotPanel(current,choices.find(s=>s.id===select.value));
  snapshot.open=open;content.replaceChildren(snapshot);
 }
 update(false);panel.append(label,content);return panel;
}
