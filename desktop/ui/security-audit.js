import {update} from './device-store.js';

const key='security-audit-v1';
export const capacity=1000, lifetime=30*86400000;
const operations={
 android:'recent-apps select-app prepare-scenario-app exploration-ticket run-exploration stop-exploration exploration-result exploration-finished forget-browser run-scenarios stop-scenarios scenario-result inspect screen back tap scroll',
 browser:'ping open preview capture focus sync finish click',
 network:'github-read github-write raw-read model-request request',
 mission:'scenario-plan plan-approval custom-gate scope-check phone-lock scenario-approval',
 lessons:'review publish load',
 skills:'execution approve reject quarantine',
 vault:'lock unlock save device enrol remove',
 safety:'stop-all unlock',
 unknown:'unknown'
};
const reasons=new Set('policy invalid-command invalid-content invalid-fields stopped restricted-control invalid-plan limit scope-changed busy unavailable invalid-destination user approval-required approved rejected held failed'.split(' '));
const decisions=new Set(['ALLOW','DENY','STOP','UNLOCK','LOCK','APPROVE','REJECT','HOLD','SUCCESS','FAILURE']);
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

// Rebuild records at both boundaries. Untrusted objects, messages and command arguments never pass through.
export function cleanEvent(e){
 if(!e||!Number.isSafeInteger(e.time)||e.time<0||e.time>8640000000000000||!decisions.has(e.decision))return null;
 const area=typeof e.area==='string'&&Object.hasOwn(operations,e.area)?e.area:'unknown';
 const action=operations[area].split(' ').includes(e.action)?e.action:'unknown';
 const record={time:e.time,area,action,decision:e.decision,reason:reasons.has(e.reason)?e.reason:'policy'};
 for(const field of ['missionId','runId','sessionId']){
  if(typeof e[field]==='string'&&uuid.test(e[field]))record[field]=e[field];
 }
 if(typeof e.revision==='string'&&/^[a-f0-9]{40}$/i.test(e.revision))record.revision=e.revision;
 return record;
}
export function retained(rows,now=Date.now()){
 return (Array.isArray(rows)?rows:[]).slice(-capacity).map(cleanEvent).filter(e=>e&&e.time>now-lifetime&&e.time<=now);
}
export function filterAudit(rows,{area='',decision='',search=''}={}){
 const term=search.trim().toLowerCase();
 return rows.filter(e=>(!area||area===e.area)&&(!decision||decision===e.decision)&&
  (!term||Object.values(e).join(' ').toLowerCase().includes(term)));
}
export function exportAudit(rows){
 return JSON.stringify({format:'qa-security-audit-v1',events:rows.map(cleanEvent).filter(Boolean).map(e=>({...e,time:new Date(e.time).toISOString()}))},null,2);
}
export function journal(store=update,notify=()=>{}){
 let tail=Promise.resolve(),openBatch=null,retry=[],failed=false;
 function enqueue(batch,clear=false){
  tail=tail.then(async()=>{
   if(openBatch===batch)openBatch=null;
   const pending=[...retry,...batch].slice(-capacity);
   let rows;
   try{
    rows=await store(key,row=>{
     const prior=Array.isArray(row.entries)?row.entries:[];
     row.entries=clear?[]:retained([...prior,...pending]);
     return row.entries;
    });
   }catch{
    retry=pending;
    if(!failed)notify(true);
    failed=true;
    return {rows:retained(retry).reverse(),failed:true};
   }
   const recovered=failed;
   retry=[];failed=false;
   if(pending.length||clear||recovered)notify(false);
   return {rows:[...rows].reverse(),failed:false};
  });
  return tail;
 }
 return {
  record(area,action,decision,reason='policy',ids={}){
   const event=cleanEvent({time:Date.now(),area,action,decision,reason,missionId:ids?.missionId,runId:ids?.runId,sessionId:ids?.sessionId,revision:ids?.revision});
   if(!event)return;
   if(!openBatch){openBatch=[];enqueue(openBatch)}
   openBatch.push(event);
   if(openBatch.length>capacity)openBatch.shift();
  },
  read(){openBatch=null;return enqueue([])},
  clear(){openBatch=null;return enqueue([],true)},
  flush:()=>tail
 };
}
let changed=()=>{};
const log=journal(update,failed=>changed(failed));
export const audit=log.record;
export const flushAudit=log.flush;

export function installAudit(confirmDeletion){
 const el=id=>document.getElementById('audit-'+id);
 const panel=el('panel'),list=el('list'),status=el('status');
 let rows=[],limit=30,failed=false,timer,seq=0;
 let channel;
 try{channel=new BroadcastChannel('qa-audit-v1')}catch{}
 const filtered=()=>filterAudit(rows,{area:el('area').value,decision:el('decision').value,search:el('search').value});
 const warning='Storage unavailable. Only unsaved events in this tab are shown.';
 function render(){
  const view=filtered();
  status.textContent=(failed?warning+' ':'')+view.length+' matching · '+rows.length+' total';
  el('export').disabled=!view.length;
  el('clear').disabled=failed||!rows.length;
  el('more').hidden=view.length<=limit;
  list.replaceChildren();
  for(const entry of view.slice(0,limit)){
   const row=document.createElement('li'),badge=document.createElement('strong'),body=document.createElement('div'),detail=document.createElement('small');
   badge.textContent=entry.decision;
   badge.dataset.tone=['DENY','REJECT','STOP','FAILURE'].includes(entry.decision)?'alert':'normal';
   body.textContent=entry.area+' · '+entry.action+' · '+entry.reason;
   detail.textContent=[new Date(entry.time).toLocaleString(),...['missionId','runId','sessionId','revision'].filter(k=>entry[k]).map(k=>k+' '+entry[k])].join(' · ');
   body.append(detail);row.append(badge,body);list.append(row);
  }
  if(!view.length)list.textContent=rows.length?'No matching events.':'No security events recorded.';
 }
 async function refresh(){
  const n=++seq,result=await log.read();
  if(n!==seq)return;
  rows=result.rows;failed=result.failed;render();
  status.dataset.denied=failed?'—':String(rows.filter(e=>e.decision==='DENY').length);
 }
 function schedule(){
  if(timer)return;
  timer=setTimeout(()=>{timer=null;void refresh()},350);
 }
 changed=error=>{
  el('warning').hidden=!error;
  if(!error)try{channel?.postMessage('updated')}catch{}
  schedule();
 };
 if(channel)channel.onmessage=schedule;
 panel.ontoggle=()=>{if(panel.open)void refresh()};
 for(const id of ['area','decision','search'])el(id).oninput=()=>{limit=30;render()};
 el('more').onclick=()=>{limit+=30;render()};
 el('refresh').onclick=refresh;
 el('export').onclick=async()=>{
  await refresh();
  const data=filtered();if(!data.length)return;
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([exportAudit(data)],{type:'application/json'}));
  a.download='security-audit-'+new Date().toISOString().slice(0,10)+'.json';
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
 };
 el('clear').onclick=()=>confirmDeletion('Clear security log?', 'Delete all local security events, including those hidden by filters? Run history will stay unchanged.',async()=>{
  const result=await log.clear();
  if(result.failed){status.textContent='Could not clear the log. Check browser storage.';return}
  await refresh();
 });
 void refresh();
}
