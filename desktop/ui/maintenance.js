import {reading} from './reading.js';
import {projectCost} from './cost-preview.js';
import {qualityVerdict,replayCases,compareRevisions} from './skill-quality.js';
import {modelFetch} from './budget.js';
import {publishReviewedLesson} from './history-review.js';
import {checkLesson} from './lesson-policy.js';
import {audit} from './security-audit.js';
import {read} from './runtime.js';

export function maintenance({root,settings,project,write,modelSettings}){
 const storageKey='qa-maintenance-attempts';
 let attempts=[];
 try{const saved=JSON.parse(localStorage.getItem(storageKey)||'[]');if(Array.isArray(saved))attempts=saved.filter(e=>e?.data?.id&&Array.isArray(e.sources)).map(e=>({...e,pending:false}))}catch{}
 function persist(){
  const records=attempts.filter(e=>e.repo).slice(-30).map(e=>({...e,pending:false,sources:e.sources.map(({name,sha,ref})=>({name,sha,ref}))}));
  try{localStorage.setItem(storageKey,JSON.stringify(records))}catch(e){summary.textContent='Attempt history · local storage full'}
 }
 let queue=Promise.resolve();
 let session=crypto.randomUUID();
 const opt=document.createElement('label');
 opt.className='mission-attempt-choice';
 const enabled=document.createElement('input');
 enabled.type='checkbox';
 opt.append(enabled,' Save Mission attempts in this project and analyze skill issues automatically');
 settings.append(opt);
 const panel=document.createElement('details');panel.className='panel skill-quality';
 const summary=document.createElement('summary');
 summary.textContent='Skill maintenance · quality and regressions';
 panel.append(summary);
 const host=document.getElementById?.('maintenance');if(host){host.append(panel);panel.open=true}else root.after(panel);
 function render(){
  persist();
  panel.replaceChildren(summary);
  const help=document.createElement('p');
  help.textContent='Test user stories · '+attempts.length+' attempts · '+attempts.filter(a=>a.evaluation?.quality?.status==='Regression').length+' replay regressions. Compare a proposed lesson against up to 3 issues and 3 passing controls. Repository archiving is optional in Connections → Credentials.';
  panel.append(help);
  for(const entry of attempts.slice().reverse()){
   const row=document.createElement('article');
   const title=document.createElement('strong');
   title.textContent=entry.data.finished+' · '+entry.data.status;
   const state=document.createElement('p');
   state.textContent=entry.state;
   row.append(title,state);
   if(entry.url){
    const link=document.createElement('a');
    link.href=entry.url;link.textContent='Saved attempt';row.append(link);
   }
   if(entry.skill){
    const info=document.createElement('small');
    info.textContent=entry.skill.name+' · '+entry.skill.repo+' @ '+entry.skill.revision.slice(0,8)+' · build '+(entry.data.build||'unknown');
    row.append(info);
    const history=compareRevisions(entry,attempts);
    if(history){
     const details=document.createElement('details'),head=document.createElement('summary'),body=document.createElement('div');
     head.textContent='Device history · '+history.previous.slice(0,8)+' → '+history.current.slice(0,8)+' · '+history.shared.length+' shared · '+history.regressions+' Pass → Fail · '+history.improved+' Fail → Pass · '+history.mixed+' mixed';
     body.innerHTML=history.shared.map(r=>reading(r.before+' → '+r.after+'\n'+r.scenario)).join('')||'No matching scenarios for this build.';
     details.append(head,body);row.append(details);
    }
   }
   if(entry.review){
    const note=document.createElement('pre');note.textContent=entry.review;row.append(note);
    if(entry.skill&&/^SKILL\s*:/i.test(entry.review.trim())){
     const e=entry.evaluation;
     const compare=document.createElement('button');compare.className='secondary';
     compare.textContent=e?.quality?'Re-evaluate proposal':'Evaluate proposed skill change';
     compare.disabled=entry.pending||!!entry.lessonUrl;
     compare.onclick=async()=>{
      if(entry.pending)return;
      entry.pending=true;entry.state='Evaluating baseline and candidate…';render();
      try{
       const result=await evaluate(entry);
       if(!result){entry.state='Evaluation cancelled · no model calls';return}
       entry.evaluation=result;entry.evaluationUrl=null;entry.rejected=false;
       entry.state=result.quality.status;
       if(entry.repo)await archiveEvaluation(entry);
      }catch(e){entry.state='Evaluation · '+e.message}finally{entry.pending=false;render()}
     };
     row.append(compare);
     if(e?.quality){
      const q=qualityVerdict(e);
      const group=document.createElement('section');group.className='quality-report';
      const badge=document.createElement('strong');badge.textContent=entry.rejected?'Rejected by reviewer':q.status;
      badge.className='lamp '+(entry.rejected||q.status==='Regression'?'no':q.status==='Ready for review'?'yes':'idle');
      const totals=document.createElement('p');
      totals.textContent='Checks passed · baseline '+q.baselinePass+'/'+q.checks.length+' → candidate '+q.candidatePass+'/'+q.checks.length+' · regressions '+q.regressions;
      const scope=document.createElement('small');
      scope.textContent='Model output replay only · no device execution · '+e.models.join(' / ')+' · '+e.calls.length+' calls · '+(e.calls.every(c=>c.usage)?e.calls.reduce((n,c)=>n+c.usage.total,0)+' tokens':'token count incomplete');
      group.append(badge,totals,scope);
      const explain=document.createElement('p');explain.textContent=q.reasons.join(' · ');group.append(explain);
      const section=(title,value,open=false)=>{
       const d=document.createElement('details'),h=document.createElement('summary'),text=document.createElement('pre');
       h.textContent=title;text.textContent=typeof value==='string'?value:JSON.stringify(value,null,2);d.open=open;d.append(h,text);group.append(d);
      };
      section('Proposed lesson',e.addition,true);
      q.checks.forEach((c,i)=>section((i+1)+' · '+c.role+' · '+c.before+' → '+c.after+(c.changed?' · control changed':''),{...e.cases[i],baseline:e[e.baseline]?.[i],candidate:e[e.candidate]?.[i]}));
      section('AI assessment · advisory',e.assessment);
      const exportButton=document.createElement('button');exportButton.className='secondary';exportButton.textContent='Download evidence JSON';
      exportButton.onclick=()=>{
       const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({...e,quality:q,decision:entry.lessonUrl?'Lesson saved':entry.rejected?'Rejected':'Pending',lesson:entry.lessonUrl},null,2)],{type:'application/json'}));
       a.download='skill-evaluation-'+e.id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
      };
      group.append(exportButton);
      if(entry.evaluationUrl){
       const link=document.createElement('a');link.textContent='Saved evidence';link.href=entry.evaluationUrl;link.rel='noopener noreferrer';link.target='_blank';group.append(link);
      }else{
       const upload=document.createElement('button');upload.className='secondary';upload.textContent='Archive evidence in project';upload.disabled=entry.pending;
       upload.onclick=async()=>{
        if(entry.pending)return;
        try{
         const repo=project().repo;
         if(!repo||entry.data.project&&entry.data.project!==repo)throw Error('Connect the original project repository.');
         if(!confirm('Save the attempt, analysis and comparison, including the test inputs, to '+repo+'?'))return;
         entry.pending=true;render();entry.repo=repo;
         await archiveEvaluation(entry);entry.state='Evidence saved';
        }catch(error){entry.state=error.message}finally{entry.pending=false;render()}
       };
       group.append(upload);
      }
      if(!entry.lessonUrl){
       const reject=document.createElement('button');reject.textContent='Reject proposal';reject.className='secondary';
       reject.disabled=entry.pending||entry.rejected;reject.onclick=()=>{audit('lessons','publish','REJECT','user',{revision:e.revision});entry.rejected=true;entry.state='Rejected by reviewer';render()};
       const publish=document.createElement('button');publish.className='primary';publish.textContent='Approve and save lesson';
       publish.disabled=entry.pending||entry.rejected||q.status!=='Ready for review'||!entry.url||!entry.evaluationUrl;
       if(!entry.url||!entry.evaluationUrl){const hint=document.createElement('small');hint.textContent='Save the attempt and evaluation in the project before publishing a lesson.';group.append(hint)}
       publish.onclick=async()=>{
        if(publish.disabled||entry.pending||entry.rejected||entry.evaluation!==e||qualityVerdict(e).status!=='Ready for review')return;
        const {repo,name,revision}=entry.skill;
        const evidence=JSON.stringify(e),url=entry.evaluationUrl;
        const current=()=>!entry.rejected&&entry.evaluation===e&&JSON.stringify(e)===evidence&&
         e.repo===repo&&e.revision===revision&&e.skill===name&&entry.evaluationUrl===url&&
         !!entry.url&&!!url&&entry.repo===project().repo&&qualityVerdict(e).status==='Ready for review';
        entry.pending=true;render();
        try{
         const path='skills/'+name+'/lessons/'+e.id+'.md';
         const body=e.addition+'\n\nModel replay only · '+url+'\nSkill revision: '+revision+'\n';
         const saved=await publishReviewedLesson({repo,name,revision,path,body,evidence:'Model replay'},current);
         if(saved){entry.lessonUrl=saved;entry.state='Lesson saved · '+saved}
         else entry.state='Publication cancelled.';
        }catch(error){entry.state=error.message}finally{entry.pending=false;render()}
       };
       group.append(reject,publish);
      }
      row.append(group);
     }else if(e){
      const old=document.createElement('details'),head=document.createElement('summary'),text=document.createElement('pre');
      head.textContent='Legacy evidence · re-evaluate before approval';text.textContent=JSON.stringify(e,null,2);old.append(head,text);row.append(old);
     }
    }
   }
   const button=document.createElement('button');
   button.className='secondary analyze-run';
   button.textContent=entry.review?(entry.reviewSaved?'Analysis saved':'Save analysis and evidence'):'Analyze this run';
   button.disabled=entry.pending || Boolean(entry.reviewSaved);button.hidden=!!entry.review&&!entry.repo;
   button.onclick=()=>{
    if(!entry.review){
     const reason=prompt('What should the maintenance agent investigate?','');
     if(reason===null)return;
     entry.reason=reason;
    }
    schedule(entry,true);
   };
   row.append(button);panel.append(row);
  }
  panel.hidden=false;
 }
 async function archiveEvaluation(entry){
  if(!entry.url)entry.url=await save(entry,'',entry.data);
  if(!entry.reviewSaved){
   await save(entry,'-review',{attempt:entry.url,reason:entry.reason,proposal:entry.review,...entry.meta});
   entry.reviewSaved=true;
  }
  entry.evaluationUrl=await save(entry,'-evaluation-'+entry.evaluation.id,entry.evaluation);
 }
 async function save(entry,suffix,value){
  const destination=project();
  if(destination.repo!==entry.repo)throw Error('Select the original project repository to save this attempt.');
  const path='qa/runs/'+entry.data.session+'/'+entry.data.id+suffix+'.json';
  const content=btoa(Array.from(new TextEncoder().encode(JSON.stringify(value,null,2)),b=>String.fromCharCode(b)).join(''));
  const api='/contents/'+path;
  let result;
  try{result=await write(api,destination,{message:'Record Mission '+(suffix?'analysis':'attempt'),content})}
  catch(error){
   const existing=await write(api,destination).catch(()=>null);
   if(existing?.content?.replace(/\s/g,'')===content)return existing.html_url;
   throw error;
  }
  return result.content.html_url;
 }
 async function evaluate(entry){
  const {name,repo,revision}=entry.skill;
  const manifest=JSON.parse(await read(repo,revision,'skills/'+name+'/runtime.json'));
  const task=manifest.input==='approved'?'execute-android':manifest.output==='drafts'?'prepare-gherkin':null;
  if(!task)throw Error('This skill has no replay adapter for its input contract.');
  const baseline=await read(repo,revision,'skills/'+name+'/SKILL.md');
  const {headers,body}=modelSettings(),calls=[];
  const initialMode=body.mode,initialModel=body.model;
  async function ask(task,skill,stories){
   const response=await modelFetch('/api/model-task',{method:'POST',headers,redirect:'error',signal:AbortSignal.timeout(70000),body:JSON.stringify({...body,missionId:entry.data.session,task,skill,stories,
    ...(['prepare-gherkin','execute-android'].includes(task)?{skillComplexity:manifest.requirements?.complexity||manifest.complexity,modelCapabilities:manifest.requirements?.model_capabilities,routeHints:manifest.routing}:{})})});
   const result=await response.json();
   if(!response.ok)throw Error(result.error||'Evaluation request failed.');
   calls.push({task,routing:result.routing,model:result.model,usage:result.usage});
   return result;
  }
  const {cases,conflicts}=replayCases(entry,attempts,task);
  const failure=cases.find(c=>c.role==='issue'),control=cases.find(c=>c.role==='control');
  if(!failure)throw Error('A failed Android scenario or a corrected, passing draft is required.');
  if(!control||!entry.data.build||conflicts)throw Error('Inconclusive · '+(!entry.data.build?'missing build':conflicts?'conflicting outcomes for the same input':'no distinct passing control on the same build and skill revision')+'. No evaluation calls made.');
  const inputs=cases.map(c=>c.input);
  if(inputs.join('').length>96000)throw Error('Replay inputs exceed the request limit.');
  const proposalRecords=[JSON.stringify({review:entry.review,evidence:failure})];
  const replay={task,records:inputs,skill:{...manifest,instructions:baseline}};
  const estimate=projectCost([
   {task:'maintenance-candidate',records:proposalRecords,skill:{instructions:baseline}},
   replay,{...replay,extra:1000},
   {task:'maintenance-evaluation',records:[JSON.stringify(cases)],extra:inputs.length*1800}
  ],{provider:'openai',mode:'auto',...body});
  if(estimate.error)throw Error(estimate.error);
  if(!confirm('Estimated comparison cost · $'+estimate.low.toFixed(5)+' – $'+estimate.high.toFixed(5)+' USD. Four model requests, excluding optional retries. No Android actions. Continue?'))return;
  const proposal=await ask('maintenance-candidate',baseline,proposalRecords);
  const addition=proposal.items[0];
  try{checkLesson(addition)}catch(error){audit('lessons','review','DENY','invalid-content',{revision});throw error}
  const outputs=[],models=[];
  for(const instructions of [baseline,baseline+'\n\n'+addition]){
   const result=await ask(task,instructions,inputs);
   models.push(result.model||'');
   if(models.length===1&&result.routing?.selected){body.mode='manual';body.model=result.routing.attempts.at(-1)?.model||result.routing.selected}
   outputs.push(result.plans||result.items||{blocked:result.blocked});
  }
  body.mode=initialMode;body.model=initialModel;
  const swap=crypto.getRandomValues(new Uint8Array(1))[0]%2;
  const assessment=await ask('maintenance-evaluation','Evaluate both outputs against the same cases independently.',[JSON.stringify({cases,X:outputs[swap],Y:outputs[1-swap]})]);
  const evidence={id:crypto.randomUUID(),created:new Date().toISOString(),task,models,conflicts,skill:name,repo,revision,target:entry.data.target,build:entry.data.build||null,addition,cases,control:control?'Recorded passing example':'Missing passing control',comparison:'Model output replay',baseline:swap?'Y':'X',candidate:swap?'X':'Y',X:outputs[swap],Y:outputs[1-swap],assessment:assessment.items[0],calls};
  return {...evidence,quality:qualityVerdict(evidence)};
 }
 async function process(entry,analyze){
  if(entry.repo && !entry.url)entry.url=await save(entry,'',entry.data);
  if(analyze && !entry.review){
   const source=entry.sources.find(s=>s.name==='przemastro/asqo-skills')||entry.sources[0];
   if(!source)throw Error('Configure a maintenance skill source.');
   let instructions,origin;
   for(const candidate of [source,...entry.sources.filter(s=>s!==source)]){
    try{instructions=await read(candidate.name,candidate.sha,'skills/skill-maintenance/SKILL.md');origin=candidate;break}
    catch(e){if(e.status!==404)throw e}
   }
   if(!instructions)throw Error('Recheck Sources to load the skill-maintenance revision.');
   const {headers,body}=modelSettings();
   const skill=entry.skill;
   const related=[];
   if(skill)for(const key of Object.keys(localStorage).filter(k=>k.startsWith('qa-run-history:'))){
    const run=JSON.parse(localStorage.getItem(key));
    if(!entry.data.build||run?.context?.build!==entry.data.build||run?.context?.target!==entry.data.target||run?.context?.project!==entry.repo||!run?.context?.steps?.some(s=>s.name===skill.name&&s.repo===skill.repo&&s.revision===skill.revision))continue;
    related.push({id:key.slice('qa-run-history:'.length),target:run.context.target,build:run.context.build||null,status:run.status,start:run.start,evidence:JSON.stringify(run.context.evidence||run.context.error||'').slice(0,1600)});
   }
   related.sort((a,b)=>b.start-a.start);
   const comparison=related.slice(0,8);
   const record=JSON.stringify({...entry.data,baseline:skill,relatedRuns:comparison,reviewerNote:entry.reason||''});
   const response=await modelFetch('/api/model-task',{method:'POST',headers,redirect:'error',signal:AbortSignal.timeout(70000),
    body:JSON.stringify({...body,missionId:entry.data.session,task:'skill-maintenance',skill:instructions,stories:[record]})});
   const answer=await response.json();
   if(!response.ok||!answer.items?.[0])throw Error(answer.error||'Maintenance review failed.');
   entry.review=answer.items[0];
   entry.meta={comparedRuns:comparison.map(r=>r.id),model:answer.model,usage:answer.usage,agentRevision:origin.sha,agentRepo:origin.name};
  }
  if(entry.review && entry.repo && !entry.reviewSaved){
   await save(entry,'-review',{attempt:entry.url,reason:entry.reason,proposal:entry.review,...entry.meta});
   entry.reviewSaved=true;
  }
  entry.state=entry.review?'Proposal available for human review':entry.url?'Saved':'Session only';
 }
 function schedule(entry,analyze){
  if(entry.pending)return;
  entry.pending=true;entry.state='Queued';render();
  queue=queue.then(()=>process(entry,analyze)).catch(e=>{entry.state=e.message}).finally(()=>{entry.pending=false;render()});
 }
 render();
 return {
  reset(){session=crypto.randomUUID()},
  record(data,sources,skill){
   let repo='';
   try{data.project=project().repo;if(enabled.checked)repo=data.project}catch{}
   const entry={data:{...data,id:crypto.randomUUID(),session,finished:new Date().toISOString()},sources:[...sources],skill,repo,state:'Session only'};
   attempts.push(entry);
   if(enabled.checked && repo)schedule(entry,data.edited||data.suspectedSkillIssue);
   else {if(enabled.checked)entry.state='No project repository selected';render()}
  }
 };
}
