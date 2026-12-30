import {activeSource,sourceGithubToken} from './source-config.js'
import {pinFor,matchesDigest} from './skill-pins.js'
import {roadmap} from './assistant-plan.js'
import {binding,native,nativeState} from './source-gate.js';
import {validateAll,passed,result} from './skill-validator.js';
import {skillTree,read,readTreeFile,invoke,definition} from './runtime.js';
import {indexSkills} from './skill-registry.js';
import {reviewStates,decide} from './quarantine.js';

const make=(tag,text='')=>{const el=document.createElement(tag);el.textContent=text;return el};
function button(text,run){
 const b=make('button',text);b.type='button';b.onclick=run;return b;
}
function inspect(s,load){
 const details=make('details'),name=s.id.split('/').pop(),pre=make('pre','Loading…');
 details.append(make('summary',name),pre);
 details.ontoggle=async()=>{
  if(!details.open)return;
  try{
   const repo=s.id.split('/').slice(0,2).join('/');
   const parts=await Promise.all(['SKILL.md','runtime.json','run.js'].map(async file=>file+'\n'+await load(repo,s.revision,'skills/'+name+'/'+file)));
   pre.textContent=parts.join('\n');details.ontoggle=null;
  }catch{pre.textContent='Source unavailable'}
 };
 return details;
}
export function sourceReview(sources,workflow,removeSource,setActive,updateSource){
 const $=id=>document.getElementById('sr-'+id);
 const list=$('list'),message=$('message'),search=$('search'),filter=$('filter');
 let groups=[];
 const expanded=new Set()
 function disclosure(key,label){
  const details=make('details')
  details.append(make('summary',label))
  details.open=expanded.has(key)
  details.ontoggle=()=>{
   if(!list.contains(details))return
   if(details.open)expanded.add(key)
   else expanded.delete(key)
  }
  return details
 }
 const busy=new Set();
 function draw(){
  list.replaceChildren();
  let active=0;
  const local=disclosure('native','Built-in functions · fixed local handlers')
  for(const [name,id] of Object.entries(native)){
   const state=nativeState(name)
   const row=make('div')
   row.className='native-row'
   row.append(make('strong',id+' · '+name+' · '+state))
   function change(label,next){
    row.append(button(label,()=>{
     localStorage.setItem('asqo.native.v1.'+name,next)
     window.dispatchEvent(new Event('skill-decisions-changed'))
    }))
   }
   if(state==='approved'){active++;change('Deactivate','inactive')}
   else change('Activate','approved')
   if(state!=='held')change('Quarantine','held')
   local.append(row)
  }
  list.append(local)
  if(!groups.length)list.append(make('p','Add a repository to list its skills.'));
  for(const g of groups){
   const {source,sha,skills}=g;
   const bar=make('div');bar.className='repo-bar';
   bar.append(make('strong',source.name),make('code',(source.requestedRef?source.requestedRef+' → ':'')+source.ref));
   if(setActive&&source.kind!=='knowledge')bar.append(button(activeSource(source)?'Disable source':'Enable source',()=>setActive(source,!activeSource(source))))
   if(updateSource&&source.kind!=='knowledge'&&source.name!=='local/qa-demo')bar.append(button('Update',()=>updateSource(source)))
   const remove=button('Remove',()=>removeSource(source))
   remove.className='remove-source'
   bar.append(remove)
   list.append(bar);
   if(g.note){list.append(make('p',g.note));continue}
   const table=make('table'),head=table.createTHead().insertRow(),body=table.createTBody();
   for(const h of ['Skill','Version','Revision','Verification','State','Actions'])head.append(make('th',h));
   for(const {skill:s,status} of reviewStates(skills)){
    const name=s.id.split('/').pop()
    const owner=roadmap.find(p=>p.skills.includes(name))
    const expected=owner&&binding(owner.id,name)
    const assigned=expected?.key===s.id&&expected?.revision===source.ref&&s.revision===source.ref&&s.isolated===true
    const state=!assigned?'Unassigned':{approved:'Active',held:'Quarantined',inactive:'Inactive',rejected:'Rejected'}[status];
    if(assigned&&status==='approved')active++;
    const verified=passed(s),report=result(s);
    if(filter.value&&![state,verified?'Verified':'Needs review'].includes(filter.value))continue;
    if(!(s.id+' '+s.revision).toLowerCase().includes(search.value.trim().toLowerCase()))continue;
    const row=body.insertRow();row.insertCell().append(inspect(s,g.load));
    row.insertCell().textContent=s.version||'—';
    const rev=row.insertCell();rev.textContent=s.revision.slice(0,9);rev.title=s.revision;
    const check=row.insertCell();check.textContent=verified?'Verified':report?.status||'Needs review';check.title=report?.reason||'';
    const badge=row.insertCell();badge.textContent=state;badge.dataset.state=status;
    const actions=row.insertCell();
    function action(text,decision){
     const b=button(text,async()=>{
      if(!groups.includes(g)||busy.has(s))return;
      busy.add(s);draw();
      try{
       if(decision)decide(s,decision);
       else await validateAll([s],g.load,invoke,g.w,true,pinFor(name)?files=>matchesDigest(files,pinFor(name).digest):undefined);
       if(groups.includes(g)){
        message.textContent=decision?'':s.id+' · '+(result(s)?.reason||'Check incomplete');
        window.dispatchEvent(new Event('mission-approval-change'));
        window.dispatchEvent(new Event('skill-decisions-changed'));
       }
      }catch(e){message.textContent=e.message}
      finally{busy.delete(s);draw()}
     });
     b.disabled=busy.has(s);actions.append(b);
    }
    if(!assigned){
     actions.textContent=expected?.key===s.id?'Requires pinned revision '+expected.revision:'No assistant assignment'
     if(status==='approved')action('Deactivate','inactive')
     if(status!=='held'||!verified)action('Quarantine','held')
     continue
    }
    if(!verified)action(busy.has(s)?'Checking…':'Verify');
    else if(status==='approved')action('Deactivate','inactive');
    else action('Activate','approved');
    if(status!=='held'||!verified)action('Quarantine','held');
    if(status==='held')action('Reject','rejected');
   }
   const group=disclosure(JSON.stringify([source.id,source.name,sha]),'Skills · '+body.rows.length)
   const scroll=make('div')
   scroll.className='skills-scroll'
   scroll.append(table)
   group.append(body.rows.length?scroll:make('p',skills.length?'No matching skills':'No compatible skills'))
   list.append(group)
   if(g.skipped)group.append(make('small',g.skipped+' unsupported skill definitions skipped'));
  }
  list.dataset.approved=String(active);
 }
 function refresh(){
  message.textContent='';
  groups=sources().map(source=>({source,note:!activeSource(source)?'Source disabled':source.kind==='knowledge'?'Knowledge · '+source.path:'Loading…'}));
  draw();
  for(const g of groups){
   if(!activeSource(g.source)||g.source.kind==='knowledge')continue;
   (async()=>{
    const {sha,tree}=await skillTree(g.source);
    const authenticated=Boolean(sourceGithubToken(g.source.name))
    const load=authenticated?async(repo,revision,path)=>{
     if(repo!==g.source.name||revision!==sha)throw Error('Source changed.')
     return readTreeFile(repo,sha,tree,path)
    }:read
    const w=workflow()||(tree.tree.some(f=>f.path==='workflows/android-stories.json')?await definition([{...g.source,ref:sha}]).catch(()=>null):null);
    const {skills}=await indexSkills(g.source,sha,tree,w,load,authenticated?async()=>null:undefined);
    const skipped=tree.tree.filter(f=>/^skills\/[^/]+\/SKILL\.md$/.test(f.path)).length-skills.length;
    Object.assign(g,{sha,w,load,skills,skipped,note:''});
   })().catch(e=>{g.note=e.message||'Repository unavailable'}).finally(()=>{if(groups.includes(g))draw()});
  }
 }
 search.oninput=filter.onchange=draw;
 window.addEventListener('mission-sources-changed',()=>{search.value=filter.value='';refresh()});
 window.addEventListener('hashchange',()=>{if(location.hash==='#sources')refresh()});
 window.addEventListener('skill-decisions-changed',draw);
 window.addEventListener('storage',draw);
 document.getElementById('app-key')?.addEventListener('vaultchange',()=>{
  expanded.clear()
  if(location.hash==='#sources')refresh()
  else {groups=[];list.replaceChildren()}
 });
 if(location.hash==='#sources')refresh();
}
