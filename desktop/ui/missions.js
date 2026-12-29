import {runQA} from './assistants.js'
import {audit} from './security-audit.js';
import {missionController,stopped} from './safety-stop.js';
import {validateAll} from './skill-validator.js';
import * as quarantine from './quarantine.js';
import * as trust from './skill-trust.js';
import {resultView} from './result-view.js';
import {reading} from './reading.js';
import {parseFeature as scenarios,matchesScope} from './gherkin.js';
export {scenarios};
import {dependencies} from './contracts.js';
import {suiteVerdict,missionSteps,suiteBatch} from './mission-engine.js';

import {scopeFor,checkScope} from './checkpoints.js';
import {chatJobs,costPanel} from './cost-preview.js';
import {modelFetch,refreshMissionBudget} from './budget.js';
import {memoryFor,counts} from './skill-memory.js';
import {indexSkills,shortlist} from "./skill-registry.js";
import {validateChatChain,initialInput,executeIsolated} from './chat-skills.js';
import {qaContext} from './qa-context.js';
import {saveRun} from './run-history.js';
import {moduleFor,invoke,adapter,skillTree,read as readSkill} from './runtime.js';

export function extraMissions(root,bridge,definition,approvedFiles,findStories,phone,repository,chooseRepository,applicationSource,priorKnowledge){
 const host=document.createElement('section');
 host.className='panel wf-detail';
 root.after(host);
 host.innerHTML=`<section data-page="gherkin"><h2>Run Gherkin Tests</h2>
 <label>Scope <select id="suite"><option>Sanity</option><option>Regression</option><option>Selected files</option></select></label>
 <div id="feature-source" class="story-repository"><div><strong>Application repository</strong><small id="feature-repo"></small></div><div class="repo-actions"><button id="choose-feature-repo"></button><button id="load-features">Load feature files</button></div></div>
 <div id="local-features" hidden><label>Choose .feature files <input id="inputs" type="file" accept=".feature" multiple></label></div>
 <p id="feature-count" role="status"></p><ol id="suite-preview" aria-label="Selected scenarios"></ol><div id="suite-estimate"></div>
 <button class="primary" id="execute">Run on Android</button> <button class="secondary" id="cancel-suite" hidden>Stop</button>
 <div id="results" role="status"></div></section>
 <section data-page="plan"><div class="chat-policy"><span>Approved skills only</span><small>Review before execution</small></div><div id="chat-log" role="log" aria-live="polite"></div>
 <div id="chat-actions"></div><div id="trust-review" aria-live="polite"></div><form id="chat-form"><label style="display:flex;align-items:center;gap:8px"><input style="width:auto" type="checkbox" id="qa-context">Use QA knowledge</label><small>Share QA excerpts, skill lessons and matching run summaries with selected skills and the selected model. Up to 6,000 characters per step.</small><label>Message<textarea id="chat-input" required maxlength="8000" rows="3" placeholder="Describe a test…   Enter to send · Shift + Enter for a new line"></textarea></label>
 <a href="#sources">Review skills in Sources</a><button class="primary" type="submit" id="chat-send">Send</button>  <button class="secondary" type="submit" id="plan-estimate">Estimate cost</button><button class="secondary" type="button" id="chat-clear">Clear</button><button type="button" class="secondary" id="trust-reset">Reset planning approvals</button></form><div id="planning-cost"></div><p id="chat-status" role="status"></p></section>`;
 const el=id=>host.querySelector('#'+id);
 let controller,refreshOffer,estimateSeq=0;
 const discardEstimate=()=>{el('planning-cost').replaceChildren();el('planning-cost').className=''};
 el('chat-input').oninput=el('qa-context').onchange=discardEstimate;
 async function suiteEstimate(rows,local){
  const list=el('suite-preview');
  list.replaceChildren();
  const token=++estimateSeq,box=el('suite-estimate');box.replaceChildren();box.className='';
  try{
   if(local){
    const files=[...el('inputs').files];
    if(!files.length)return;
    const batches=await Promise.all(files.map(async f=>scenarios(await read(f),'Selected files',f.name)));
    rows=batches.flat();
   }
   if(token!==estimateSeq||!rows.length)return;
   for(const row of rows){
    const entry=document.createElement('li'),file=document.createElement('small');
    entry.textContent=row.name;
    file.textContent=row.file;
    entry.append(file);
    const preview=document.createElement('details');
    preview.className='read-toggle';
    preview.open=rows.length===1&&!el('results').textContent;
    preview.innerHTML='<summary>Gherkin</summary>'+reading(row.lines.slice(1).join('\n'));
    entry.append(preview);
    list.append(entry);
   }
   if(rows.length>30){box.textContent='Select up to 30 scenarios.';return}
   costPanel(box,[{task:'execute-android',records:rows.map(r=>r.lines.join('\n')),extra:1500}],null,'Scenario planning estimate');
  }catch(e){if(token===estimateSeq)box.textContent=e.message}
 }
 const read=async file=>{
  if(file.size>5120000)throw Error('Choose a file smaller than 5 MB.');
  return (await file.text()).trim();
 };
 let loaded=null,source='',generation=0,loading=false,loadError='';
 function refresh(){
  const local=el('suite').value==='Selected files',repo=repository();
  if(source!==repo){source=repo;generation++;loaded=null;loading=false;loadError=''}
  el('feature-source').hidden=local;el('feature-source').style.display=local?'none':'';
  el('local-features').hidden=!local;
  el('feature-repo').textContent=repo||'No repository selected';
  el('choose-feature-repo').className=repo?'secondary':'primary';
  el('load-features').className=repo?'primary':'secondary';
  el('choose-feature-repo').textContent=repo?'Change repository':'Choose repository';
  el('load-features').disabled=!repo||loading||!!controller;
  const rows=local?[]:loaded?.filter(row=>matchesScope(row,el('suite').value))||[];
  if(!controller)void suiteEstimate(rows,local);
  el('feature-count').textContent=local?'':loading?'Loading feature files…':loadError||(loaded?rows.length+' matching scenarios':'');
  el('execute').disabled=!!controller||(local?!el('inputs').files.length:!rows.length);
 }
 el('suite').onchange=el('inputs').onchange=()=>{el('results').textContent='';refresh()};
 el('choose-feature-repo').onclick=chooseRepository;
 el('load-features').onclick=async()=>{
  el('results').textContent='';
  const request=++generation;loading=true;loaded=null;loadError='';refresh();
  try{
   const files=await approvedFiles();
   if(request===generation)loaded=files.flatMap(f=>scenarios(f.text,'Selected files',f.name));
  }catch(e){if(request===generation)loadError=e.message}
  finally{if(request===generation)loading=false;refresh()}
 };
 function suiteReview({results}){
  el('results').innerHTML=results.map(resultView).join('');
 }
 el('cancel-suite').onclick=()=>controller?.abort();
 el('execute').onclick=async()=>{
  if(controller||stopped())return;
  let ticket;try{ticket=phone.begin()}catch(e){el('results').textContent=e.message;return}
  let batch;
  const calls=[];const start=Date.now(),id=crypto.randomUUID(),name=el('suite').value;let status='Completed';const context={target:bridge.target.value,build:sessionStorage.getItem('qa-installed-build:'+bridge.target.value),steps:[]};
  controller=missionController();const {signal}=controller;
  el('execute').disabled=true;el('cancel-suite').hidden=false;
  try{
   const w=definition();if(!w)throw Error('Check workflow sources in Connections.');
   const scope=el('suite').value,local=scope==='Selected files',files=local?[...el('inputs').files]:[];
   if(files.some(f=>!f.name.toLowerCase().endsWith('.feature')))throw Error('Select .feature files.');
   if(scope==='Selected files'&&!files.length)throw Error('Choose the .feature files to run.');
   const input=files.length?await Promise.all(files.map(async f=>({name:f.name,text:await read(f)}))):[];
   const rows=local?input.flatMap(f=>scenarios(f.text,scope,f.name)):(loaded||[]).filter(row=>matchesScope(row,scope));
   if(!rows.length||rows.length>30)throw Error('Choose files containing 1–30 matching scenarios.');
   if(!bridge.connected()||!context.target||context.target!==bridge.target.value)throw Error('Reconnect the selected Android target.');
   let skill;
   const code=await moduleFor(w,3,m=>{skill=m;context.workflow={id:w.id,repo:w.repo,version:w.version,revision:w.sha};context.steps.push({name:m.name,repo:m.repo,version:m.version,revision:m.revision})});
   el('results').textContent='Running approved scenarios…';
   const images=[];
   const results=await phone.scenarios(skill,code,rows.map(r=>r.lines.join('\n')),calls,images,signal,undefined,id);
   if(!Array.isArray(results)||results.length!==rows.length||results.some(r=>!['Pass','Fail','Inconclusive'].includes(r?.result)))throw Error('Incomplete execution results.');
   context.evidence=results.map((r,i)=>({scenario:rows[i].lines.join('\n'),result:r.result,bridgeResult:r.bridgeResult,verification:r.verification,note:r.note}));
   status=suiteVerdict(results);
   batch=suiteBatch(rows,results);
   suiteReview(batch);
  }catch(e){context.error=e.message;status=signal.aborted?'Stopped':'Failed';el('results').textContent=e.message}
  finally{saveRun(id,'Run Gherkin Tests · '+name,start,Date.now()-start,status,calls,context);try{await phone.finish(ticket,id,"gherkin",{batch,status,text:batch?'':el("results").textContent,scope:name})}catch(e){el("results").textContent+=" · "+e.message}controller=null;refresh();el('cancel-suite').hidden=true;if(batch)suiteReview(batch)}
 };
 const turns=[];let turnScope;
 const clearReview=()=>el('trust-review').replaceChildren();
 el('trust-reset').onclick=()=>{
  if(controller||stopped())return;
  try{
   trust.reset();clearReview();el('chat-actions').replaceChildren();refreshOffer=null;
   el('chat-status').textContent='Planning approvals cleared on this browser.';
  }catch{el('chat-status').textContent='Cannot access browser storage.'}
 };
 el('chat-clear').onclick=()=>{
  clearReview();turns.length=0;discardEstimate();refreshOffer=null;
  el('chat-log').replaceChildren();
  el('chat-actions').replaceChildren();
  el('chat-status').textContent='';
  el('chat-input').value='';
  el('chat-input').focus();
 };
 function addMessage(role,text,results){
  const item=document.createElement('article'),title=document.createElement('strong'),body=document.createElement('div');
  item.dataset.author=role==='You'?'user':role==='QA Assistant'?'assistant':'context'
  title.textContent=role;
  if(results?.length)body.innerHTML=results.map(resultView).join('');
  else if(/^\s*(Scenario:|Feature:)/.test(text))body.innerHTML=reading(text);
  else{body.textContent=text;body.style.whiteSpace='pre-wrap'}
  item.append(title,body);el('chat-log').append(item);el('chat-log').scrollTop=el('chat-log').scrollHeight;
 }
 async function offerExecution(plan){
  const area=el('chat-actions'),w=definition();
  const steps=await Promise.all(plan.selected.map(async id=>{
   const source=plan.skills.find(s=>s.id===id),name=id.split('/').pop(),repo=id.slice(0,-name.length-1);
   if(source.isolated){
    const code=await readSkill(repo,source.revision,'skills/'+name+'/run.js');
    if(!/async\s+function\s+run\s*\(/.test(code))throw Error('Invalid entry point for '+id);
    return {isolated:true,code,input:source.input,output:source.output,skill:{name,repo,requiresSkills:source.requiresSkills,revision:source.revision,version:source.version}};
   }
   const inspect=name==='app-inspector',index=inspect?0:w?.steps.findIndex(s=>s.use===name);
   if(index==null||index<0||index===2)throw Error('No executable adapter for '+id);
   const steps=inspect?[{use:name,input:'selected-app',output:'application-map'}]:w.steps;
   let skill;
   const code=await moduleFor({...(inspect?{}:w),steps,skills:[{name:repo,sha:source.revision}]},index,m=>skill=m);
   if(skill.repo!==repo||skill.name!==name||skill.revision!==source.revision)throw Error('Skill revision mismatch. Request a new plan.');
   return {index,inspect,skill,code,output:steps[index].output};
  }));
  validateChatChain(steps);
  for(const [i,step] of steps.entries()){
   const errors=dependencies(step.skill,steps.slice(0,i).map(s=>s.skill));
   if(errors.length)throw Error(step.skill.name+' · '+errors.join(' · '));
  }
  const stepMemory=new WeakMap();
  if(plan.memory){
   for(const step of steps){
    const {skill}=step;
    const memory=await memoryFor(skill,{...plan.memory,tree:plan.memory.trees.get(skill.repo+skill.revision)});
    stepMemory.set(step,memory.context);step.audit=memory.audit;
    addMessage(skill.name,memory.label);
   }
  }
  const manual=document.createElement('textarea');
  if(steps.some(s=>s.isolated)){
   const info=document.createElement('p');info.style.overflowWrap='anywhere';
   info.textContent=steps.map(s=>s.skill.repo+'/'+s.skill.name+' · '+s.skill.version+' · '+s.skill.revision.slice(0,8)+(s.isolated?' · '+s.input+' → '+s.output+' (isolated)':'')).join(' → ');
   area.append(info);
   if(steps[0].isolated){
    try{initialInput(steps[0].input,plan)}catch{
     const label=document.createElement('label');label.textContent='JSON input · '+steps[0].input;
     manual.rows=4;label.append(manual);area.append(label);
    }
   }
  }
  const files=document.createElement('select');
  let featureRows=[];
  if(steps[0].index===3){
   featureRows=plan.featureRows;
   if(!featureRows.length)throw Error('No .feature scenarios in the application repository.');
   files.setAttribute('aria-label','Scenario to execute');
   files.add(new Option('All scenarios in this plan','all'));
   featureRows.forEach((r,i)=>files.add(new Option(r.file+' · '+r.name,String(i))));
   area.append(files);
  }
  if(!steps[0].inspect&&[0,1].includes(steps[0].index)&&!plan.stories.length)throw Error('The plan requires a story from the application repository.');
  const costs=document.createElement('section');area.append(costs);
  const recalculate=()=>{
   const selected=files.selectedIndex>0?[featureRows[files.selectedIndex-1]]:featureRows;
   const jobs=chatJobs(steps,plan.stories.map(s=>s.text),selected.map(r=>r.lines.join('\n')));
   costPanel(costs,jobs,plan.id,'Execution estimate');
  };
  files.onchange=recalculate;refreshOffer=recalculate;recalculate();
  const approve=document.createElement('button');approve.className='primary';approve.textContent='Approve and run';area.append(approve);
  approve.onclick=()=>runQA('plan',async()=>{
   if(controller||stopped())return 'blocked';
   let value;
   if(plan.scope!==currentScope()){el('chat-status').textContent='Mission context changed. Request a new plan.';return 'blocked'}
   if(!!plan.memory!==!!el('qa-context').checked){el('chat-status').textContent='Knowledge setting changed. Request a new plan.';return 'blocked'}
   if(plan.sources!==JSON.stringify(bridge.sources())){el('chat-status').textContent='Sources changed. Request a new plan.';return 'blocked'}
   try{quarantine.check(plan.skills)}catch(e){el('chat-status').textContent=e.message;return 'blocked'}
   if(trust.pending(plan.skills).length){el('chat-status').textContent='Approvals changed. Request a new plan.';return 'blocked'}
   if(steps[0].isolated){
    try{value=initialInput(steps[0].input,plan,manual.value)}catch(e){el('chat-status').textContent=e.message;return 'blocked'}
    manual.disabled=true;
   }
   controller=missionController();const {signal}=controller;
   audit('mission','plan-approval','APPROVE','user',{missionId:plan.id});
   refreshOffer=null;approve.disabled=true;files.disabled=true;el('chat-clear').disabled=el('chat-send').disabled=true;
   let ticket,failed=false,output='',stories=plan.stories,drafts=featureRows.length?(files.selectedIndex===0?featureRows:[featureRows[files.selectedIndex-1]]).map(r=>r.lines.join('\n')):[],results=[];
   const trace=[],calls=[plan.result];let status='Completed';
   try{
    if(bridge.target.value!==plan.target)throw Error('Target changed. Request a new plan.');
if(steps[0].inspect||steps[0].index===3)ticket=phone.begin();
    const verifyContext=()=>{
     quarantine.check(plan.skills)
     if(plan.sources!==JSON.stringify(bridge.sources())||trust.pending(plan.skills).length)throw Error('Sources or approvals changed. Execution blocked.')
     if(plan.scope!==currentScope())throw Error('Mission context changed. Request a new plan.')};
    for(const [,step] of missionSteps(steps,signal)){
     signal.throwIfAborted();if(plan.scope!==currentScope())throw Error('Mission context changed. Request a new plan.');
     verifyContext();
     const {index,inspect,skill,code}=step;
     el('chat-status').textContent='Running · '+skill.name;
     audit('skills','execution','ALLOW','approved',{missionId:plan.id,revision:skill.revision});
     const record={name:skill.name,repo:skill.repo,revision:skill.revision,version:skill.version,qaContext:step.audit};trace.push(record);
     if(step.isolated){
      const result=await executeIsolated(step,value,signal,invoke,stepMemory.get(step));
      value=result.value;output=result.text;record.inputType=step.input;record.outputType=step.output;
      addMessage(skill.name,output);continue;
     }
     if((inspect||index===3)&&!ticket){
      const run=document.createElement('button');run.className='primary';run.textContent='Approve and run on Android';
      if(drafts.length)el('chat-status').innerHTML=reading(drafts.join('\n\n'));else el('chat-status').textContent='Ready for Android';costPanel(costs,[{task:'execute-android',skill,records:drafts}],plan.id,'Android planning estimate');area.append(run);
      try{ticket=await new Promise((ok,no)=>{signal.addEventListener('abort',()=>no(signal.reason),{once:true});run.onclick=()=>{try{signal.throwIfAborted();if(plan.scope!==currentScope())throw Error('Mission context changed. Request a new plan.');ok(phone.begin())}catch(e){no(e)}}})}finally{run.remove()}
     }
     if(inspect){
      const report={missionId:plan.id,runId:crypto.randomUUID(),packageName:plan.target,screens:[],steps:[],calls:[]};
      try{record.evidence=await phone.inspect(code,skill,report,signal,()=>{},verifyContext)}finally{calls.push(...report.calls)}
      record.coverage=report.coverage;if(report.coverage?.partial)status='Inconclusive';output=JSON.stringify(record.evidence,null,2);
     }else if(index===0){
      stories=await invoke(code,{repo:repository()},async op=>{if(op!=='read-stories')throw Error('Unsupported operation');return stories},signal,stepMemory.get(step));
      output=stories.map(s=>s.file).join(', ');
     }else if(index===1){
      const decision=await phone.decision('prepare-gherkin',skill,stories.map(s=>s.text),calls,signal,plan.id);
      drafts=await invoke(code,decision.items.map((text,i)=>({...stories[i],text,name:text.match(/^Scenario: (.+)/m)?.[1]})),undefined,signal,stepMemory.get(step));
      output=drafts.join('\n\n');
     }else if(index===3){
      if(!drafts.length)throw Error('No approved scenarios for '+skill.name);
      const rows=await phone.scenarios(skill,code,drafts,calls,[],signal,undefined,plan.id,undefined,verifyContext);
      if(!Array.isArray(rows)||rows.length!==drafts.length||rows.some(r=>!['Pass','Fail','Inconclusive'].includes(r.result)))throw Error('Incomplete scenario execution results.');
      results=rows.map((r,i)=>({...r,scenario:drafts[i]}));record.evidence=results;
      failed ||= rows.some(r=>r.result==='Fail');if(suiteVerdict(rows)==='Inconclusive')status='Inconclusive';output=rows.map(r=>r.result+' · '+r.note).join('\n');
     }else{
      if(!results.length)throw Error('No execution results for '+skill.name);
      output=await invoke(code,{rows:results,revision:skill.revision,appRevision:''},undefined,signal,stepMemory.get(step));
     }
     value=inspect?record.evidence:index===0?stories:index===1?drafts:index===3?{rows:results,revision:skill.revision,appRevision:''}:output;
     addMessage(skill.name,output,!inspect&&index===3?results:null);
    }
    if(failed)status='Failed';
   }catch(e){status=signal.aborted?'Stopped':'Failed';output=e.message;addMessage('QA Assistant',output)}
   finally{
    const data={status,text:output,prompt:plan.prompt,qaSources:plan.audit};
    try{saveRun(plan.id,'Mission Chat',plan.start,Date.now()-plan.start,status,calls,{target:plan.target,steps:trace,evidence:data});if(ticket)await phone.finish(ticket,plan.id,'plan',data)}
    catch(e){addMessage('QA Assistant',e.message)}
    controller=null;el('chat-clear').disabled=el('chat-send').disabled=false;el('chat-status').textContent=status;area.replaceChildren();
   }
  return {Completed:'completed',Stopped:'cancelled',Inconclusive:'partial'}[status]||'failed'
  })
 }
 const currentScope=()=>JSON.stringify([scopeFor(bridge,[]),applicationSource(),!!el('qa-context').checked]);
 async function present({prompt,id,start,target,skills,stories,featureRows,audit,useQA,record,snapshot,priorRuns,scope,heldCount=0},result,trees){
   const {answer,selected,status,missing}=result;
   if(!['ready','blocked','clarification'].includes(status)||typeof answer!=='string'||!Array.isArray(missing)||!Array.isArray(selected)||selected.some(id=>!skills.some(s=>s.id===id)))throw Error('The response references an unavailable skill. Please retry.');
   if(status==='ready'&&(!selected.length||missing.length||new Set(selected).size!==selected.length||!Array.isArray(result.inputs)))throw Error('Incomplete skill coverage. Execution blocked.')
   const polish=/[ąćęłńóśźż]|\b(przetestuj|zrob|sprawdz|uruchom|napisz|wykonaj|stworz|dodaj|pobierz|otworz|zmapuj|kliknij|czy|jak|mi|aplikacje)\b/i.test(prompt)
   const gaps=[...new Set(missing)].map(x=>String(x).replace(/[\r\n]+/g,' ').slice(0,200))
   const reply=status==='blocked'?
    (polish?'Brak pełnego pokrycia. Żaden krok nie zostanie wykonany.':'Incomplete coverage. No steps will run.')+
    (gaps.length?'\n\n'+(polish?'Proponuję utworzyć skill do obsługi:':'Suggested new skill capabilities:')+'\n• '+gaps.join('\n• '):'')+
    (heldCount?'\n'+(polish?'Sprawdź też kwarantannę w Sources.':'Check quarantined skills in Sources.'):''):
    answer+(selected.length?'\n\nSkills: '+selected.join(', '):'')
   addMessage('You',prompt);addMessage('QA Assistant',reply);turns.push({prompt,reply});
   el('chat-input').value='';el('chat-status').textContent='';
   saveRun(id,'Mission Chat',start,Date.now()-start,status==='blocked'?'Blocked':status==='clarification'?'Needs clarification':'Proposal ready',[result],{target,steps:skills.filter(s=>selected.includes(s.id)).map(s=>({name:s.id,version:s.version,revision:s.revision})),evidence:{prompt,reply,qaSources:audit}});
   if(status==='ready'){try{if(snapshot!==JSON.stringify(bridge.sources())||trust.pending(skills).length)throw Error('Sources or approvals changed. Request a new plan.');quarantine.check(skills);await offerExecution({scope,memory:useQA?{trees,docs:JSON.parse(record).qaKnowledge||[],runs:priorRuns,query:prompt}:null,sources:snapshot,id,start,target,selected,skills,stories:stories.filter((_,i)=>result.inputs.includes("s"+i)),featureRows:featureRows.filter((_,i)=>result.inputs.includes("f"+i)),prompt,result,audit})}catch(e){el('chat-actions').replaceChildren();el('chat-status').textContent='Execution blocked · '+e.message;saveRun(id,'Mission Chat',start,Date.now()-start,'Blocked',[result],{target,error:e.message,evidence:{prompt,reply,qaSources:audit}})}}
 }
 el('chat-input').addEventListener('keydown',event=>{
  if(event.key!=='Enter'||event.shiftKey||event.isComposing||event.repeat)return
  event.preventDefault()
  if(!el('chat-send').disabled&&!controller)el('chat-form').requestSubmit(el('chat-send'))
 })
 el('chat-form').onsubmit=async event=>{
  event.preventDefault();
  const input=el('chat-input'),prompt=input.value.trim();
  if(!prompt||controller)return;
  const preview=event.submitter?.id==='plan-estimate';

  const prepare=async()=>{
  if(!preview){el('chat-actions').replaceChildren();refreshOffer=null}
  discardEstimate();
  controller=missionController();el('chat-clear').disabled=el('chat-send').disabled=true;input.readOnly=true;
  const start=Date.now(),target=bridge.target.value,calls=[];
  try{
   const scope=currentScope();
   if(turnScope!==scope){turns.length=0;turnScope=scope}
   el('chat-status').textContent='Reading configured skills…';
   clearReview();
   const sources=bridge.sources().filter(s=>s.kind!=='knowledge');
   const snapshot=JSON.stringify(bridge.sources());
   const trees=new Map();
   const groups=await Promise.allSettled(sources.map(async source=>{
    const {sha,tree}=await skillTree(source);
    trees.set(source.name+sha,tree.tree);
    return indexSkills(source,sha,tree,definition(),readSkill);
   }));
   const indexes=groups.filter(g=>g.status==='fulfilled').map(g=>g.value);
   const all=indexes.flatMap(g=>g.skills);
   if(!all.length&&groups.some(g=>g.status==='rejected'))throw Error('Catalogue unavailable. No model called. '+groups.filter(g=>g.status==='rejected').map(g=>g.reason?.message||'Read failed').join(' · '));
   const saved=quarantine.savedApprovals(all);
   el('chat-status').textContent='Skill Validator · Checking revisions…';
   await validateAll(saved,readSkill,invoke,definition());
   if(snapshot!==JSON.stringify(bridge.sources()))throw Error('Sources changed. Review again.');
   const {approved,held,rejected}=quarantine.partition(all);
   if(!preview&&all.length&&!approved.length){
    el('chat-status').textContent='Verify and activate a skill in Sources, then send again. No model called.';
    return 'blocked';
   }
   const skills=shortlist(approved,prompt);
   const registryInfo=all.length+' found · '+held.length+' quarantined · '+rejected.length+' rejected · '+approved.length+' available · '+skills.length+' selected for planning · '+indexes.reduce((n,g)=>n+g.reused,0)+' reused'+(indexes.some(g=>!g.persisted)?' · temporary index':'');
   if(!preview&&all.length)addMessage('Catalogue',registryInfo+(skills.length<all.length?' · Specify repo/skill in your prompt to narrow results.':''));
   if(all.length&&!skills.length)throw Error('No eligible skills. Open Sources and check approvals and dependencies.');
   const skipped=groups.flatMap((g,i)=>g.status==='rejected'?[sources[i].name]:[]);
   if(!preview&&skipped.length)addMessage('Catalogue','Unavailable sources · '+skipped.join(', '));
   if(!skills.length){
    if(preview){el('chat-status').textContent='No executable skills found. No model request.';return}
    const reply='No executable skills. Add a skill for this task in Sources and approve its revision. Nothing was run.';
    addMessage('You',prompt);addMessage('QA Assistant',reply);turns.push({prompt,reply});input.value='';el('chat-status').textContent='';
    saveRun(crypto.randomUUID(),'Mission Chat',start,Date.now()-start,'Blocked',[],{target,steps:[],evidence:{prompt,reply}});return 'blocked';
   }
   if(!preview){
    const waiting=trust.pending(skills);
    if(waiting.length){
     el('chat-status').textContent=waiting.length+' revisions need review. No model called.';
     trust.review(el('trust-review'),waiting,allow=>{
      clearReview();
      if(!allow){el('chat-status').textContent='Cancelled. No model called.';return}
      if(snapshot!==JSON.stringify(bridge.sources())){el('chat-status').textContent='Sources changed. Send again to review.';return}
      try{
       trust.grant(waiting);
       el('chat-status').textContent='Approved for planning. Press Send to continue.';
      }catch{el('chat-status').textContent='Cannot save approvals. Check browser storage.'}
     });
     return 'blocked';
    }
   }
   const useQA=el('qa-context').checked;
   const [storyLookup,featureLookup,knowledgeLookup]=applicationSource()?await Promise.allSettled([findStories(prompt),approvedFiles(),useQA?priorKnowledge(target):[]]):[];
   const stories=storyLookup?.value||[],featureRows=(featureLookup?.value||[]).flatMap(f=>scenarios(f.text,'Selected files',f.name));
   const inventory=[...stories.map((s,i)=>({id:'s'+i,file:s.file,summary:s.text.slice(0,500)})),...featureRows.map((r,i)=>({id:'f'+i,file:r.file,name:r.name,tags:r.tags}))];

   const base={prompt,conversation:turns.slice(-8),repository:applicationSource(),inventory,priorRuns:(knowledgeLookup?.value||[]).map(counts),lookupErrors:[storyLookup,featureLookup,knowledgeLookup].filter(r=>r?.status==='rejected').map(r=>r.reason.message),target,bridgeConnected:bridge.connected(),catalogue:skills};
   const {record,audit}=await qaContext(base,useQA?bridge.sources():[],readSkill);
   const summary=useQA?'QA knowledge · '+(audit.length?audit.map(a=>a.repo+'/'+a.path+' '+(a.revision||'').slice(0,7)+' · '+a.status+(a.characters?' ('+a.characters+' chars)':'')).join('\n'):'No QA sources configured in Connect → Sources.'):'';
   if(!preview&&summary)addMessage('Context',summary);
   if(record.length>96000)throw Error('The catalogue and conversation exceed the model input limit.');
   if(preview){
    costPanel(el('planning-cost'),[{task:'mission-chat',records:[record],extra:150}],null,'Planning only');
    el('chat-status').textContent=registryInfo+' · No model called. Send to create a plan and estimate execution.';return;
   }
   const field=id=>document.getElementById(id).value;
   const headers={'Content-Type':'application/json'},key=field('model-engine')==='ollama'?'':field('mission-model-key').trim();
   if(key)headers['x-project-openai-key']=key;
   el('chat-status').textContent='Preparing a test approach…';
   quarantine.check(skills);
   if(scope!==currentScope()||snapshot!==JSON.stringify(bridge.sources())||trust.pending(skills).length)throw Error('Sources or approvals changed. Send again.');
   calls.push({});
   const id=crypto.randomUUID();
   const payload={missionId:id,task:'mission-chat',provider:field('model-engine'),mode:field('model-route'),model:field('model-id'),skill:'Create an executable plan for the testing goal. Use inventory IDs for its inputs; orchestrator discovery and UI approval are already provided.',stories:[record]};
   const context={scope,prompt,id,start,target,skills,stories,featureRows,audit,useQA,record,snapshot,priorRuns:knowledgeLookup?.value||[],heldCount:held.length};
   controller.signal.throwIfAborted()
   const response=await modelFetch('/api/model-task',{method:'POST',headers,redirect:'error',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(70000)]),body:JSON.stringify(payload)});
   const result=await response.json();calls[0]=result;if(!response.ok)throw Error(result.error||'Planning failed.');
   if(scope!==currentScope())throw Error('Mission context changed. Request a new plan.');
   controller.signal.throwIfAborted()
   await present(context,result,trees);
   return result.status==='blocked'?'blocked':'completed'
  }catch(error){if(controller.signal.aborted){el('chat-status').textContent='Stopped';return 'cancelled'}el('chat-status').textContent=error.message;if(!preview)saveRun(crypto.randomUUID(),'Mission Chat',start,Date.now()-start,'Failed',calls,{target,error:error.message,evidence:{prompt}});return 'failed'}
  finally{controller=null;el('chat-clear').disabled=el('chat-send').disabled=false;input.readOnly=false;input.focus()}
  }
  return preview?prepare():runQA('plan',prepare)
 };
 return {cancel:()=>controller?.abort(),restore(data){if(data.prompt){addMessage("You",data.prompt);addMessage(data.status,data.text);return}el("results").textContent=data.text;el("suite").value=data.scope;if(data.batch)suiteReview(data.batch)},running:()=>!!controller,show(mode){if(mode==="plan"&&!controller)refreshOffer?.();if(mode==="gherkin")refresh();host.hidden=!['gherkin','plan'].includes(mode);for(const section of host.children)section.hidden=section.dataset.page!==mode}};
}
