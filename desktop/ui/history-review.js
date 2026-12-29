import {promoteLesson,inspectLesson} from './lesson-policy.js';
import {confirmLesson} from './lesson-review.js';
import {githubRequest} from './network-policy.js';
import {modelFetch} from './budget.js';
import {read} from './runtime.js';
import {readConfig,validRepo,applicationRepo,findingWriteToken} from './source-config.js';

const pending=new Set();

function update(key,change){
 const current=JSON.parse(localStorage.getItem(key));
 if(!current)throw Error('This run was deleted.');
 change(current);
 localStorage.setItem(key,JSON.stringify(current));
}
async function instructions(){
 for(const s of readConfig().filter(s=>s.kind!=='knowledge')){
  const revision=await read(s.name,s.ref);
  try{return {text:await read(s.name,revision,'skills/skill-maintenance/SKILL.md'),repo:s.name,revision}}
  catch(e){if(e.status!==404)throw e}
 }
 throw Error('Add the skill-maintenance repository in Sources.');
}
export function executedSkills(run){
 const found=new Map();
 if(['Proposal ready','Needs clarification'].includes(run.status))return [];
 for(const step of run.context?.steps||[]){
  if(!validRepo(step.repo)||!/^[-a-z0-9_]+$/i.test(step.name)||!/^[0-9a-f]{40}$/i.test(step.revision))continue;
  const key=[step.repo,step.name,step.revision].join('/');
  found.set(key,{name:step.name,repo:step.repo,revision:step.revision,key});
 }
 return [...found.values()];
}
function skillControls(run,refresh){
 const section=document.createElement('details'),heading=document.createElement('summary');section.className='findings-group';section.dataset.group=run.key+'/skills';
 heading.textContent='Skill findings';section.append(heading);
 const skills=executedSkills(run);
 if(!skills.length){const note=document.createElement('small');note.textContent='No executed skill revision recorded for this run.';section.append(note)}
 for(const skill of skills){
  const card=document.createElement('article'),label=document.createElement('strong'),button=document.createElement('button'),note=document.createElement('p');
  label.textContent=skill.name+' · '+skill.repo+' @ '+skill.revision.slice(0,8);
  const review=run.skillReviews?.[skill.key],lock=run.key+':'+skill.key;
  button.className='secondary';button.textContent=pending.has(lock)?'Analyzing…':'Analyze skill';button.disabled=pending.has(lock);
  card.append(label,button,note);section.append(card);
  if(review){
   note.textContent=review.finding;
   {
    const suggested=/^\s*(?:[-*#]+\s*)*SKILL\s*:/i.test(review.finding);
    const id=run.key.slice('qa-run-history:'.length);
    const path='skills/'+skill.name+'/lessons/'+id+'-'+skill.revision+'.md';
    const destination=document.createElement('p');destination.textContent='Lesson destination · '+skill.repo+'/'+path;card.append(destination);
    const draft=document.createElement('textarea');draft.rows=4;draft.className='lesson-editor';draft.setAttribute('aria-label','Lesson to save');
    draft.value=review.lesson|| (suggested?review.finding:'');
    if(!suggested)draft.placeholder='No reusable lesson was proposed. Enter your own lesson if supported by this run.';
    draft.hidden=!!review.commit;card.append(draft);
    const save=document.createElement('button');save.className='secondary';save.textContent=review.commit?'Lesson saved':'Approve and save lesson';save.disabled=!!review.commit||!draft.value.trim();card.append(save);
    if(!suggested&&!review.commit){
     const add=document.createElement('button'),hint=document.createElement('small');add.className='secondary';add.textContent='Add your own lesson';hint.textContent='No reusable lesson was proposed.';
     destination.hidden=draft.hidden=save.hidden=true;card.append(hint,add);
     add.onclick=()=>{add.hidden=true;destination.hidden=draft.hidden=save.hidden=false;draft.placeholder='Describe the lesson supported by this run';draft.focus()};
    }
    if(review.commit){save.hidden=true;destination.textContent='Lesson saved · '+skill.repo+'/'+path}
    draft.oninput=()=>{save.disabled=!draft.value.trim()};
    if(review.commit){const link=document.createElement('a');link.textContent='View lesson commit';link.href=review.commit;card.append(link)}
    const feedback=document.createElement('p');feedback.setAttribute('role','status');card.append(feedback);
    save.type='button';save.onclick=async()=>{feedback.textContent='Saving to '+skill.repo+'…';save.disabled=true;save.textContent='Saving lesson…';try{
     draft.readOnly=true;
     const id=run.key.slice('qa-run-history:'.length);
     if(!/^[a-z0-9_-]+$/i.test(id))throw Error('Invalid run ID.');
     const lesson=draft.value.trim();if(!lesson)throw Error('Enter a lesson before saving.');
     const body=[lesson,'Run: '+id,'Skill revision: '+skill.revision].join('\n\n')+'\n';
     const evidence=JSON.stringify(run.context);
     const current=()=>{
      const saved=JSON.parse(localStorage.getItem(run.key)||'null');
      const stored=saved?.skillReviews?.[skill.key];
      return draft.isConnected&&draft.value.trim()===lesson&&stored?.finding===review.finding&&!stored?.commit&&
       !!saved&&JSON.stringify(saved.context)===evidence&&executedSkills(saved).some(s=>s.key===skill.key);
     };
     const commit=await publishReviewedLesson({...skill,path,body,evidence:'Manual run review'},current);
     if(!commit){feedback.textContent='Publication cancelled.';return}
     update(run.key,r=>{Object.assign(r.skillReviews[skill.key],{lesson,commit})});refresh();
    }catch(e){feedback.textContent=e.message}
    finally{draft.readOnly=false;save.textContent='Approve and save lesson';save.disabled=false}};
   }
   button.hidden=true;
  }
  button.onclick=async()=>{
   if(pending.has(lock))return;pending.add(lock);button.disabled=true;button.textContent='Analyzing…';
   try{
    const [agent,baseline]=await Promise.all([instructions(),read(skill.repo,skill.revision,'skills/'+skill.name+'/SKILL.md')]);
    const field=id=>document.getElementById(id).value;
    const headers={'Content-Type':'application/json'},key=field('model-engine')==='ollama'?'':field('mission-model-key').trim();if(key)headers['x-project-openai-key']=key;
    const context=run.context;
    const evidence=JSON.stringify({runId:run.key,workflow:run.name,status:run.status,target:context.target,build:context.build,skill,instructions:baseline,steps:context.steps.filter(s=>s.repo===skill.repo&&s.name===skill.name&&s.revision===skill.revision),evidence:context.evidence,error:context.error},(k,v)=>k==='image'||k==='screenshot'?undefined:v);
    const res=await modelFetch('/api/model-task',{method:'POST',headers,redirect:'error',signal:AbortSignal.timeout(70000),body:JSON.stringify({missionId:run.key.replace(/^qa-run-history:/,''),provider:field('model-engine'),mode:field('model-route'),model:field('model-id'),task:'skill-maintenance',skill:agent.text,stories:[evidence]})});
    const result=await res.json();if(!res.ok||!result.items?.[0])throw Error(result.error||'Skill analysis failed.');
    update(run.key,r=>{(r.skillReviews??={})[skill.key]={finding:result.items[0],agent:agent.repo,revision:agent.revision,model:result.model,usage:result.usage}});
   }catch(e){note.textContent=e.message;return}
   finally{pending.delete(lock);button.disabled=false;button.textContent='Analyze skill'}
   refresh();
  };
 }
 return section;
}
export function reviewControls(run,refresh){
 const panel=document.createElement('section'),message=document.createElement('p');
 const button=document.createElement('button');button.className='secondary analyze-run';
 button.textContent=pending.has(run.key)?'Analyzing…':'Analyze this run';
 button.disabled=pending.has(run.key)||!run.context;
 if(!run.context)message.textContent='This older entry has statistics only.';
 const appSection=document.createElement('details'),heading=document.createElement('summary');appSection.className='findings-group';appSection.dataset.group=run.key+'/application';
 heading.textContent='Application findings';appSection.append(heading,button,message);
 panel.append(appSection,skillControls(run,refresh));
 button.onclick=async()=>{
  if(pending.has(run.key))return;
  pending.add(run.key);button.disabled=true;button.textContent='Analyzing…';
  try{
   const agent=await instructions(),field=id=>document.getElementById(id).value;
   const headers={'Content-Type':'application/json'},key=field('model-engine')==='ollama'?'':field('mission-model-key').trim();
   if(key){if(!/^[!-~]+$/.test(key))throw Error('Invalid project key in Connections.');headers['x-project-openai-key']=key}
   const input=JSON.stringify({name:run.name,status:run.status,context:run.context});
   if(input.length>95000)throw Error('Run evidence exceeds the analysis input limit.');
   const res=await modelFetch('/api/model-task',{method:'POST',headers,redirect:'error',signal:AbortSignal.timeout(70000),body:JSON.stringify({missionId:run.key.replace(/^qa-run-history:/,''),provider:field('model-engine'),mode:field('model-route'),model:field('model-id'),task:'history-review',skill:agent.text,stories:[input]})});
   const answer=await res.json();if(!res.ok)throw Error(answer.error||'Analysis failed.');
   const proposals=JSON.parse(answer.items[0]);
   if(!Array.isArray(proposals)||proposals.length>12||proposals.some(p=>!p||!['application','skill'].includes(p.kind)||typeof p.finding!=='string'||typeof p.evidence!=='string'))throw Error('Invalid analysis response.');
   update(run.key,r=>{r.review={version:2,proposals,agent:agent.repo,revision:agent.revision,model:answer.model}});
  }catch(e){message.textContent=e.message;return}
  finally{pending.delete(run.key);button.disabled=false;button.textContent='Analyze this run'}
  refresh();
 };
 if(run.review){button.hidden=run.review.version===2;if(!run.review.proposals.length)message.textContent='No supported findings.'}
 const proposals=run.review?.proposals||[];
 if(!proposals.length)return panel;
 if(run.review.version!==2){
  message.textContent='Analyze this run again to generate an evidence-based QA knowledge report.';
  return panel;
 }
 const target=run.context?.target;
 const repo=run.context?.applicationRepository||run.context?.project||applicationRepo(target);
 const destination=document.createElement('p');
 destination.textContent=repo?'Application: '+target+' · Repository: '+repo:'No application repository linked to '+(target||'this run')+'. Check the selected application and project in Connect.';
 appSection.append(destination);
 for(const [index,p] of proposals.entries()){
  const card=document.createElement('article'),title=document.createElement('strong'),detail=document.createElement('p'),approve=document.createElement('button'),status=document.createElement('p');
  title.textContent=p.finding;detail.textContent='Evidence: '+p.evidence;
  card.append(title,detail);appSection.append(card);
  if(p.commitUrl){
   const link=document.createElement('a');link.textContent='View saved commit';link.href=p.commitUrl;link.target='_blank';link.rel='noopener noreferrer';card.append(link);continue;
  }
  approve.type='button';status.setAttribute('role','status');approve.className='secondary';approve.textContent='Approve and save application finding';card.append(approve,status);
  approve.disabled=!validRepo(repo);
  approve.onclick=async()=>{
   approve.disabled=true;status.textContent='Saving to '+repo+'…';
   try{
    const credential=await findingWriteToken(repo);
    if(!credential)throw Error('Open Connect → Mission sources → Application repository and token for '+repo+'.');
    status.textContent='Saving to '+repo+'…';
    const id=run.key.replace(/^qa-run-history:/,'');
    if(!/^[a-z0-9_-]+$/i.test(id))throw Error('Invalid run identifier.');
    const path='qa/knowledge/'+id+'-'+(index+1)+'.md';
    const body=[p.finding,'Evidence: '+p.evidence,'Run: '+run.key,'Application: '+target,'Build: '+(run.context?.build||'unknown'),'Workflow: '+run.name,'Status: '+run.status].join('\n\n')+'\n';
    const commitUrl=await saveKnowledge(repo,path,body,credential);

    update(run.key,r=>{r.review.proposals[index].commitUrl=commitUrl});
    refresh();
   }catch(error){status.textContent=error.message;approve.disabled=false}
  };
 }
 return panel;
}

export async function publishReviewedLesson(candidate,current){
 const sources=JSON.stringify(readConfig());
 const valid=()=>current()&&JSON.stringify(readConfig())===sources&&readConfig().some(s=>s.kind!=='knowledge'&&s.name===candidate.repo);
 const url=await promoteLesson(candidate,{
  confirmReview:confirmLesson,head:repo=>read(repo,'HEAD'),current:valid,
  write:async({repo,path,body})=>{
   const token=await findingWriteToken(repo);
   if(!valid())throw Error('Evidence changed. Review again.');
   return writeKnowledge(repo,path,body,token);
  }
 });
 if(url){
  const revision=url.split('/').pop();
  // Only enqueue a discovery here. A fresh read at review verifies the actual content.
  if(/^[a-f0-9]{40}$/i.test(revision)){
   try{await inspectLesson({...candidate,revision},candidate.body)}catch{/* Discovery retries when QA knowledge is used. */}
  }
 }
 return url;
}
export async function saveKnowledge(repo,path,body,token){
 if(!/^qa\/knowledge\/[\w.-]+\.md$/.test(path))throw Error('Use the lesson review gate for skill lessons.');
 return writeKnowledge(repo,path,body,token);
}
async function writeKnowledge(repo,path,body,token){
 const base='https://api.github.com/repos/'+repo;
 const options={};
 const url=base+'/contents/'+path;
 const content=btoa(Array.from(new TextEncoder().encode(body),b=>String.fromCharCode(b)).join(''));
 const response=await githubRequest(repo,token,url,{...options,method:'PUT',body:JSON.stringify({message:'Record QA observation '+path.split('/').pop(),content})});
 if(response.ok)return (await response.json()).commit.html_url;
 if([409,422].includes(response.status)){
  const existing=await githubRequest(repo,token,url,options);
  if(existing.ok&&(await existing.json()).content?.replace(/\s/g,'')===content){
   const history=await githubRequest(repo,token,base+'/commits?per_page=1&path='+encodeURIComponent(path),options);
   if(history.ok){const [commit]=await history.json();if(commit?.html_url)return commit.html_url}
  }
 }
 const problem=await response.json().catch(()=>({}));
 throw Error(repo+' · GitHub '+response.status+' · '+(problem.message||'Could not write file.')+' Check Contents write access and branch rules.');
}
