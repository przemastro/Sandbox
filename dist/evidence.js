export {suiteVerdict} from './mission-engine.js';

// Keep assertion targets only. Input actions can include credentials.
export function assertionPlan(scenarios,plans){
 return scenarios.map((scenario,i)=>{
  const lines=scenario.split(/\r?\n/).map(s=>s.trim()).filter(s=>s&&!s.startsWith('#'));
  const [title,...steps]=lines,plan=plans?.[i];
  if(!title?.startsWith('Scenario:')||steps.length!==plan?.length)return null;
  let checking=false;
  const assertions=[];
  for(const [j,step] of steps.entries()){
   const entry=plan[j];
   if(entry?.step!==step||!entry.actions?.length)return null;
   if(/^Then /.test(step))checking=true;
   if(/^(Given|When) /.test(step))checking=false;
   if(!checking)continue;
   if(!entry.actions.every(a=>['visible','absent'].includes(a.op)&&typeof a.label==='string'&&a.label.trim()))return null;
   assertions.push({step,actions:entry.actions.map(({op,label})=>({op,label}))});
  }
  return assertions.length?{steps,assertions}:null;
 });
}

function assertionIssue({step,actions}){
 const quoted=Array.from(step.matchAll(/["„“«]([^"”“»]+)["”“»]/g),m=>m[1]);
 const labels=actions.map(a=>a.label);
 if(quoted.some(q=>!labels.includes(q)))return 'Expected label missing from checks · '+step;
 const plain=step.replace(/["„“«][^"”“»]+["”“»]/g,'');
 const negative=/\b(not|never|absent|hidden|disappears?|nie|brak|znika|niewidoczn\w*)\b/i.test(plain);
 if(actions.some(a=>(a.op==='absent')!==negative))return 'Check expected visibility · '+step;
 const normalize=s=>s.toLowerCase().replace(/\s+/g,' ').trim();
 const text=' '+normalize(step).replace(/[^\p{L}\p{N}]+/gu,' ')+' ';
 if(labels.some(label=>!quoted.includes(label)&&(!/[\p{L}\p{N}]/u.test(label)||!text.includes(' '+normalize(label).replace(/[^\p{L}\p{N}]+/gu,' ').trim()+' '))))return 'Check does not match expected text · '+step;
 const nums=s=>s.match(/\d+(?:[.,]\d+)?%?/g)||[];
 if(nums(step).some(n=>!nums(labels.join(' ')).includes(n)))return 'Expected value not checked · '+step;
 return '';
}

function liveIssue(snapshot,run,assertions,at){
 if(!snapshot||snapshot.packageName!==run.target||!Array.isArray(snapshot.nodes))return 'Final screen unavailable for this app';
 const {originX:x,originY:y,width,height,capturedAt}=snapshot;
 if(!(capturedAt>=at&&capturedAt-at<=30000))return 'No fresh final screen observation';
 const visible=snapshot.nodes.filter(n=>{
  const [l,t,r,b]=Array.isArray(n?.bounds)?n.bounds:[];
  return r>l&&b>t&&r>x&&l<x+width&&b>y&&t<y+height;
 });
 const labels=new Set(visible.flatMap(n=>[n.text,n.description,n.viewId]).filter(Boolean));
 if(!labels.size)return 'Final screen has no readable labels';
 for(const {actions} of assertions)for(const {op,label} of actions){
  if(([...labels].some(value=>typeof value==='string'&&value.normalize('NFC').trim().replace(/\s+/g,' ')===label.normalize('NFC').trim().replace(/\s+/g,' '))||visible.some(n=>!n.clickable&&!n.editable&&screenMatch(n.text,label)))!==(op==='visible'))return 'Final screen contradicts '+op+' · '+label;
 }
 return '';
}
export function verifyRow(row,plan,imageOK,run,final,snapshot){
 const original=row?.result,trace=typeof row?.note==='string'?row.note:'';
 const result=(verdict,reason)=>({result:verdict,bridgeResult:original,at:row?.at,verification:reason,note:[reason,trace].filter(Boolean).join('\n')});
 const uncertain=reason=>result('Inconclusive','INCONCLUSIVE · '+reason+' · Bridge: '+(original||'missing'));
 if(original==='Fail')return {...result('Fail','Bridge reported failure'),verification:failureDetail(row).reason};
 if(original!=='Pass')return uncertain('No recognized verdict');
 if(!plan)return uncertain('No matching assertion plan');
 if(trace.trim()!==plan.steps.map(s=>s+' ✓').join('\n'))return uncertain('Missing, reordered or conflicting step evidence');
 const at=Date.parse(row.at);
 if(!Number.isFinite(at))return uncertain('Missing execution time');
 for(const assertion of plan.assertions){
  const issue=assertionIssue(assertion);
  if(issue)return uncertain(issue);
 }
 if(!imageOK)return uncertain('Screenshot missing, blank or unreadable');
 if(final){
  const issue=liveIssue(snapshot,run,plan.assertions,at);
  if(issue)return uncertain(issue);
 }
 return result('Pass',final?'Step trace, screenshot and final UI checks matched':'Step trace and assertion plan matched · screenshot present · no live recheck');
}

export async function usableImage(image){
 if(!/^data:image\/jpeg;base64,[a-z0-9+/=]+$/i.test(image))return false;
 try{
  const img=new Image();img.src=image;await img.decode();
  if(img.naturalWidth<32||img.naturalHeight<32)return false;
  const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
  const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0,64,64);
  const bytes=ctx.getImageData(0,0,64,64).data;
  return bytes.some((v,i)=>i%4!==3&&Math.abs(v-bytes[i%4])>12);
 }catch{return false}
}
export async function verifyReport(bridge,run,report,images=[],recovering=false){
 if(report.runId!==run.id||report.packageName!==run.target)throw Error('Device result belongs to a different run or app.');
 const rows=Array.isArray(report.rows)?report.rows:[];
 const checked=[];
 let screen;
 if(!recovering&&rows.at(-1)?.result==='Pass'&&bridge.target.value===run.target){
  try{screen=await bridge.command('inspect',{})}catch{}
 }
 for(let i=0;i<run.scenarios.length;i++){
  let valid=false;
  try{
   const {image}=await bridge.command('scenario-result',{runId:run.id,image:i});
   valid=await usableImage(image);if(valid)images[i]=image;
  }catch{}
  checked.push({deviceRunId:run.id,deviceIndex:i,...verifyRow(rows[i],rows.length===run.scenarios.length?run.assertions?.[i]:null,valid,run,i===run.scenarios.length-1,screen)});
 }
 return checked;
}

// The runner and the final screen check accept the same complete, delimited values.
export function screenMatch(value,label){
 const clean=s=>s.normalize('NFC').trim().replace(/\s+/g,' ');
 if(typeof value!=='string'||!label?.trim())return false;
 const actual=clean(value),expected=clean(label);
 return actual===expected||actual.split(/\s+·\s+/).includes(expected);
}

export function failureDetail(row){
 const lines=String(row.note||'').split('\n').map(s=>s.trim()).filter(Boolean);
 const failed=lines.find(s=>/^(Given|When|Then|And|But) .+ — /.test(s));
 const split=failed?.lastIndexOf(' — ')??-1;
 const step=failed?.slice(0,split)||'Step not recorded';
 const reason=failed?.slice(split+3)||lines.find(l=>!l.endsWith(' ✓')&&!l.startsWith('Visible:')&&l!=='Bridge reported failure')||'No detailed reason returned by Android Bridge.';
 const observed=lines.find(l=>l.startsWith('Visible:'))?.slice(8).trim();
 return {step,reason,observed};
}
import {reading} from './reading.js';
export function failurePanel(rows,offset=0,formatted=false){
 const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
 return rows.map((row,i)=>{
  if(row.result!=='Fail')return '';
  const {step,reason,observed}=failureDetail(row);
  const completed=String(row.note||'').split('\n').filter(s=>/^(Given|When|Then|And|But) .+ ✓$/.test(s.trim())).length;
  const number=step==='Step not recorded'?'':' '+(completed+1);
  return '<section class="failure-detail" style="border:1px solid #d77472;border-radius:12px;padding:16px;margin:12px 0;overflow-wrap:anywhere"><strong>Scenario '+(offset+i+1)+' · Failed</strong><div><b>Failed step'+number+'</b>'+(formatted?reading(step):'<pre style="white-space:pre-wrap">'+esc(step)+'</pre>')+'</div><p class="failure-reason"><b>Reason</b><br>'+esc(reason)+'</p>'+(observed?'<details><summary>Visible on device</summary><p>'+esc(observed)+'</p></details>':'')+(row.deviceRunId?'<small>Device run · '+esc(row.deviceRunId)+'</small>':'')+'</section>';
 }).join('');
}
