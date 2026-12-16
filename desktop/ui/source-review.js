import {validateAll,passed,result} from './skill-validator.js';
import {skillTree,read,invoke,definition} from './runtime.js';
import {indexSkills} from './skill-registry.js';
import {reviewStates,decide} from './quarantine.js';

const make=(tag,text='')=>{const el=document.createElement(tag);el.textContent=text;return el};
function button(text,run){
 const b=make('button',text);b.type='button';b.onclick=run;return b;
}
function inspect(s){
 const details=make('details'),name=s.id.split('/').pop(),pre=make('pre','Loading…');
 details.append(make('summary',name),pre);
 details.ontoggle=async()=>{
  if(!details.open)return;
  try{
   const repo=s.id.split('/').slice(0,2).join('/');
   const parts=await Promise.all(['SKILL.md','runtime.json','run.js'].map(async file=>file+'\n'+await read(repo,s.revision,'skills/'+name+'/'+file)));
   pre.textContent=parts.join('\n');details.ontoggle=null;
  }catch{pre.textContent='Source unavailable'}
 };
 return details;
}
export function sourceReview(sources,workflow,removeSource){
 const $=id=>document.getElementById('sr-'+id);
 const list=$('list'),message=$('message'),search=$('search'),filter=$('filter');
 let groups=[];
 const busy=new Set();
 function draw(){
  list.replaceChildren();
  let active=0;
  if(!groups.length)list.append(make('p','Add a repository to list its skills.'));
  for(const g of groups){
   const {source,sha,skills}=g;
   const bar=make('div');bar.className='repo-bar';
   bar.append(make('strong',source.name),make('code',source.ref+' · '+(sha?.slice(0,9)||source.path||'')),button('Remove',()=>removeSource(source)));
   list.append(bar);
   if(g.note){list.append(make('p',g.note));continue}
   const table=make('table'),head=table.createTHead().insertRow(),body=table.createTBody();
   for(const h of ['Skill','Version','Revision','Verification','State','Actions'])head.append(make('th',h));
   for(const {skill:s,status} of reviewStates(skills)){
    const state={approved:'Active',held:'Quarantined',inactive:'Inactive',rejected:'Rejected'}[status];
    if(status==='approved')active++;
    const verified=passed(s),report=result(s);
    if(filter.value&&![state,verified?'Verified':'Needs review'].includes(filter.value))continue;
    if(!(s.id+' '+s.revision).toLowerCase().includes(search.value.trim().toLowerCase()))continue;
    const row=body.insertRow();row.insertCell().append(inspect(s));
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
       else await validateAll([s],read,invoke,g.w,true);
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
    if(!verified)action(busy.has(s)?'Checking…':'Verify');
    else if(status==='approved')action('Deactivate','inactive');
    else action('Activate','approved');
    if(status!=='held')action('Quarantine','held');
    if(status==='held')action('Reject','rejected');
   }
   list.append(body.rows.length?table:make('p',skills.length?'No matching skills':'No compatible skills'));
   if(g.skipped)list.append(make('small',g.skipped+' unsupported skill definitions skipped'));
  }
  list.dataset.approved=String(active);
 }
 function refresh(){
  message.textContent='';
  groups=sources().map(source=>({source,note:source.kind==='knowledge'?'Knowledge · '+source.path:'Loading…'}));
  draw();
  for(const g of groups){
   if(g.source.kind==='knowledge')continue;
   (async()=>{
    const {sha,tree}=await skillTree(g.source);
    const w=workflow()||await definition([{...g.source,ref:sha}]).catch(()=>null);
    const {skills}=await indexSkills(g.source,sha,tree,w,read);
    const skipped=tree.tree.filter(f=>/^skills\/[^/]+\/SKILL\.md$/.test(f.path)).length-skills.length;
    Object.assign(g,{sha,w,skills,skipped,note:''});
   })().catch(e=>{g.note=e.message||'Repository unavailable'}).finally(()=>{if(groups.includes(g))draw()});
  }
 }
 search.oninput=filter.onchange=draw;
 window.addEventListener('mission-sources-changed',()=>{search.value=filter.value='';refresh()});
 window.addEventListener('hashchange',()=>{if(location.hash==='#sources')refresh()});
 window.addEventListener('skill-decisions-changed',draw);
 window.addEventListener('storage',draw);
 if(location.hash==='#sources')refresh();
}
