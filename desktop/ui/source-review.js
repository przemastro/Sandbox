import {validateAll,passed,label as validationLabel} from './skill-validator.js';
import {skillTree,read,invoke} from './runtime.js';
import {indexSkills} from './skill-registry.js';
import {reviewStates,decideMany} from './quarantine.js';

import {files} from './snapshot.js';
export function sourceReview(sources,workflow){
 const $=id=>document.getElementById('sr-'+id);
 const open=$('open'),area=$('area'),list=$('list'),message=$('message');
 const chosen=new Set();
 let all=[],snapshot='',seq=0;
 const make=(tag,text)=>{const node=document.createElement(tag);node.textContent=text;return node};
 const actions=Array.from(area.querySelectorAll('[data-decision]'));
 function invalidate(){
  seq++;chosen.clear();all=[];area.hidden=true;open.disabled=false;list.replaceChildren();
  message.textContent='';open.textContent='Review skills';
 }
 window.addEventListener('mission-sources-changed',invalidate);
 function counts(){
  $('count').textContent=chosen.size+' selected';
  actions.forEach(b=>b.disabled=!chosen.size||(b.dataset.decision==='approved'&&[...chosen].some(s=>!passed(s))));
 }
 function draw(){
  const rows=reviewStates(all),q=$('search').value.toLowerCase().trim(),filter=$('filter').value;
  list.dataset.approved=rows.filter(r=>r.status==='approved').length;
  list.replaceChildren();
  $('summary').textContent=rows.length+' skills · '+rows.filter(r=>!r.reviewed).length+' unreviewed · '+rows.filter(r=>r.status==='held').length+' quarantined · '+rows.filter(r=>r.status==='approved').length+' approved · '+rows.filter(r=>r.status==='rejected').length+' rejected';
  for(const {skill:s,status,reviewed,updated} of rows){
   if(!s.id.toLowerCase().includes(q)||!(filter==='all'||filter===status||filter===(reviewed?'reviewed':'new')))continue;
   const box=make('article',''),label=make('label',''),check=document.createElement('input');
   check.type='checkbox';check.checked=chosen.has(s);
   check.onchange=()=>{if(check.checked)chosen.add(s);else chosen.delete(s);counts()};
   label.append(check,make('strong',s.id));
   const badge=make('span',({held:'Quarantined',approved:'Approved',rejected:'Rejected'})[status]);
   badge.className='sr-'+status;
   const info=make('small',updated?'Changed · Review required':reviewed?'Reviewed':'Not reviewed');
   const details=make('details','');
   const link=make('pre',s.id.startsWith('local/qa-demo/')?Object.entries(files).map(([path,text])=>path+'\n'+text).join('\n'):'Expand to read pinned code');
   if(!s.id.startsWith('local/qa-demo/'))details.ontoggle=async()=>{
    if(!details.open)return
    const [owner,repo,name]=s.id.split('/')
    try{
     const parts=await Promise.all(['SKILL.md','runtime.json','run.js'].map(async file=>file+'\n'+await read(owner+'/'+repo,s.revision,'skills/'+name+'/'+file)))
     link.textContent=parts.join('\n')
    }catch{link.textContent='Source unavailable'}
   };
   details.append(make('summary',(s.isolated?'Isolated skill':'Workflow adapter')+' · '+(s.version||'workflow')+' · '+s.revision.slice(0,10)),make('p',s.description),link);
   const validation=make('p',validationLabel(s));validation.className='sv-result '+(passed(s)?'sv-pass':'sv-block');
   box.append(label,badge,info,validation,details);list.append(box);
  }
  if(!list.children.length)list.append(make('p','No matching skills.'));
  counts();
 }
 for(const node of [$('search'),$('filter')])node.oninput=()=>{chosen.clear();draw()};
 for(const b of actions)b.onclick=()=>{
  if(snapshot!==JSON.stringify(sources())){invalidate();message.textContent='Sources changed. Review again.';return}
  if(!chosen.size)return;
  try{
   decideMany([...chosen],b.dataset.decision);
   globalThis.dispatchEvent?.(new Event('mission-approval-change'));
   message.textContent=chosen.size+' saved · '+b.textContent;
   chosen.clear();draw();
  }catch{message.textContent='Cannot save decisions. Check browser storage.'}
 };
 open.onclick=async()=>{
  invalidate();const ticket=seq,config=sources();snapshot=JSON.stringify(config);
  const repos=config.filter(s=>s.kind!=='knowledge');
  if(!repos.length){message.textContent='Add a skills repository first.';return}
  open.disabled=true;message.textContent='Reading skill metadata…';
  try{
   const w=workflow();
   const results=await Promise.allSettled(repos.map(async source=>{
    const {sha,tree}=await skillTree(source);
    return indexSkills(source,sha,tree,w,read);
   }));
   if(ticket!==seq)return;
   const failures=[];
   results.forEach((r,i)=>{if(r.status==='fulfilled')all.push(...r.value.skills);else failures.push(r.reason?.message||repos[i].name)});
   if(!all.length&&failures.length)throw Error('Catalogue unavailable. Saved decisions unchanged. '+failures.join(' · '));
   const ids=new Map();
   for(const s of all){
    if(ids.has(s.id)&&ids.get(s.id).revision!==s.revision)throw Error('Multiple revisions for '+s.id+'. Select one source revision.');
    ids.set(s.id,s);
   }
   all=[...ids.values()];
   message.textContent='Skill Validator · Running synthetic checks in isolation…';
   await validateAll(all,read,invoke,w,true);
   if(ticket!==seq)return;$('search').value='';$('filter').value='all';
   draw();area.hidden=false;open.textContent='Refresh skills';
   $('warning').textContent=failures.length?'Unavailable sources · '+failures.join(', '):'';
   message.textContent='Skill Validator · Only PASS can be approved. Synthetic data · No AI or real device.';
  }catch(e){message.textContent=e.message}
  finally{if(seq===ticket)open.disabled=false}
 };
 $('close').onclick=invalidate;
 window.addEventListener('storage',e=>{if(!area.hidden&&(!e.key||e.key==='qa.chat.quarantine.v1'))invalidate()});
 window.addEventListener('skill-decisions-changed',()=>{if(!area.hidden){chosen.clear();draw()}});
}
