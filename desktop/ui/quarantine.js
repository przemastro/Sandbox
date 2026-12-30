import {audit} from './security-audit.js';
import {passed,label as validationLabel} from './skill-validator.js';
import {identity} from './skill-trust.js';
const key='qa.chat.quarantine.v1';
function load(){
 const rows=JSON.parse(localStorage.getItem(key)||'[]');
 if(!Array.isArray(rows))throw Error('Invalid local quarantine data.');
 return new Map(rows);
}
// Preflight only. Execution still requires the complete validated identity.
export function revisionDecision(id,revision){
 try{
  const row=load().get(id)
  if(!row)return 'missing'
  const [name,sha,,isolated]=JSON.parse(row.revision)
  if(name!==id||sha!==revision||isolated!==true)return 'mismatch'
  return ['approved','inactive','held','rejected'].includes(row.status)?row.status:'unknown'
 }catch{return 'unknown'}
}
export function approvedRevision(id,revision){
 return revisionDecision(id,revision)==='approved'
}
export function savedApprovals(skills){
 const state=load();
 return skills.filter(s=>{
  const row=state.get(s.id);
  return row?.status==='approved'&&row.revision===identity(s);
 });
}
export function partition(skills){
 const state=load(),approved=[],held=[],rejected=[];
 for(const skill of skills){
  const row=state.get(skill.id);
  if(row?.revision!==identity(skill))held.push(skill);
  else if(row.status==='approved'&&passed(skill))approved.push(skill);
  else if(row.status==='rejected')rejected.push(skill);
  else held.push(skill);
 }
 return {approved,held,rejected};
}
export function decide(skill,status){
 return decideMany([skill],status);
}
export function decideMany(skills,status){
 if(!['approved','rejected','held','inactive'].includes(status))throw Error('Invalid decision');
 if(status==='approved'&&skills.some(s=>!passed(s)))throw Error('Approval blocked. Every selected revision needs a PASS.');
 const state=load();
 for(const skill of skills)state.set(skill.id,{revision:identity(skill),status,at:Date.now()});
 localStorage.setItem(key,JSON.stringify([...state]));
 for(const skill of skills){
  const [action,decision]={inactive:['deactivate','HOLD'],approved:['approve','APPROVE'],held:['quarantine','HOLD'],rejected:['reject','REJECT']}[status];
  audit('skills',action,decision,'user',{revision:skill.revision});
 }
}
export function check(skills){
 if(partition(skills).approved.length!==skills.length)throw Error('Skill under quarantine. Review revisions and request a new plan.');
}
export function panel(area,all,valid,report){
 const make=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n};
 const search=make('input','');search.type='search';search.placeholder='Filter by repository or skill';
 const summary=make('p',''),list=make('div','');
 const button=(label,fn)=>{const b=make('button',label);b.type='button';b.className='secondary';b.onclick=fn;return b};
 function render(){
  const {held,approved,rejected}=partition(all);
  summary.textContent=held.length+' quarantined · '+approved.length+' approved · '+rejected.length+' rejected';
  list.replaceChildren();
  for(const [items,label] of [[held,'Quarantined'],[approved,'Approved'],[rejected,'Rejected']]){
   for(const s of items){
    if(!s.id.toLowerCase().includes(search.value.trim().toLowerCase()))continue;
    const row=make('details','');
    row.append(make('summary',label+' · '+s.id),make('p',(s.isolated?'Isolated skill':'Workflow adapter')+' · '+(s.version||'workflow')+' · '+s.revision),make('p',s.description));
    const a=make('a','Inspect source at this commit');
    a.href='https://github.com/'+s.id.split('/').slice(0,2).join('/')+'/tree/'+s.revision+'/skills/'+s.id.split('/').pop();
    a.target='_blank';a.rel='noopener noreferrer';row.append(a);
    const action=(title,status)=>button(title,()=>{
     if(!valid()){area.replaceChildren();report('Sources changed. Reopen quarantine.');return}
     try{decide(s,status);globalThis.dispatchEvent?.(new Event('skill-decisions-changed'));render();report(s.id+' · '+title+' · No model called.')}
     catch{report('Decision could not be saved. Check browser storage.')}
    });
    row.append(make('p',validationLabel(s)));
    if(passed(s)&&label!=='Approved')row.append(action('Approve revision','approved'));
    if(label!=='Rejected')row.append(action('Reject revision','rejected'));
    if(label!=='Quarantined')row.append(action('Return to quarantine','held'));
    list.append(row);
   }
  }
 }
 search.oninput=render;render();
 area.replaceChildren(make('strong','Skill quarantine · Mission Chat'),make('p','Skill Validator · Synthetic tests in isolation. Only PASS can be approved. Inspect the source before approving. Sharing descriptions and running a plan require separate consent.'),summary,search,list,button('Close review',()=>area.replaceChildren()));
}
export function reviewStates(skills){
 const state=load();
 return skills.map(s=>{
  const row=state.get(s.id);
  const reviewed=(row?.status!=='approved'||passed(s))&&row?.revision===identity(s)&&['approved','rejected','held','inactive'].includes(row.status);
  return {skill:s,reviewed,status:reviewed?row.status:'held',updated:!reviewed&&!!row};
 });
}

// A stored decision alone cannot substitute for a current validator PASS.
export function verifiedRevision(id,revision,meta){
 try{
  const row=load().get(id)
  const [name,sha,version,isolated]=JSON.parse(row.revision)
  return name===id&&sha===revision&&isolated===true&&(!meta||identity(meta)===row.revision)&&
   passed({id,revision,version,isolated})
 }catch{return false}
}

// Even a rollback must not revive an earlier activation.
export function retireApprovals(repository){
 const state=load()
 let changed=false
 for(const [id,row] of state){
  if(id.startsWith(repository+'/')&&row.status==='approved'){
   state.set(id,{...row,status:'held',at:Date.now()})
   changed=true
  }
 }
 if(changed)localStorage.setItem(key,JSON.stringify([...state]))
}
