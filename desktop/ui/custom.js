import {runQA} from './assistants.js'
import {audit} from './security-audit.js';
import {missionController,stopped} from './safety-stop.js';
import {showValue} from './result-view.js';
import {resolveReplay} from './replay.js';
import {applicationRepo} from './source-config.js';
import {missionSteps,completion,suiteVerdict} from './mission-engine.js';
import {optionsFor,deferredDevice,askPlan} from './replan.js';
import {preflight,alternative} from './contracts.js';
import {missionControls} from './mission-state.js';
import {costPanel} from './cost-preview.js';
import {restoreTarget,recovery,scopeFor,checkScope} from './checkpoints.js';
import {localMemory} from './skill-memory.js';
import {qaContext} from './qa-context.js';
import {workflowFiles,compileWorkflow} from './workflow-catalog.js';
import {skillTree} from './runtime.js';

import {iconButton} from './ui-icons.js';
import {read,invoke} from './runtime.js';
import {scenarios} from './missions.js';

import {saveRun} from './run-history.js';

async function discover(source){
 const {sha,tree}=await skillTree(source);
 const available=new Set(tree.tree.filter(e=>e.type==='blob').map(e=>e.path));
 const paths=tree.tree.filter(e=>e.type==='blob'&&/^skills\/[a-z0-9-]+\/runtime\.json$/.test(e.path));
 const skills=await Promise.all(paths.map(async e=>{
  const m=JSON.parse(await read(source.name,sha,e.path)),id=e.path.split('/')[1];
  if(m.id!==id||m.runtime!=='isolated-js-v1'||m.entry!=='run.js'||typeof m.input!=='string'||typeof m.output!=='string'||!Array.isArray(m.capabilities))return null;
  if(m.capabilities.length&&!['["android"]','["android-exploration"]'].includes(JSON.stringify(m.capabilities)))return null;
  return {...m,missingFiles:['run.js',...(m.capabilities.length?['SKILL.md']:[])].filter(f=>!available.has('skills/'+id+'/'+f)),key:source.name+'/'+id,repo:source.name,sha};
 }));
 return {skills,files:workflowFiles(tree,source.name,sha).filter(f=>f.path!=='workflows/android-stories.json')};
}
import {authorize} from './offline.js';
export function customMission(root,bridge,workflow,settings,phone,openStories){
 const host=document.createElement('section');root.after(host);host.className='panel wf-detail custom-editor';host.hidden=true;
 host.innerHTML='<h2>Workflow blocks</h2><fieldset><label><input type="checkbox" style="width:auto" data-memory> Use QA knowledge · share documents, lessons and matching run summaries with skills and the selected model</label><label>Repository workflows<select data-workflows style="width:100%;min-width:0"></select></label><p data-summary role="status" style="overflow-wrap:anywhere"></p><button class="secondary" data-load disabled>Load workflow</button><label>Block<select data-block></select></label><div class="paired-actions"><button class="primary" data-add>Add block</button> <button class="secondary" data-refresh>Reload sources</button></div><p data-info role="status"></p></fieldset><ol class="wf-track"></ol><button data-stop hidden>Stop run</button><p data-state role="status"></p><div data-result style="white-space:pre-wrap;overflow-wrap:anywhere"></div><section data-gate hidden><h3></h3><label>Review step data (JSON)<textarea rows="7"></textarea></label><button data-approve>Approve and continue</button> <button data-revise>Apply correction and review</button> <button data-reject>End mission</button></section>';
 const el=q=>host.querySelector(q),select=el('[data-block]'),editor=el('ol'),gate=el('[data-gate]'),state=el('[data-state]'),preview=el('[data-result]');
 const builtin={gherkin:'Load Gherkin',json:'Load JSON',gate:'Human decision · Review and approve'};
 let blocks=[],catalog=new Map(),sourceKey,epoch=0,controller,decision;
 try{const saved=JSON.parse(localStorage.getItem('qa-custom-blocks')||'[]');if(Array.isArray(saved))blocks=saved.filter(b=>b&&typeof b.key==='string')}catch{}
 function persist(edited=true){if(edited)for(const block of blocks)if(block.workflow)block.workflow.modified=true;deferred=null;machine.reset();if(resumed)progress.release();resumed=null;states=[];nextIndex=0;localStorage.setItem('qa-custom-blocks',JSON.stringify(blocks));draw()}
 let checkedRecovery=false,loading=true,states=[],nextIndex=0,advance;
 const inputs=new WeakMap();
 let mobileTicket=null,resumed=null,liveId,liveInput;
 const customScope=items=>scopeFor(bridge,items.map(b=>[b.key,catalog.get(b.key)?.sha]));
 const progress=recovery('custom',(data,automatic)=>{
  if(automatic&&(host.hidden||resumed||nextIndex||JSON.stringify(blocks)!==JSON.stringify(data.blocks)))throw Error('Use Resume to restore the saved workflow.');
  if(controller||loading)throw Error('Wait for the catalogue and finish any active run first.');
  checkScope(data.scope,customScope(data.blocks));
  if(!data.nextIndex||data.nextIndex>=data.blocks.length)throw Error('Invalid saved step.');
  if(!automatic&&blocks.length&&!confirm('Restore the saved workflow in this editor?'))throw Error('Restore cancelled.');
  blocks=data.blocks;states=data.states;nextIndex=data.nextIndex;resumed=data;
  el('[data-memory]').checked=false;
  machine.ready('Step '+(nextIndex+1)+' of '+blocks.length,blocks[nextIndex].key==='gate',null);state.textContent='Review step '+(nextIndex+1);preview.textContent=JSON.stringify(data.value,null,2);draw();
 },data=>{
  if(controller||loading)throw Error('Wait for the current run or source refresh to finish before resuming.');
  return restoreTarget(data,bridge,'custom');
 });
 host.prepend(progress.panel);
 const machine=missionControls(progress,locked=>{
  for(const node of [editor,el('fieldset'),el('[data-stop]'),gate])node.inert=locked;
 });
 machine.reset();
 const report=document.createElement('section'),heading=document.createElement('strong'),details=document.createElement('div');
 report.className='panel';report.style.cssText='margin:12px 0;overflow-wrap:anywhere';
 report.setAttribute('role','status');report.append(heading,details);editor.before(report);
 const proposal=document.createElement('section');
 proposal.className='panel';proposal.hidden=true;proposal.style.overflowWrap='anywhere';
 proposal.setAttribute('aria-live','polite');report.after(proposal);
 const environment=()=>({target:bridge.target.value,android:bridge.connected()&&!!bridge.target.value,scenarioType:workflow()?.steps?.[3]?.input});
 let deferred=null,logDecision;
 function inspect(items=blocks,start=0){
  return preflight(items,catalog,{android:bridge.connected()&&!!bridge.target.value,scenarioType:workflow()?.steps?.[3]?.input,start});
 }
 function checkPlan(){
  if(loading)deferred=null;
  const {errors,devices}=inspect(blocks,Math.max(0,nextIndex));
  heading.textContent='Skill contracts · '+(!blocks.length?'Add a block':loading?'Checking…':errors.length?'Blocked':'Ready');
  details.replaceChildren();
  for(const text of errors.length?errors:blocks.length?[blocks.length+' steps · '+(devices.length?'Android approval required at '+devices.join(', '):'No device access')]:[]){
   const line=document.createElement('small');line.style.display='block';line.textContent=text;details.append(line);
  }
  if(!loading&&errors.length&&nextIndex>=0){
   const env=environment(),boundary=deferredDevice(blocks,catalog,nextIndex,env);
   const signature=JSON.stringify([customScope(blocks),blocks,boundary]);
   if(boundary&&deferred===signature){
    heading.textContent='Android deferred · stop before step '+boundary;
    return true;
   }
   if(boundary){
    const note=document.createElement('p'),approve=document.createElement('button');
    note.textContent='Replan · continue through step '+(boundary-1)+' only. Keep all approvals. Reconnect the same target before step '+boundary+'. No extra AI cost. Later steps may remain blocked.';
    approve.className='secondary';approve.textContent='Approve partial plan';
    approve.onclick=()=>{
     if(machine.locked||nextIndex<0||signature!==JSON.stringify([customScope(blocks),blocks,deferredDevice(blocks,catalog,nextIndex,environment())]))return draw();
     deferred=signature;
     if(controller)logDecision?.(boundary);
     draw();
    };
    details.append(note,approve);
   }else if(devices.includes(nextIndex+1)&&!env.android){
    const retry=document.createElement('button');retry.className='secondary';retry.textContent='Recheck Android connection';
    retry.onclick=draw;details.append(retry);
   }
  }
  return !loading&&!errors.length;
 }
 function draw(){
  checkPlan();
  editor.replaceChildren();
  blocks.forEach((b,i)=>{
   const li=document.createElement('li');li.className='wf-card'+(b.key==='gate'?' review':'');
   const number=document.createElement('span'),title=document.createElement('strong'),tools=document.createElement('div');
   number.className='wf-num';number.textContent=String(i+1).padStart(2,'0');
   title.className='wf-title';title.textContent=builtin[b.key]||catalog.get(b.key)?.id||b.key.split('/').pop();
   const skill=catalog.get(b.key),available=Boolean(builtin[b.key]||(skill&&(!b.revision||b.revision===skill.sha)));
   const badge=document.createElement('span'),io=document.createElement('span'),origin=document.createElement('span');
   const blocked=!available&&!loading;
   badge.className='wf-state';badge.textContent=states[i]||(blocked?'Blocked':!available?'Checking':b.key==='gate'?'Approval':'Ready');
   if(['Blocked','Failed'].includes(badge.textContent))li.classList.add('blocked');
   if(badge.textContent==='Inconclusive')li.classList.add('review');
   if(badge.textContent==='Done'){li.classList.add('done');number.textContent='✓'}
   io.className='wf-io';
   function lamp(value,text){
    const indicator=document.createElement('span');indicator.className='lamp '+(value==null?'idle':value?'yes':'no');indicator.textContent=text;io.append(indicator);
   }
   lamp(available?true:loading?null:false,builtin[b.key]?'Built-in':available?'Source loaded':loading?'Checking source':'Source unavailable');
   if(skill?.capabilities.some(c=>c.startsWith('android')))lamp(bridge.connected()&&Boolean(bridge.target.value),'Android adapter');
   if(skill)io.append(skill.input+' → '+skill.output);
   origin.className='skill-ref';origin.textContent=skill?['GitHub · '+skill.repo,skill.version&&'v'+skill.version,skill.sha.slice(0,8)].filter(Boolean).join(' · '):builtin[b.key]?'QA Orchestrator':'GitHub · '+b.key.split('/').slice(0,-1).join('/');
   tools.className='block-tools';li.append(number,title);if(badge.textContent!=='Ready')li.append(badge);li.append(io,origin);
   if(b.key==='gate'){
    const question=document.createElement('input');question.value=b.question||'';question.placeholder='Decision question';question.setAttribute('aria-label','Decision question');question.disabled=!!controller;question.onchange=()=>{b.question=question.value;persist()};li.append(question);
   }
   for(const [label,offset] of [['Move up',-1],['Move down',1],['Remove',0]]){
    const button=document.createElement('button');button.className='secondary wf-icon';iconButton(button,offset===0?'trash':offset<0?'up':'down',label+' · '+title.textContent);button.disabled=!!controller||i+offset<0||i+offset>=blocks.length;
    button.onclick=()=>{blocks.splice(i,1);if(offset)blocks.splice(i+offset,0,b);persist()};tools.append(button);
   }
   li.append(tools);
   if(i===nextIndex){
    if(b.key==='gherkin'||b.key==='json'){
     const input=document.createElement('textarea');input.rows=4;input.placeholder=b.key==='gherkin'?'Paste Gherkin scenarios':'Paste JSON';input.setAttribute('aria-label',input.placeholder);
     input.value=inputs.get(b)||'';input.oninput=()=>inputs.set(b,input.value);li.append(input);
    }
    if(!host.hidden&&!mobileTicket&&skill?.capabilities.some(c=>c.startsWith('android')))phone.prepare();
    const action=document.createElement('button');action.className='primary step-action';
    action.textContent=b.key==='gate'?'Review':(builtin[b.key]||'Execute step');
    action.disabled=!!controller&&!advance;
    action.onclick=()=>{
     if(!checkPlan()){report.scrollIntoView({block:'center'});return}
     if(skill?.capabilities.some(c=>c.startsWith('android'))){
      try{mobileTicket=phone.begin()}catch(e){state.textContent=e.message;return}
     }
     if(advance){const resume=advance;advance=null;resume()}else if(!controller)runQA('custom',runSteps)};
    if(skill?.capabilities.some(c=>c.startsWith('android'))){
     const box=document.createElement('section');li.append(box);
     const value=controller?liveInput:resumed?.value;
     const explore=skill.capabilities.includes('android-exploration');
     const records=!explore&&Array.isArray(value)?value.filter(s=>typeof s==='string'):[];
     costPanel(box,[{task:explore?'inspect-app':'execute-android',skill,records,repeat:explore?6:1,extra:(explore?3800:1500)+(el('[data-memory]').checked?3000:0)}],controller?liveId:resumed?.id,'This step · AI estimate');
    }
    li.append(action);
   }
   editor.append(li);
  });
 }
 function options(){select.replaceChildren();for(const [key,name] of Object.entries(builtin))select.add(new Option(name,key));for(const m of catalog.values())select.add(new Option(m.key+' · '+m.input+' → '+m.output,m.key))}
 const chooser=el('[data-workflows]'),load=el('[data-load]'),summary=el('[data-summary]');
 let files=[],candidate,request=0;
 const alternatives=document.createElement('div');summary.after(alternatives);
 async function suggest(doc,file,token){
  alternatives.replaceChildren();
  if(!doc?.steps?.length)return;
  const search=document.createElement('button');search.className='secondary';search.textContent='Find compatible workflows';alternatives.append(search);
  search.onclick=async()=>{
   search.disabled=true;let count=0,unknown=0;
   for(const [i,f] of files.entries()){
    if(token!==request)return;
    if(f===file)continue;
    let other;
    try{other=JSON.parse(await read(f.repo,f.sha,f.path))}catch{unknown++;continue}
    if(token!==request)return;
    try{
     if(!alternative(doc,other))continue;
     const plan=compileWorkflow(other,f,catalog,workflow());
     if(plan.stories||inspect(plan.blocks).errors.length)continue;
     const pick=document.createElement('button');pick.className='secondary';
     pick.textContent='Review '+other.id+' · '+f.repo+' · '+f.path;
     pick.onclick=()=>{chooser.value=String(i);chooser.onchange()};
     alternatives.append(pick);count++;
    }catch{}
   }
   search.textContent=count+' matching contracts · verify purpose'+(unknown?' · unreadable files '+unknown:'');
  };
 }
 function resetPicker(){
  alternatives.replaceChildren();request++;candidate=null;load.disabled=true;summary.textContent='';
  chooser.replaceChildren(new Option('Choose a workflow…',''));
  files.forEach((f,i)=>chooser.add(new Option(f.repo+' · '+f.path.slice(10),String(i))));
  chooser.disabled=!files.length;
 }
 chooser.onchange=async()=>{
  let doc;alternatives.replaceChildren();const token=++request,file=files[chooser.value];
  candidate=null;load.disabled=true;summary.textContent='';
  if(!file)return;
  summary.textContent='Checking workflow…';
  try{
   doc=JSON.parse(await read(file.repo,file.sha,file.path));
   if(token!==request)return;
   candidate=compileWorkflow(doc,file,catalog,workflow());
   if(candidate.blocks.length)candidate.blocks[0].workflow={id:doc.id,repo:file.repo,revision:file.sha,version:doc.version};
   summary.textContent=[doc.id,doc.version&&'v'+doc.version,file.sha.slice(0,8),doc.steps.map(s=>s.use).join(' → ')].filter(Boolean).join(' · ');
   load.textContent=candidate.stories?'Open Test user stories':'Load workflow';
   load.disabled=false;
   if(!candidate.stories){
    const issues=inspect(candidate.blocks).errors;
    if(issues.length){summary.textContent+=' · '+issues.join(' · ');suggest(doc,file,token)}
   }
  }catch(e){if(token===request){summary.textContent='Blocked · '+e.message;suggest(doc,file,token)}}
 };
 load.onclick=()=>{
  if(!candidate||controller||loading)return;
  if(sourceKey!==JSON.stringify(bridge.sources().filter(s=>s.kind!=='knowledge')))return refresh();
  if(candidate.stories)return openStories();
  if(blocks.length&&!confirm('Replace the current Custom workflow and its inputs?'))return;
  blocks=candidate.blocks.map(b=>({...b}));resumed=null;preview.textContent='';
  state.textContent='Workflow loaded · review each step before running.';persist(false);
 };
 async function refresh(){
  const stamp=++epoch,sources=bridge.sources().filter(s=>s.kind!=='knowledge');sourceKey=JSON.stringify(sources);
  loading=true;files=[];resetPicker();catalog.clear();options();draw();el('[data-info]').textContent='Loading skills…';
  const results=await Promise.allSettled(sources.map(discover));if(stamp!==epoch)return;
  const errors=[];results.forEach((r,i)=>{if(r.status==='rejected')errors.push(sources[i].name+' · '+r.reason.message);else {files.push(...r.value.files);for(const m of r.value.skills.filter(Boolean))catalog.set(m.key,m)}});
  loading=false;resetPicker();options();draw();
  if(!stopped()&&!checkedRecovery&&!host.hidden&&!resumed&&!controller){checkedRecovery=true;void progress.auto()}
  el('[data-info]').textContent=[catalog.size+' executable skills',files.length+' workflows',...errors].join(' · ');
 }
 el('[data-add]').onclick=()=>{blocks.push({key:select.value,revision:catalog.get(select.value)?.sha,version:catalog.get(select.value)?.version,question:select.value==='gate'?'Approve this result?':''});persist()};
 el('[data-refresh]').onclick=refresh;
 el('[data-stop]').onclick=()=>{controller?.abort();advance?.();advance=null;decision?.reject(Error('Stopped'))};
 el('[data-reject]').onclick=()=>el('[data-stop]').click();
 function review(question,value){
  gate.hidden=false;gate.querySelector('h3').textContent=question||'Approve this result?';
  gate.querySelector('textarea').value=JSON.stringify(value,null,2);
  return new Promise((resolve,reject)=>{decision={resolve,reject}}).finally(()=>{decision=null;gate.hidden=true});
 }
 function reviewed(approve){
  try{const value=JSON.parse(gate.querySelector('textarea').value);showValue(preview,value);if(approve)decision.resolve(value);else state.textContent='Correction applied · awaiting approval'}
  catch{state.textContent='Enter valid JSON before continuing.'}
 }
 el('[data-approve]').onclick=()=>reviewed(true);el('[data-revise]').onclick=()=>reviewed(false);
 async function runSteps(){
  if(controller||machine.locked||stopped())return;
  machine.begin('Checking workflow');
  controller=missionController();const {signal}=controller;
  signal.addEventListener('abort',()=>{advance?.();advance=null;decision?.reject(Error('Stopped'))},{once:true});
  el('fieldset').disabled=true;el('[data-stop]').hidden=false;preview.textContent='';
  const checkpoint=resumed;resumed=null;
  const runTarget=checkpoint?.runTarget||bridge.target.value,calls=checkpoint?.calls||[],trace=checkpoint?.trace||[],start=checkpoint?.start||Date.now(),id=checkpoint?.id||crypto.randomUUID();
  const build=sessionStorage.getItem('qa-installed-build:'+runTarget);
  const execution=()=>({target:runTarget,build,
   localReplay:{route:routeKey(),blocks:blocks.map(b=>{
    const m=catalog.get(b.key);
    return {key:b.key,scope:b.scope,question:b.question,input:b.input,output:b.output,workflow:b.workflow,contractIn:m?.input,contractOut:m?.output,capabilities:m?.capabilities};
   })},workflow:blocks.find(b=>b.workflow)?.workflow,
   plan:blocks.map(b=>({key:b.key,version:b.version||catalog.get(b.key)?.version,revision:b.revision||catalog.get(b.key)?.sha})),steps:trace});
  liveId=id;liveInput=checkpoint?.value;
  let status='Completed',value=checkpoint?.value??null,failed=checkpoint?.failed||false,activeIndex=-1;states=checkpoint?.states||[];draw();
  try{
   let scope=checkpoint?.scope||customScope(blocks);
   checkScope(scope,customScope(blocks));
   const savePoint=(nextIndex,devicePending=false)=>progress.save(id,{id,start,runTarget,calls,trace,value,failed,states,blocks,nextIndex,scope,devicePending},nextIndex+1);
   if(!blocks.length)throw Error('Add at least one block.');
   for(const block of blocks){const skill=catalog.get(block.key);if(skill)authorize(skill)}
   const issues=inspect(blocks,checkpoint?.nextIndex||0).errors;
   logDecision=boundary=>trace.push({name:'Defer Android',decision:'Approved',untilStep:boundary-1,at:Date.now()});
   if(issues.length){
    const boundary=deferredDevice(blocks,catalog,checkpoint?.nextIndex||0,environment());
    if(!boundary||deferred!==JSON.stringify([scope,blocks,boundary]))throw Error(issues.join(' · '));
    logDecision(boundary);
   }
   const useMemory=el('[data-memory]').checked;
   const docs=useMemory?JSON.parse((await qaContext({prompt:blocks.map(b=>b.key).join(' ')},bridge.sources(),read)).record).qaKnowledge||[]:[];
   for(const [i,b] of missionSteps(blocks,signal,checkpoint?.nextIndex||0)){
    if(i>(checkpoint?.nextIndex||0)){
     liveInput=value;nextIndex=i;state.textContent='Ready for step '+(i+1);
     machine.ready('Step '+(i+1)+' of '+blocks.length,b.key==='gate',()=>savePoint(i));
     await new Promise(resolve=>{advance=resolve;draw()});
     machine.begin('Step '+(i+1)+' of '+blocks.length);signal.throwIfAborted();
    }
    checkScope(scope,customScope(blocks));
    if(progress.version(id))await savePoint(i);
    signal.throwIfAborted();
    nextIndex=-1;activeIndex=i;states[i]=b.key==='gate'?'Approval':'Running';draw();signal.throwIfAborted();state.textContent='Step '+(i+1)+' · '+(builtin[b.key]||b.key);
    let current=b;
    while(true){
    const skill=catalog.get(current.key);
    const record={step:i+1,name:skill?.id||b.key,repo:skill?.repo,version:skill?.version,revision:skill?.sha};trace.push(record);
    try{
    if(b.key==='gate'){record.question=b.question;record.decision='Pending';machine.gate();value=await review(b.question,value);machine.approved();audit('mission','custom-gate','APPROVE','user',{missionId:id});record.decision='Approved'}
    else if(b.key==='json'||b.key==='gherkin'){
     const text=inputs.get(b)||'';
     value=b.key==='json'?JSON.parse(text):scenarios(text,'Selected files','Input').map(s=>s.lines.join('\n'));
     if(b.key==='gherkin'&&!value.length)throw Error('Add a Scenario to the Gherkin input.');
    }else{
     const m=skill,base='skills/'+m.id+'/';
     const memory=useMemory?await localMemory(m,docs,runTarget,id,(JSON.stringify(value)||'').slice(0,2000)):null;
     if(memory){record.qaContext=memory.audit;state.textContent+=' · '+memory.label}
     authorize(m);
     const code=await read(m.repo,m.sha,base+'run.js');signal.throwIfAborted();
     const verifyContext=()=>checkScope(scope,customScope(blocks));
     verifyContext();authorize(m);
     if(m.capabilities.includes('android-exploration')){
      const target=bridge.target.value;
      const instructions=await read(m.repo,m.sha,base+'SKILL.md');
      const report={missionId:id,runId:crypto.randomUUID(),packageName:target,steps:[],screens:[],calls:[]};
      if(progress.version(id))await savePoint(i,true);
      try{value=await phone.inspect(code,{...m,instructions,context:memory?.context},report,signal,()=>{},verifyContext)}finally{calls.push(...report.calls)}
      record.coverage=report.coverage;if(report.coverage?.partial)states[i]='Inconclusive';record.evidence=value;
     }else if(m.capabilities.includes('android')){
      const target=bridge.target.value;if(!bridge.connected()||!target)throw Error('Connect Android adapter and select the target.');
      if(!Array.isArray(value)||!value.length||value.length>30||!value.every(s=>typeof s==='string'&&s.trim()))throw Error('Expected Gherkin scenarios.');
      const instructions=await read(m.repo,m.sha,base+'SKILL.md'),images=[];
      const rows=await phone.scenarios({...m,instructions,context:memory?.context},code,value,calls,images,signal,undefined,id,()=>progress.version(id)?savePoint(i,true):undefined,verifyContext);
      record.evidence=rows.map(({result,note},j)=>({scenario:value[j],result,note}));
      if(suiteVerdict(rows,value.length)==='Inconclusive')states[i]='Inconclusive';
      if(rows.some(r=>r.result==='Fail')){failed=true;states[i]='Failed'}
      value={revision:m.sha,appRevision:'',rows:rows.map((r,j)=>({...r,scenario:value[j],image:images[j]}))};
     }else value=await invoke(code,current.scope==='smoke'&&m.id==='feature-reader'?{...value,scope:'smoke'}:value,undefined,signal,memory?.context);
    }
    break;
    }catch(error){
     if(signal.aborted||!skill||skill.capabilities.length)throw error;
     checkScope(scope,customScope(blocks));
     const options=optionsFor(blocks,catalog,i,environment(),trace);
     if(!options.length)throw error;
     record.error=error.message;states[i]='Blocked';draw();
     machine.replan('Step '+(i+1));state.textContent='Review a revised plan';
     const chosen=await askPlan(proposal,'Replan · '+skill.key,
      error.message+' · Keep steps 1–'+i+' and all approvals. Repeat only step '+(i+1)+'. Same input and output types, behavior may differ. No device access. Extra AI cost $0.'+(useMemory?' QA context will be shared with the selected skill.':''),
      options.map(o=>[(o.retry?'Approve retry · ':'Approve replacement · ')+o.replacement.key+' v'+o.replacement.version+' · '+o.replacement.revision.slice(0,8),o]),signal);
     signal.throwIfAborted();
     record.decision=chosen?'Approved':'Declined';
     if(!chosen)throw error;
     checkScope(scope,customScope(blocks));
     if(!optionsFor(blocks,catalog,i,environment(),trace).some(o=>o.signature===chosen.signature))throw Error('Plan changed. Check skill sources.');
     record.replan={from:current.key,to:chosen.replacement.key,at:Date.now()};
     const revised=blocks.map((item,j)=>j===i?chosen.replacement:item);
     const revisedScope=customScope(revised);
     await progress.save(id,{id,start,runTarget,calls,trace,value,failed,states,blocks:revised,nextIndex:i,scope:revisedScope},i+1);
     signal.throwIfAborted();
     checkScope(revisedScope,customScope(revised));
     blocks[i]=current=chosen.replacement;scope=revisedScope;
     states[i]='Running';machine.accept('Step '+(i+1));state.textContent='Running · '+current.key;draw();
    }
    }
    machine.validate();if(!['Inconclusive','Failed'].includes(states[i]))states[i]='Done';draw();
    showValue(preview,value);
    if(i+1===blocks.length)await progress.clear(id);
    else try{await savePoint(i+1)}catch(e){progress.notice('Progress not saved · '+e.message)}
    if(mobileTicket){
     const ticket=mobileTicket;mobileTicket=null;
     const done=i+1===blocks.length,status=failed?'Failed':completion(states,blocks.length);
     if(done)saveRun(id,'Custom workflow',start,Date.now()-start,status,calls,execution());
     await phone.finish(ticket,crypto.randomUUID(),'custom',{checkpointVersion:progress.version(id),scope,id,start,runTarget,calls,trace,value,failed,states,blocks,nextIndex:i+1,done,status:done?status:'Ready for next step'});
    }
   }
   status=failed?'Failed':completion(states,blocks.length);state.textContent=status;
  }catch(e){status=signal.aborted?'Stopped':'Blocked';if(trace.length){trace.at(-1).error=e.message;if(trace.at(-1).decision==='Pending')trace.at(-1).decision='Stopped'}if(activeIndex>=0)states[activeIndex]=status;draw();state.textContent=status+' · '+e.message}
  finally{
  deferred=null;logDecision=null;machine.finish(status);if(status==='Stopped')await progress.clear(id);
  else if(status==='Blocked')progress.release();
  if(mobileTicket){const ticket=mobileTicket;mobileTicket=null;try{await phone.finish(ticket,crypto.randomUUID(),'custom',{id,start,runTarget,calls,trace,value,failed,states,blocks,nextIndex:0,done:true,status})}catch(e){state.textContent+=' · '+e.message}}
  saveRun(id,'Custom workflow',start,Date.now()-start,status,calls,execution());controller=null;advance=null;nextIndex=0;draw();el('fieldset').disabled=false;el('[data-stop]').hidden=true}
  return {Completed:'completed',Stopped:'cancelled',Blocked:'blocked',Inconclusive:'partial'}[status]||'failed'
 };
 el('[data-memory]').onchange=draw;draw();options();
 function routeKey(){return ['model-engine','model-route','model-id'].map(k=>document.getElementById(k)?.value||'').join('/')}
 function device(){
  const target=bridge.target.value;
  return {target,project:localStorage.getItem('qa-project-repo')||applicationRepo(target),build:target?sessionStorage.getItem('qa-installed-build:'+target):null,route:routeKey()};
 }
 async function replay({record,mode,updates},available){
  if(controller||resumed||loading&&sourceKey!==undefined||!available())throw Error('Finish the active mission or source refresh first.');
  const sources=bridge.sources().filter(s=>s.kind!=='knowledge'),stamp=JSON.stringify([sources,blocks,device()]);
  const {snapshot, replay}=record,latest=new Map(),pinned=new Map(),memo=new Map();
  for(const [i,b] of replay.blocks.entries()){
   if(['json','gherkin','gate'].includes(b.key))continue;
   const source=sources.find(s=>s.name===b.key.slice(0,b.key.lastIndexOf('/')));
   if(!source)throw Error('Connect the original source for '+b.key);
   const fresh=mode==='latest'||mode==='selective'&&updates.includes(i);
   const ref=fresh?source.ref:snapshot.plan[i]?.revision;
   if(!fresh&&!/^[0-9a-f]{40}$/i.test(ref||''))throw Error('Missing recorded revision.');
   const key=source.name+'@'+ref;
   if(!memo.has(key))memo.set(key,await discover({...source,ref}));
   const m=memo.get(key).skills.find(m=>m?.key===b.key);
   if(m)(fresh?latest:pinned).set(b.key,m);
  }
  const plan=resolveReplay(record,latest,pinned,mode,updates,device());
  const checks=preflight(plan.blocks,plan.catalog,environment());
  if(checks.errors.length)throw Error(checks.errors.join(' · '));
  if(controller||resumed||!available()||stamp!==JSON.stringify([bridge.sources().filter(s=>s.kind!=='knowledge'),blocks,device()]))throw Error('Configuration changed. Check again.');
  const message=[mode+' · '+plan.blocks.length+' steps',...plan.drift,plan.drift.length?'':'No detected changes to selected skills, routing or build.',checks.devices.length?'Android · AI estimate before each device step.':'Local skills · additional AI cost $0.', 'Replace the Custom editor? Re-enter inputs and review each step. QA knowledge starts off.'].filter(Boolean).join('\n');
  if(!confirm(message))return false;
  epoch=(epoch||0)+1;loading=false;checkedRecovery=true;sourceKey=JSON.stringify(sources);
  catalog=plan.catalog;blocks=plan.blocks;files=[];resetPicker();options();nextIndex=0;states=[];deferred=null;
  el('[data-memory]').checked=false;el('[data-info]').textContent='Replay · '+mode+' · '+snapshot.id;state.textContent='Review step 1';preview.textContent='';machine.reset();draw();
  return true;
 }
 return {cancel:()=>el('[data-stop]').click(),replay,restore(data){progress.attach(data.id,data.checkpointVersion);blocks=data.blocks;states=data.states;nextIndex=data.done?0:data.nextIndex;resumed=data.done?null:data;state.textContent=data.status;preview.textContent=JSON.stringify(data.value,null,2);draw()},running:()=>!!controller,show(active){host.hidden=!active;if(active)checkPlan();if(active&&!controller&&sourceKey!==JSON.stringify(bridge.sources().filter(s=>s.kind!=='knowledge')))void refresh()}};
}
