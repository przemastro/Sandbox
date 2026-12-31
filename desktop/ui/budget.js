import {guardedRequest} from './safety-stop.js';
import {deviceRequest} from './device-ai.js';
import {rememberUsage,invalidateEstimate} from './cost-preview.js';
const panel=globalThis.document?.getElementById?.('budget-form');
let refreshBudget;
export async function modelFetch(url,options){
 try{const r=await guardedRequest(options.signal,signal=>deviceRequest(url,{...options,signal}));if(r.ok&&r.clone)void r.clone().json().then(data=>rememberUsage(JSON.parse(options.body),data)).catch(()=>{});return r}
 finally{invalidateEstimate();if(refreshBudget)void refreshBudget(JSON.parse(options.body).missionId)}
}
if(panel?.elements){
 const note=document.getElementById('budget-status'),alert=document.getElementById('budget-alert');
 const currency=x=>'$'+x.toFixed(7).replace(/0{1,5}$/,'');
 let initialized=false,seq=0,current='';
 const keys=['mission','daily','monthly'];
 refreshBudget=async(mission=current,save=false)=>{
  const token=++seq;
  const fields=panel.elements;
  if(save)fields.saveLimits.disabled=true;
  try{
   const options={cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)};
   if(save){
    options.method='POST';options.headers={'Content-Type':'application/json'};
    options.body=JSON.stringify(Object.fromEntries(keys.map(k=>[k,fields[k].value.trim().replace(',','.')||null])));
   }
   const response=await deviceRequest('/api/budget?mission='+encodeURIComponent(mission),options);
   const state=await response.json();if(token!==seq)return;
   if(!response.ok)throw Error(state.error||'Budget unavailable');
   current=state.missionId;
   const body=document.getElementById('model-usage')
   if(body){
    body.replaceChildren()
    for(const g of state.models||[]){
     const tr=body.insertRow()
     for(const value of [g.model,currency(g.amount),currency(g.pending),currency(g.other),
      g.covered?g.input+' / '+g.output:'—',g.covered+' / '+g.calls,
      g.timed?g.ranks.join(' / '):'—',g.timed+' / '+g.calls])tr.insertCell().textContent=value
    }
    if(!body.rows.length){
     const cell=body.insertRow().insertCell()
     cell.colSpan=8;cell.textContent='No ledger activity this month.'
    }
   }
   const warnings=[];
   for(const s of state.scopes){
    if(!initialized||save)fields[s.name].value=state.configured?(s.limit??''):({mission:'0.25',daily:'1',monthly:'5'})[s.name];
    const bar=document.getElementById('budget-'+s.name),info=document.getElementById('spent-'+s.name);
    const pct=s.limit===null?0:s.limit===0?100:100*s.spent/s.limit;
    bar.hidden=s.limit===null;bar.value=Math.min(100,pct);
    bar.style.accentColor=pct>=100?'#dc2626':pct>=80?'#ca7800':'#00877b';
    info.textContent=currency(s.spent)+(s.limit===null?' · no limit':' / '+currency(s.limit)+' · '+Math.floor(pct)+'%');
    if(pct>=80)warnings.push(s.name+' '+Math.floor(pct)+'%'+(pct>=100?' · stopped':''));
   }
   initialized=true;invalidateEstimate();
   if(save){note.dataset.saved='yes';delete panel.dataset.dirty}
   note.textContent=(!state.configured?'AI paused · save your local limits first. ':'')+(note.dataset.saved?'✓ Limits saved · ':'')+state.day+' · Warsaw · '+(current?'Mission '+current.slice(0,8):'No mission yet')+' · Monthly holds '+currency(state.pending);
   alert.hidden=!warnings.length;
   alert.textContent=warnings.length?'AI budget · '+warnings.join(' | '):'';
  }catch(e){if(token===seq)note.textContent='Budget · '+e.message}
  finally{fields.saveLimits.disabled=!initialized}
 };
 panel.oninput=()=>{panel.dataset.dirty='yes';delete note.dataset.saved;note.textContent='Unsaved limits · select Save limits'};
 panel.onsubmit=e=>{e.preventDefault();void refreshBudget(current,true)};
 document.getElementById('refresh-budget').onclick=()=>refreshBudget('');
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refreshBudget('')});
 void refreshBudget();
}
export function refreshMissionBudget(id){invalidateEstimate();void refreshBudget?.(id)}
