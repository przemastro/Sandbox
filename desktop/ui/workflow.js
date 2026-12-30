import {runQA} from './assistants.js'
import {localSettings} from './local-settings.js';
import {localMap} from './local-map.js'
import {audit} from './security-audit.js';
import {githubRequest,listRepos} from './network-policy.js';
import {missionController,requireRunning,withPhone,stopped} from './safety-stop.js';
import {restoreChecks,gateReason,requireApproval} from './mission-gate.js';
import {sourceReview} from './source-review.js';
import {resultView} from './result-view.js';
import {reading} from './reading.js';
import {stepDetails} from './run-display.js';
import {deviceRequest} from './device-ai.js';
import {exportFeature,validDraft} from './gherkin.js';
import {applicationRepo} from './source-config.js';
import {storyRevisions} from './replay.js';
import {allowManualDrafts} from './replan.js';
import {dependencies} from './contracts.js';
import {missionControls} from './mission-state.js';
import {suiteVerdict,failurePanel} from './evidence.js';
import {assess,qualityPanel} from './criteria.js';
import {costPanel} from './cost-preview.js';
import {restoreTarget,recovery,scopeFor,checkScope,bindStoryScope,deviceContract} from './checkpoints.js';
import {readWithRetry} from './retry.js';
import {modelFetch} from './budget.js';
import {localMemory,historySummary} from './skill-memory.js';
import {navigation,showMap,storedMap,exportMapPDF,clearMapResult} from './application-map.js';
import {coverageText,mapLimit} from './coverage.js';
import {exploreScreens} from './model-exploration.js';
import {credentialVault} from './credential-vault.js';
import {iconButton} from './ui-icons.js';
import {customMission} from './custom.js';
import {saveRun} from './run-history.js';
import {maintenance} from './maintenance.js';
import {selectModel} from './model-selection.js';
import {hasSources,projectRepository,validRepo,setProjectToken,restoreProjectToken} from './source-config.js';
import {recoveryPanel,runOnPhone} from './scenario-run.js';
import {extraMissions} from './missions.js';
const escape = s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const dot=(ok,label)=>`<span class="lamp ${ok==null?'idle':ok?'yes':'no'}" title="${ok==null?'Pending':ok?'Ready':'Missing or failed'}">${escape(label)}</span>`;
const verdictBadge=value=>'<span class="verdict v-'+(value==='Pass'?'pass':value==='Fail'?'fail':'uncertain')+'">'+escape(value)+'</span>';
const btn=(id,title,off=false,primary=true)=>`<button id="${id}" class="${primary?'primary':'secondary'}" ${off?'disabled':''}>${title}</button>`;
function download(name,type,body){
 const link=document.createElement('a');
 link.href=URL.createObjectURL(new Blob([body],{type:type+';charset=utf-8'}));
 link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1500);
}
import {definition,moduleFor,invoke,read as readSkillSource} from './runtime.js';
const labels=['Load stories','Prepare Gherkin','Review & approve','Execute scenarios','Execution report'];
const actions=['Load stories','Prepare drafts','Approve scenarios','Run on Android','Generate report'];
async function app(path,project,body){
 const {repo,token}=project;
 if(!validRepo(repo))throw Error('Choose a project repository in Sources or use local files.');
 if(body&&!token)throw Error('Add a project token with Contents write access in Sources.');
 const response=await readWithRetry('https://api.github.com/repos/'+repo+path,{cache:'no-store',credentials:'omit',redirect:'error',method:body?'PUT':'GET',
 body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(15000)},(url,options)=>githubRequest(repo,token,url,options));
 if(!response.ok){
  if(response.status===401)throw Error('GitHub rejected the access token (401).');
  if(response.status===404&&path.startsWith('/contents/qa/stories'))throw Error('GitHub could not read qa/stories (404). Check that the folder exists on the default branch and the token has Contents read access.');
  throw Error('GitHub · HTTP '+response.status+' · Check repository access and token permissions.');
 }
 return response.json();
}
const decode=data=>new TextDecoder().decode(Uint8Array.from(atob(data.content),c=>c.charCodeAt(0)));
export function modelHeaders(value){
 const key=value.trim();
 if(key && !/^[!-~]+$/.test(key))throw Error('Connections → Model routing: the OpenAI project key contains an invalid character. Paste the original key. Then retry this step.');
 return key?{'Content-Type':'application/json','x-project-openai-key':key}:{'Content-Type':'application/json'};
}
export function workflow(bridge){
 const $=id=>document.getElementById(id),root=$('workflow');
 let appOK=false;
 $('openai-connection').insertAdjacentHTML('beforebegin',`<details id="skill-settings" class="panel source-editor"><summary>GitHub · application repository</summary>
 <div class="repo-settings-body">
 <label>Project repository URL<input type="text" inputmode="url" autocapitalize="none" spellcheck="false" id="app-url" placeholder="https://github.com/owner/project"></label>
 <label>Access token (optional)<input type="password" autocomplete="off" id="app-key"></label>
 <div class="repo-actions"><button type="button" class="secondary" id="use-project-token">Load repositories</button>
 <button type="button" class="secondary" id="remember-project-token">Save in password manager</button>
 <button type="button" class="secondary" id="restore-project-token">Use saved token</button></div>
 <label>GitHub repositories<select id="account-repos"><option value="">Choose repository</option></select></label>
 <div class="repo-actions repo-connect">${btn('verify-app','Connect repository')} ${btn('forget','Disconnect',false,false)}</div>
 <p id="app-state" role="status"></p></div></details><p id="source-state" hidden></p>`);
 function project(){
  const repo=projectRepository($('app-url').value);
  return {repo,token:$('app-key').value.trim()};
 }
 const saved=localStorage.getItem('qa-project-repo');
 if(validRepo(saved))$('app-url').value='https://github.com/'+saved;
 credentialVault(project,setProjectToken);
 const supportsVault=Boolean(window.PasswordCredential&&navigator.credentials);
 $('remember-project-token').hidden=$('restore-project-token').hidden=!supportsVault;
 async function configureToken(action){
  try{
   const {repo,token}=project();
   let value=token;
   if(action==='restore')value=await restoreProjectToken(repo,'required');
   if(!value)throw Error('Enter or select a token for '+repo+'.');
   if(project().repo!==repo)return;
   setProjectToken(repo,value);$('app-key').value=value;
   if(action==='remember')await navigator.credentials.store(new PasswordCredential({id:'github:'+repo.toLowerCase(),password:value,name:repo}));
   $('app-state').textContent='Token ready for '+repo+'.';
  }catch(error){$('app-state').textContent=error.message}
 }
 let repositories=[], listVersion=0, destinationRepo='';
 function options(selected){
  return '<option value="">Choose repository</option>'+repositories.map(name=>'<option '+(name===selected?'selected':'')+'>'+escape(name)+'</option>').join('');
 }
 async function loadRepositories(){
  const version=++listVersion, token=$('app-key').value.trim();
  repositories=[];destinationRepo='';$('account-repos').innerHTML=options('');draw();
  if(!token){$('app-state').textContent='Enter a GitHub token or unlock your vault to list repositories.';return;}
  $('app-state').textContent='Loading repositories…';
  try{
   const names=[];
   for(let page=1;;page++){
    const response=await readWithRetry(page,{signal:AbortSignal.timeout(15000)},(_,options)=>listRepos(token,page,options));
    if(!response.ok)throw Error('GitHub · HTTP '+response.status);
    const rows=await response.json();
    if(version!==listVersion||token!==$('app-key').value.trim())return;
    names.push(...rows.map(row=>row.full_name).filter(validRepo));
    if(rows.length<100)break;
   }
   repositories=[...new Set(names)].sort();
   let current='';try{current=project().repo}catch{}
   destinationRepo=repositories.find(name=>name.toLowerCase()===current.toLowerCase())||'';
   $('account-repos').innerHTML=options(destinationRepo);
   $('app-state').textContent=repositories.length+' repositories available.';
   draw();
  }catch(e){if(version===listVersion)$('app-state').textContent=e.message}
 }
 $('use-project-token').onclick=loadRepositories;
 $('app-key').addEventListener('vaultchange',loadRepositories);
 $('account-repos').onchange=()=>{
  const name=$('account-repos').value;
  if(!validRepo(name))return;
  destinationRepo=name;$('app-url').value=name;$('verify-app').click();draw();
 };
 $('remember-project-token').onclick=()=>configureToken('remember');
 $('restore-project-token').onclick=()=>configureToken('restore');
 let w;
 sourceReview(bridge.sources,()=>w,bridge.removeSource,bridge.setSourceActive,bridge.updateSource);
 const route=$('model-route'), engine=$('model-engine');
 function expandAdapter(button,open=true){
  $(button.getAttribute('aria-controls')).hidden=!open
  button.setAttribute('aria-expanded',String(open))
  button.textContent=open?'Collapse':button.id==='tab-android-card'?'Configure':'Details'
 }
 for(const row of document.querySelectorAll('#adapter-list [data-adapter]')){
  const button=row.querySelector('button')
  row.onclick=()=>expandAdapter(button,button.getAttribute('aria-expanded')!=='true')
 }
 function openConnection(panel,scroll=true){
  const route={'repos-panel':'sources','models-panel':'models','credentials-panel':'vault'}[panel]
  if(route){location.hash=route;return}
  const tab=$('tab-'+panel);
  expandAdapter(tab);
  if(scroll)location.hash='connections';
  else {history.replaceState(null,'','#connections');window.dispatchEvent(new Event('hashchange'))}
  if(scroll)requestAnimationFrame(()=>tab.scrollIntoView({block:'start'}));
 }
 $('manage-model-key').onclick=()=>{openConnection('credentials-panel');$($('mission-model-key').disabled?'vault-password':'mission-model-key').focus();};
 $('manage-mission-sources').onclick=()=>openConnection('repos-panel');
 $('app-key').oninput=()=>{listVersion++;repositories=[];destinationRepo='';$('account-repos').innerHTML=options('');appOK=false;$('app-state').textContent='Check access before importing.';draw()};
 $('app-url').oninput=()=>{appOK=false;destinationRepo='';$('account-repos').value='';localStorage.removeItem('qa-project-repo');draw()};
 $('forget').onclick=()=>{try{setProjectToken(project().repo,'')}catch{};$('app-url').value='';$('app-url').oninput();$('app-state').textContent='Repository disconnected.'};
 $('verify-app').onclick=async()=>{
  const input=$('app-url').value.trim();
  if(!input||/^https:\/\/github\.com\/[a-z0-9-]+\/?$/i.test(input)){await loadRepositories();return;}
  const selectedPackage=bridge.target.value;
  $('app-state').textContent='Checking…';
  try{
   const key=project();
   await app('',key);
   if(key.repo!==project().repo||key.token!==project().token)return;
   localStorage.setItem('qa-project-repo',key.repo);setProjectToken(key.repo,key.token);
   if(selectedPackage&&selectedPackage!=='pl.asqo.trails')localStorage.setItem('qa-app-repository:'+selectedPackage,key.repo);
   appOK=true;
   $('app-state').textContent='Connected · '+key.repo;
  }catch(e){appOK=false;$('app-state').textContent=e.message}
  draw();
 };
 try{
  const saved=JSON.parse(localStorage.getItem('qa-routing-v1'));
  if(saved&&[...route.options].some(o=>o.value===saved.mode)&&[...$('model-id').options].some(o=>o.value===saved.model)){
   route.value=saved.mode;$('model-id').value=saved.model;
  }
 }catch{}
 $('route-example').oninput=$('route-complex').onchange=previewRoute;
 let restoring=true;
 localSettings(engine,route,$('model-id'),()=>{updateRouting();if(!restoring&&!bridge.administration)draw()});
 restoring=false;
 // The manager never mounts mission, chat, replay or recovery controls.
 if(bridge.administration)return;
 const desktopMap=bridge.desktop&&localMap(bridge.target,()=>draw(),()=>openConnection('android-card'),
  async(record,calls,signal,id,skill)=>{
   const result=await phone.decision('inspect-app',skill,[JSON.stringify(record)],calls,signal,id);
   return result.items[0];
  },async()=>{
   const sources=structuredClone(bridge.sources()),key=JSON.stringify(sources);
   const {meta,code}=await inspectSource(sources);
   return {meta,guard:id=>{
    if(key!==JSON.stringify(bridge.sources()))throw Error('Sources changed · verify App Inspector');
    requireApproval(meta,id);
   },execute:(pkg,device,signal)=>invoke(code,{packageName:pkg},device,signal)};
  },async(records,calls,signal,id)=>{
   const sources=structuredClone(bridge.sources()), plan=await definition(sources)
   let meta
   const code=await moduleFor(plan,1,m=>meta=m)
   await restoreChecks([meta],readSkillSource,invoke,plan)
   function guard(){
    signal.throwIfAborted()
    if(JSON.stringify(sources)!==JSON.stringify(bridge.sources()))throw Error('Sources changed. Retry.')
    requireApproval(meta,id)
   }
   guard()
   if(!confirm(meta.name+' @'+meta.revision.slice(0,10)+' · Send '+records.length+' navigation examples (labels and actions) to the selected model for sanity drafts?'))throw Error('Permission declined')
   guard()
   const {items}=await phone.decision('prepare-gherkin',meta,records,calls,signal,id)
   guard()
   const valid=list=>Array.isArray(list)&&list.length===records.length&&list.every(validDraft)
   if(!valid(items))throw Error('Invalid Gherkin response')
   const drafts=await invoke(code,items.map((text,i)=>({text,name:text.match(/^Scenario:\s*(.+)/m)?.[1],file:'map-'+i+'.feature'})),undefined,signal,meta.context)
   guard()
   if(!valid(drafts))throw Error('Invalid Gherkin output')
   return drafts
  },runQA);
 recoveryPanel(root,bridge,(run,report)=>{
  const failed=report.status==='failed'||report.rows?.some(r=>r.result==='Fail');
  saveRun(run.id,'Recovered Android run',run.started,Date.now()-run.started,run.stop&&report.error==='Stopped by user.'?'Stopped':failed?'Failed':suiteVerdict(report.rows),[],{target:run.target,project:run.project,build:run.build,missionId:run.missionId,deviceRunId:run.id,skillDigest:run.skillDigest,error:report.error,evidence:report.rows?.map((row,i)=>({...row,scenario:run.scenarios[i]}))});
 });
 const routing=()=>({headers:modelHeaders($('model-engine').value==='ollama'?'':$('mission-model-key').value),provider:$('model-engine').value,mode:$('model-route').value,model:$('model-id').value});
 const phone={
  routing,
  prepare(){if(bridge.connected()&&bridge.target.value)prepareLaunch(bridge.target.value)},
  begin(){
   const target=bridge.target.value;
   if(!bridge.connected()||!target)throw Error('Connect Android adapter and select an application.');
   if(!launchTicket?.value||launchTicket.target!==target||!launchTicket.scenarioReturn){
    const reason=launchTicket?.error||'Prepare the updated Android adapter and retry.';
    launchTicket=null;prepareLaunch(target);throw Error(reason);
   }
   return openSelectedApp();
  },
  async finish(ticket,id,page,data){
   try{localStorage.setItem('qa-phone-return',JSON.stringify({id,page,data},(key,value)=>key==='image'?undefined:value))}
   finally{await bridge.command('exploration-finished',{status:bridgeFinishStatus(data),ticket,runId:id,scenario:true})}
  },
  async decision(task,skill,records,calls,signal,missionId){
   const {headers,...settings}=routing();
   if(settings.provider==='openai'&&task==='inspect-app'&&mapGrant?.id===missionId&&Date.now()<mapGrant.until&&!signal.aborted)
    headers['x-project-openai-key']=mapGrant.key;
   const call={requested:true};calls.push(call);
   const response=await modelFetch('/api/model-task',{method:'POST',headers,signal,redirect:'error',cache:'no-store',body:JSON.stringify({...settings,missionId,task,qaContext:skill.context,skill:skill.instructions,modelCapabilities:skill.modelCapabilities??skill.requirements?.model_capabilities,routeHints:skill.routeHints??skill.routing,skillComplexity:skill.requirements?.complexity??skill.complexity,stories:records})});
   const result=await response.json();Object.assign(call,{routing:result.routing,model:result.model,usage:result.usage});
   if(!response.ok)throw Error(result.error||'Model request failed.');
   return result;
  },
  async scenarios(skill,code,records,calls,images,signal,decision,missionId,beforeDevice,checkParent){
   const guard=deviceContract(bridge,signal,checkParent);
   guard();
   records=Object.freeze([...records]);
   const target=bridge.target.value;
   const result=decision||await phone.decision('execute-android',skill,records,calls,signal,missionId);
   if(result.tool!=='run_approved_android_suite')throw Error(result.blocked||'No approved Android execution plan.');
   guard();await beforeDevice?.();guard();
   if(!target||target!==bridge.target.value)throw Error('Android target changed during planning.');
   return withPhone(()=>runOnPhone(bridge,code,records,images,signal,result.plans,target,true,missionId,guard));
  },
  async inspect(code,skill,run,signal,update,checkParent){
   const guard=deviceContract(bridge,signal,checkParent);
   guard();
   let used=false;
   const output=await invoke(code,{packageName:run.packageName},async(op,target)=>{
    if(used||op!=='explore'||target!==run.packageName||target!==bridge.target.value||bridge.report()?.status==='running')throw Error('Invalid exploration target or active run.');
    used=true;
    return withPhone(()=>exploreScreens(bridge,run,async record=>{
     guard();
     const result=await phone.decision('inspect-app',skill,[JSON.stringify(record)],run.calls,signal,run.missionId||run.runId);return result.items[0].trim();
    },signal,update,guard));
   },signal,skill.context);
   if(!used||!run.screens.length||run.status!=='completed'||!output)throw Error('Inspector returned without completing exploration.');
   return output;
  }
 };
 const custom=customMission(root,bridge,()=>w,routing,phone,()=>{throw Error('Legacy workflow is unavailable.')});
 const extra = extraMissions(root,bridge,()=>w,async()=>{
  const key=project();
  const catalog=await discoverFiles(key,/\.feature$/i,missionController().signal);
  const files=[];
  for(const entry of catalog.files){
   if(entry.size>262144)throw Error(entry.path+' exceeds 256 KB.');
   files.push({name:entry.path,text:decode(await app('/git/blobs/'+entry.sha,key))});
  }
  return files;
 },async ()=>{
  if(!$('app-url').value)return [];
  const key=project();
  const catalog=await discoverFiles(key,/^qa\/stories\/.*\.(md|markdown|txt)$/i,missionController().signal);
  return Promise.all(catalog.files.slice(0,40).map(async f=>({file:f.path,text:decode(await app('/git/blobs/'+f.sha,key))})));
 },phone,()=>appOK?project().repo:"",chooseAppRepository,()=>$('app-url').value.trim(),async target=>{
  const key=project(),build=sessionStorage.getItem('qa-installed-build:'+target);
  let entries;try{entries=await app('/contents/qa/runs',key)}catch(e){if(e.message.includes('404'))return [];throw e}
  const summaries=[];
  for(const entry of entries.filter(e=>e.type==='file'&&e.name.endsWith('.json')).sort((a,b)=>b.name.localeCompare(a.name)).slice(0,40)){
   if(entry.size>1000000)continue;
   const record=JSON.parse(decode(await app('/git/blobs/'+entry.sha,key)));
   const summary=historySummary(record,target,build,key.repo);
   if(summary)summaries.push(summary);
   if(summaries.length===8)break;
  }
  return summaries;
 });
 let offline=false;
 let verified=[],events=[],runId,runStart,runTarget;
 function snapshot(status){
  if(!runId)runTarget=bridge.target.value;runId??=crypto.randomUUID();runStart??=Date.now();
  saveRun(runId,'Test User Stories',runStart,Date.now()-runStart,status,events.filter(e=>e.requested),{
   target:runTarget,localReplay:w&&{route:[engine.value,route.value,$('model-id').value].join('/'),blocks:w.steps.map((s,i)=>({key:i===2?'gate':s.use}))},plan:w?.steps.map((s,i)=>({key:s.use,repo:verified[i]?.repo,revision:verified[i]?.revision,version:verified[i]?.version})),inputRevision:appRev,workflow:{id:w?.id,repo:w?.repo,version:w?.version,revision:w?.sha},workflowRevision:w?.sha,decision:step>=3?'Approved':'Pending',
   steps:events.map(({name,repo,version,revision,model,state,qaContext,accepted})=>({name,repo,version,revision,model,state,qaContext,accepted})),
   evidence:rows.map(({scenario,result,note,assessment,bridgeResult,verification})=>({scenario,result,note,bridgeResult,verification,criteria:assessment?.scenario===scenario?assessment?.checks.map(c=>c.verdict):undefined})),error
  });
 }
 function duration(event){
  if(event.elapsedMs===undefined)return '';
  const ms=event.elapsedMs;
  return ' · '+(ms<1000?Math.round(ms)+' ms':(ms/1000).toFixed(2)+' s');
 }
 function tokenUsage(event){
  if(!event?.requested)return '';
  const u=event.usage;
  return u?'Tokens · '+u.total.toLocaleString('en-GB')+' total · '+u.input.toLocaleString('en-GB')+' input · '+u.output.toLocaleString('en-GB')+' output':'Token usage unavailable';
 }
 function missionUsage(records=events){
  const attempts=records.filter(event=>event.requested);
  if(!attempts.length)return '';
  const known=attempts.filter(event=>event.usage);
  const missing=attempts.length-known.length;
  const input=known.reduce((sum,event)=>sum+event.usage.input,0);
  const output=known.reduce((sum,event)=>sum+event.usage.output,0);
  const counts=known.length?input.toLocaleString('en-GB')+' input · '+output.toLocaleString('en-GB')+' output · '+(input+output).toLocaleString('en-GB')+' total':'Usage unavailable';
  const caveat=missing?' · Attempts without usage: '+missing:'';
  return '<p><strong>Mission tokens'+(missing?' (partial)':'')+'</strong> · '+counts+caveat+'</p>';
 }
 function provenance(i){
  if(!w)return '';
  if(i===2)return '<div class="skill-origin">Human decision · No skill runs at this step</div>';
  const item=events.findLast(e=>e.index===i),meta=item||verified[i];
  if(item?.manual)return '<div class="skill-origin">Manual drafting · human approval required</div>';
  if(!meta||meta.workflowRevision!==w.sha)return '<div class="skill-origin">Skill access unverified</div>';
  return skillOrigin(meta,item);
 }
 function skillOrigin(meta,item){
  const base='https://github.com/'+meta.repo+'/blob/'+meta.revision+'/skills/'+meta.name+'/';
  return `<div class="skill-origin"><strong>${escape(meta.name)} · v${escape(meta.version)}</strong>
   <span>${item?escape(item.state)+' · '+escape(item.time)+duration(item):'Access checked · Not run'}</span>
   <span>GitHub · ${escape(meta.repo)}</span>
   <span><a href="${base}SKILL.md" target="_blank" rel="noopener noreferrer">SKILL.md</a> · <a href="${base}run.js" target="_blank" rel="noopener noreferrer">run.js @ ${meta.revision.slice(0,8)}</a></span></div>`;
 }
 function historyPanel(){
  if(!events.length)return '';
  const latest=events.at(-1);
  return `<details class="skill-log"><summary>${escape(latest.state)} · ${escape(latest.name)} · ${escape(latest.time)}${duration(latest)} · Run log (${events.length})</summary>
  ${events.map(e=>`<div><strong>${escape(e.name)}${e.version?' v'+escape(e.version):''}</strong> · ${escape(e.state)} · ${escape(e.model||'')} · ${escape(e.time)}${duration(e)} ${escape(tokenUsage(e))}
  ${e.revision&&e.repo?`<a href="https://github.com/${escape(e.repo)}/blob/${escape(e.revision)}/skills/${escape(e.name)}/run.js" target="_blank" rel="noopener noreferrer">${escape(e.repo)} @ ${escape(e.revision.slice(0,8))}</a>`:e.manual?'Human decision':'Model review'}</div>`).join('')}</details>`;
 }
 let useMemory=false;
 let checks=[],step=0,selected=0,rows=[],html='',busy='',error='',mode=bridge.desktop?'plan':'map',controller,appRev='',commit='',starting=false,startError='';
 const targetOK=()=>bridge.connected()&&Boolean(bridge.target.value);
 const journal=maintenance({root,settings:$('skill-settings'),project,write:app,modelSettings:()=>{
  const headers=modelHeaders($('model-engine').value==='ollama'?'':$('mission-model-key').value);
  return {headers,body:{provider:engine.value,mode:route.value,model:$('model-id').value}};
 }});
 let executionPlan;
 function recordAttempt(status,message=''){
  const edited=rows.some(r=>r.generated!==r.scenario);
  const meta=edited && status==='Pass'?verified[1]:verified[3];
  const skill=meta && {name:meta.name,repo:meta.repo,revision:meta.revision};
  const records=rows.map(({text,scenario,generated,result,note})=>({story:text,scenario,generated,result,note}));
  const origin=m=>m&&{name:m.name,repo:m.repo,revision:m.revision};
  journal.record({status,message,skill,skills:{'prepare-gherkin':origin(verified[1]),'execute-android':origin(verified[3])},build:sessionStorage.getItem('qa-installed-build:'+bridge.target.value),workflow:{repo:w.repo,revision:w.sha},appRevision:appRev,
   target:bridge.target.value,records,plan:executionPlan,
   edited:records.some(r=>r.generated!==r.scenario),
   suspectedSkillIssue:records.some(r=>r.result==='Fail' && /Missing:|Invalid plan|Invalid action|Unsupported/i.test(r.note)) ||
   /invalid plan|invalid action|unsupported step/i.test(message)},w.skills,skill);
 }
 let generation='';
 const storyScope=()=>scopeFor(bridge,[w?.repo,w?.sha,...(w?.skills||[]).map(s=>[s.name,s.sha]),...(w?.pins||[]).filter(Boolean).map(s=>[s.name,s.sha])]);
 function verifyStory(){
  if(!pinnedScope)throw Error('Missing mission scope. Resume the saved mission.');
  checkScope(pinnedScope,storyScope());
 }
 let pinnedScope,localReply,autoChecked=false;
 const progress=recovery('stories',(data,automatic)=>{
  if(automatic&&(mode!=='stories'||starting||runId||extra.running()||custom.running()))throw Error('Use Resume when ready.');
  if(busy)throw Error(busy+' · try Resume when finished.');
  if(step||runId||starting||extra.running()||custom.running())throw Error('Finish the active mission before restoring another.');
  if(!w||offline)throw Error(error||'Check GitHub access and refresh Sources before resuming.');
  if(automatic&&checks.some(Boolean))throw Error('Review skill issues before automatic recovery.');
  checkScope(data.scope,storyScope());
  if(![1,2,3,4].includes(data.step)||!data.rows?.length)throw Error('Invalid saved step.');
  ({runId,runStart,runTarget,rows,events,appRev,generation,commit}=data);
  mode='stories';localReply=data.localReply;
  pinnedScope=data.scope;
  step=selected=data.step===3?2:data.step;
  useMemory=false;error='';html='';draw(!automatic);readyStory();
 },data=>{
  if(busy||step||runId||starting||extra.running()||custom.running()||!w||offline)throw Error('Wait for the current run or source refresh to finish before resuming.');
  return restoreTarget(data,bridge,'stories');
 });
 const machine=missionControls(progress,locked=>{
  if(mode==='stories')for(const node of root.querySelectorAll('.wf-grid,.source-line,#restart,[data-mode]'))node.inert=locked;
 });
 function readyStory(){
  machine.ready('Step '+(step+1)+' of 5',step===2,()=>saveProgress());
 }
 async function saveProgress(devicePending=false,modelPending=false){
  if(!runId||!step||step>4)return;
  const scope=pinnedScope||storyScope();
  checkScope(scope,storyScope());
  await progress.save(runId,{scope,runId,runStart,runTarget,rows,events,appRev,generation,commit,step,devicePending,modelPending,localReply},step+1);
 }

 let mapChoice=null,mapCatalog=null;
 function mapFitsBuild(map){
  const build=sessionStorage.getItem('qa-installed-build:'+map.packageName);
  return !build||!map.build||String(build)===String(map.build);
 }
 function chosenMap(){
  return mapChoice&&mapChoice.repo===project().repo&&(!bridge.target.value||mapChoice.map.packageName===bridge.target.value)&&mapFitsBuild(mapChoice.map)?mapChoice.map:null;
 }
 function compactMap(run){
  if(!Array.isArray(run?.screens)||!run.screens.length||run.screens.length>100)throw Error('Map contains no supported screen observations.');
  return {packageName:run.packageName,build:run.build,runId:run.runId,screens:navigation(run)};
 }
 async function loadMapFiles(signal){
  const key=project();mapCatalog=await discoverFiles(key,/^qa\/maps\/.*\.json$/i,signal);
 }

 function modelRecords(index){
  if(index===1)return rows.map(r=>r.text);
  if(index===3)return rows.map(r=>r.scenario||'');
  return rows.map(r=>JSON.stringify({scenario:r.scenario,result:r.result,evidence:r.note}));
 }
 function executorLabel(index,maps){
  if(maps)return index===0?'Device connection':'Android adapter';

  if(index===2)return 'Human approval';
  const event=events.findLast(e=>e.index===index);
  if(event?.model)return 'Model used · '+event.model+(index===3?' · Android adapter':'');
  if(event?.requested)return 'Model ID unavailable';
  if(index===0)return 'Story analysis · awaiting file';
  const stories=modelRecords(index);
  if(!stories.length&&route.value!=='manual')return 'Auto · awaiting input';
  const planned=selectModel({provider:engine.value,mode:route.value,model:$('model-id').value,skill:verified[index]?.instructions,modelCapabilities:verified[index]?.modelCapabilities,routeHints:verified[index]?.routeHints,skillComplexity:verified[index]?.complexity,stories},stories.length,stories.join('').length);
  return planned.error?'Blocked · '+planned.error:(['auto','resilient'].includes(route.value)?'Before history adjustment · ':'Selected model · ')+planned.model;
 }
 const feature=()=>'# Android package: '+bridge.target.value+'\n# Build: '+(sessionStorage.getItem('qa-installed-build:'+bridge.target.value)||'unknown')+'\n# Story revision: '+(appRev||'unknown')+'\n'+exportFeature(rows.map(r=>r.scenario));
 const files=()=>btn('feature','Download .feature',false,false);
 const safeScenario=validDraft;
 const review=()=>rows.map((r,i)=>`<article><strong>${escape(r.file)}</strong><details class="read-toggle"><summary>Source story</summary>${reading(r.text,"story")}</details>
 <details class="read-toggle editor" ${r.scenario?"":"open"}><summary>Edit Gherkin</summary><textarea spellcheck="false" data-i="${i}" aria-label="Scenario ${i+1}" rows="9" autocomplete="off">${escape(r.scenario)}</textarea></details><div class="draft-view">${reading(r.scenario)}</div><section class="skill-quality" id="criteria-${i}"></section></article>`).join('')+'<section id="quality-actions" class="skill-quality quality-report"></section>';
 function connections(){
  openConnection(step===3&&!targetOK()?'android-card':'repos-panel');
 }
 let mapMeta, mapIssue='', mapEpoch=0;
 const storyGate=i=>i===2?'':gateReason(verified[i]);
 const mapGate=()=>mapIssue||gateReason(mapMeta);
 async function inspectSource(sources){
  const skills=await Promise.all(sources.filter(s=>s.kind!=='knowledge').map(async s=>({...s,sha:await readSkillSource(s.name,s.ref)})));
  const plan={skills,steps:[{use:'app-inspector',input:'selected-app',output:'application-map'}]};
  let meta;
  const code=await moduleFor(plan,0,m=>meta=m);
  await restoreChecks([meta],readSkillSource,invoke,plan);
  return {meta,code};
 }
 async function refreshMapGate(){
  if(bridge.desktop)return;
  const epoch=++mapEpoch;
  mapMeta=null;mapIssue='Checking App Inspector…';
  try{
   const {meta}=await inspectSource(bridge.sources());
   if(epoch!==mapEpoch)return;
   mapMeta=meta;mapIssue='';
  }catch(e){if(epoch!==mapEpoch)return;mapIssue='App Inspector · '+e.message}
  if(mode==='map')draw();
 }
 async function check(){
  if(busy)return;
  if(!step&&!hasSources(bridge.sources())){w=null;draw();return}
  const configAtStart=JSON.stringify(bridge.sources());
  if(mode==='map')void refreshMapGate();
  busy='Checking GitHub';error='';draw();
  try{
   const next=step&&w?w:await definition(bridge.sources());
   if(step&&w)await import('./runtime.js').then(m=>m.read(w.repo,w.sha,'workflows/android-stories.json'));
   w=next;offline=false;verified=[];
   checks=await Promise.all(w.steps.map(async(s,i)=>{
    if(i===2)return '';
    try{await moduleFor(w,i,m=>verified[i]=m);return ''}catch(e){return e.message}
   }));
   for(const [i,m] of verified.entries())if(m)checks[i]=dependencies(m,verified.slice(0,i).filter(Boolean)).join(' · ');
   await restoreChecks(verified,readSkillSource,invoke,w);
  }catch(e){offline=true;error=e.message;checks=labels.map(()=>error);if(!step)w=null}
  busy='';if(!step&&configAtStart!==JSON.stringify(bridge.sources())){w=null;return check()}draw();
  if(!stopped()&&!autoChecked&&mode==='stories'&&!offline&&!step&&!runId&&!returned&&w&&!checks.some(Boolean)){
   autoChecked=true;
   if(await progress.auto()&&localReply?.automatic&&[1,4].includes(step)&&localReply.index===step){
    await action(false,localReply);
   }
  }
 }
 async function task(title,fn){
  if(busy)return;
  const track=!['Commit feature','Finding application maps','Loading application map'].includes(title);
  if(machine.locked)return;
  if(track){machine.begin(title);snapshot(title)}
  busy=title;error='';controller=missionController();draw();
  try{
   requireRunning();
   if(track&&step&&pinnedScope)pinnedScope=bindStoryScope(pinnedScope,storyScope());
   if(track&&localReply)localReply.automatic=false;
   if(track&&step&&step<5&&progress.version(runId))await saveProgress();
   await fn(controller.signal);
   if(track){machine.validate();localReply=undefined}
   if(track&&step===5)await progress.clear(runId);
   else if(track&&step)try{await saveProgress()}catch(e){progress.notice('Progress not saved · '+e.message)}
  }catch(e){
   error=e.message||'Step failed';
   if(track&&localReply?.automatic){
    localReply.automatic=false;
    try{await saveProgress()}catch{progress.notice('Check saved progress before retrying.')}
   }
  }
  finally{if(track){
   if(error)machine.finish(controller.signal.aborted?'Stopped':'Blocked');
   else if(step===5)machine.finish(suiteVerdict(rows));
   else if(step)readyStory();
   else machine.reset();
  }
  if(track)snapshot(title==='Reviewing screenshot'?suiteVerdict(rows):error?(controller.signal.aborted?'Stopped':'Failed'):step>=4?suiteVerdict(rows):'Step complete · '+title);busy='';controller=null;draw(true)}
 }
 async function execute(i,data,signal,device,missionId){
  let code;
  try{code=await moduleFor(w,i,m=>verified[i]=m);checks[i]=''}catch(e){checks[i]=e.message;throw e}
  if(signal.aborted)throw Error('Stopped by user');
  verifyStory();requireApproval(verified[i],missionId);
  const cached=localReply?.index===i&&[1,4].includes(i)?localReply:null;
  const item=cached?events.at(-1):{...verified[i],index:i,state:'Running',time:new Date().toLocaleTimeString('en-GB')};
  if(!cached)events.push(item);draw();
  const started=performance.now();
  try{
   let decision,context,loaded;
   if(cached){
    if(item?.index!==i||item.revision!==verified[i].revision)throw Error('Saved skill changed.');
    decision=cached.decision;context=cached.context;
    item.state='Running';
    progress.notice('Finishing from saved AI response · no new model request.');
   }else{
    const memory=useMemory?await localMemory(item,w.knowledge,bridge.target.value,runId,(JSON.stringify(data)||'').slice(0,2000)):null;
    if(memory){item.qaContext=memory.audit;item.memoryLabel=memory.label;draw()}
    signal.throwIfAborted();
    verifyStory();requireApproval(item,missionId);
    loaded=i===0?await invoke(code,data,device,signal,memory?.context):null;
    if(i===0 && (!Array.isArray(loaded)||!loaded.length||loaded.some(f=>typeof f?.text!=='string'||!f.text.trim())))throw Error('No readable stories returned by the skill.');
    const skillTask={0:'load-stories',1:'prepare-gherkin',3:'execute-android',4:'execution-report'}[i];
    const headers=modelHeaders($('model-engine').value==='ollama'?'':$('mission-model-key').value);
    context=memory?.context;
    if(i&&progress.version(runId))await saveProgress(false,true);
    signal.throwIfAborted();
    verifyStory();requireApproval(item,missionId);
    item.requested=true;
    const response=await modelFetch('/api/model-task',{method:'POST',headers,signal,redirect:'error',cache:'no-store',
     body:JSON.stringify({provider:engine.value,mode:route.value,model:$('model-id').value,task:skillTask,missionId:runId,
      qaContext:memory?.context,skill:item.instructions,modelCapabilities:item.modelCapabilities,routeHints:item.routeHints,skillComplexity:item.complexity,...([1,3].includes(i)&&chosenMap()?{applicationMap:chosenMap()}:{}),stories:i===0?loaded.map(f=>f.text):modelRecords(i)})});
    decision=await response.json();
    item.routing=decision.routing;item.model=decision.model;item.usage=decision.usage;item.responded=Boolean(decision.model);
    if(!response.ok)throw Error(decision.error||'Model request failed.');
    item.reason=decision.reason;draw();
    if(i===1||i===4){
     localReply={index:i,decision,context,automatic:!signal.aborted};
     try{await saveProgress()}catch(e){progress.notice('AI response only available in this tab · '+e.message)}
    }
   }

   signal.throwIfAborted();
   verifyStory();requireApproval(item,missionId);
   let result;
   if(i===0){
    result=loaded.map((file,k)=>({...file,summary:decision.items[k]}));
   }else if(i===3){
    if(decision.tool!=='run_approved_android_suite')throw Error(decision.blocked||'Model did not request Android execution.');
    executionPlan=decision.plans;
    result=await phone.scenarios(item,code,data,[],device,signal,decision,runId,()=>progress.version(runId)?saveProgress(true):undefined,verifyStory);
   }else if(i===1){
    if(!Array.isArray(decision.items)||decision.items.length!==data.length||!decision.items.every(safeScenario))throw Error('Invalid Gherkin drafts.');
    if(decision.reviewId){item.reviewId=decision.reviewId;item.originals=decision.items}
    const drafts=decision.items.map((text,k)=>({...data[k],text,name:text.match(/^Scenario: (.+)/m)[1]}));
    result=await invoke(code,drafts,undefined,signal,context);
    generation=[decision.provider,decision.model,decision.reason].filter(Boolean).join(' · ');
   }else{
    const enriched=data.rows.map((r,k)=>({...r,note:r.note+'\n\nModel assessment: '+decision.items[k]}));
    result=await invoke(code,{...data,rows:enriched},undefined,signal,context);
   }
   item.state='Executed';
   return result;
  }catch(e){item.state=signal.aborted?'Stopped':'Failed';throw e}
  finally{item.elapsedMs=performance.now()-started;item.time=new Date().toLocaleTimeString('en-GB')}

 }
 function previewRoute(){
  const text=$('route-example').value;
  const choice=selectModel({provider:engine.value,mode:route.value,model:$('model-id').value,skillComplexity:$('route-complex').checked?'high':'standard',stories:[text]},1,text.length);
  $('route-preview').textContent=choice.error||choice.model+' · '+choice.reason+(choice.fallback?' · fallback '+choice.fallback:'');
 }
 function updateRouting(){
  $('routing-settings').hidden=!engine.value;
  $('model-choice').hidden=route.value!=='manual';
  $('routing-help').textContent=engine.value==='ollama'?'Local QA text and JSON only · No OpenAI fallback. GitHub access depends on launch mode. Use npm start for offline work.':({
   auto:'Uses skill complexity and recent response validity, failures and cost per valid response. Needs 5 attempts per model for comparable inputs (last 20 each, 30 days). See Model routing in run history. No automatic retry.',
   economy:'Uses GPT-4.1 mini only. No fallback or automatic upgrade.',
   quality:'Uses GPT-4.1 for every model request. Higher cost, no fallback.',
   resilient:'History-aware Auto with one optional upgrade from mini to GPT-4.1 on HTTP 502, 503 or 504. May cost more. Skills may disable upgrades.',
   manual:'Uses only the selected model. No automatic substitution.'
  })[route.value];
  previewRoute();
 }
 function advance(){selected=++step}
 let catalog=null;
 function loadFiles(getFiles,selection=null){
  const remote=!!selection;
  return task('Loading stories',async signal=>{
   pinnedScope=storyScope();runTarget=bridge.target.value;
   const key=remote?project():null;
   if(remote && key.repo!==selection.repo)throw Error('Choose a file from the current repository.');
   const revision=remote?selection.revision:'Local files';
   const readStories=remote?async op=>{
    if(op!=='read-stories')throw Error('Unsupported repository operation.');
    const file=selection.file;
    if(file.size>262144)throw Error('Select a story file of up to 256 KB.');
    const blob=await app('/git/blobs/'+file.sha,key);
    return [{file:file.path,text:decode(blob)}];
   }:undefined;
   const input=remote?{repo:key.repo,revision}:await getFiles();
   const loaded=await execute(0,input,signal,readStories,runId);
   signal.throwIfAborted();
   if(!Array.isArray(loaded)||!loaded.length||loaded.length>30||loaded.some(f=>typeof f.file!=='string'||typeof f.text!=='string'||!f.text.trim()))throw Error('Invalid story-loader output.');
   rows=loaded;
   appRev=revision;
   advance();
  })
 }
 function chooseAppRepository(){openConnection('credentials-panel');$('skill-settings').open=true;$('app-url').focus()}
 async function discoverStories(signal){
  catalog=null;
  catalog=await discoverFiles(project(),/\.(md|markdown|txt)$/i,signal);
 }
 async function discoverFiles(key,pattern,signal){
  const head=await app('/commits/HEAD',key);
  const treePath='/git/trees/';
  const root=head.commit.tree.sha;
  const recursive=await app(treePath+root+'?recursive=1',key);
  let entries=recursive.tree;
  if(recursive.truncated){
   entries=[];
   const queue=[{sha:root,prefix:''}];
   while(queue.length){
    signal.throwIfAborted();
    const {sha,prefix}=queue.pop();
    const page=await app(treePath+sha,key);
    if(page.truncated)throw Error('GitHub returned an incomplete directory listing.');
    for(const entry of page.tree){
     const path=prefix+entry.path;
     if(entry.type==='tree')queue.push({sha:entry.sha,prefix:path+'/'});
     else entries.push({...entry,path});
    }
   }
  }
  signal.throwIfAborted();
  const files=entries.filter(x=>x.type==='blob'&&x.mode!=='120000'&&pattern.test(x.path)).sort((a,b)=>a.path.localeCompare(b.path));
  return {repo:key.repo,revision:head.sha,files};
 }
 let scenarioTicket=null,returnWindow=0;
 async function action(locked=false,expectedReply=null){
  if(machine.locked||stopped())return;
  if(checks[step]||storyGate(step)){draw();return}
  if(expectedReply&&(localReply!==expectedReply||mode!=='stories'||step!==expectedReply.index))return;
  if(!locked&&[1,4].includes(step)&&navigator.locks){
   const expected=step,id=runId;
   return navigator.locks.request('qa-story-'+id,{ifAvailable:true},lock=>{
    if(!lock||id!==runId||step!==expected||busy){progress.notice('Step already active or changed.');return}
    return action(true,expectedReply);
   });
  }
  if(step===3){
   if(!pinnedScope){progress.notice('Use Resume to review the saved mission first.');return}
   if(pinnedScope){
    try{
     pinnedScope=bindStoryScope(pinnedScope,storyScope());runTarget=bridge.target.value;
    }catch(e){progress.notice(e.message);return}
   }
   if(launchTicket?.target!==bridge.target.value||!launchTicket?.value||!launchTicket.scenarioReturn){launchTicket=null;draw();return}
   scenarioTicket=openSelectedApp();
  }
  if(step===2&&generation==='tester · manual replan'&&!allowManualDrafts(verified)){error='A later step requires generated drafts.';draw();return}
  if(step===2&&(!rows.every(r=>safeScenario(r.scenario))||!rows.length)){error='Every draft needs Scenario, Given, When and Then.';draw();return}
  if(step===2&&rows.some(r=>r.assessment&&(r.assessment.scenario!==r.scenario||r.assessment.checks.some(c=>c.verdict!=='covered')))&&!confirm('The AI review has open findings or the draft changed. Approve the current scenarios anyway?'))return;
  await task(actions[step],async signal=>{
   if(step===1){
    const drafts=await execute(1,rows,signal,undefined,runId);
    if(!Array.isArray(drafts)||drafts.length!==rows.length||!drafts.every(safeScenario))throw Error('Invalid Gherkin output');
    rows.forEach((r,i)=>{delete r.assessment;r.generated=r.scenario=drafts[i]});advance();
   }else if(step===2){
    audit('mission','scenario-approval','APPROVE','user',{missionId:runId});
    advance();
   }else if(step===3){
    executionPlan=null;
    try{
    const images=[];
    const result=await execute(3,rows.map(r=>r.scenario),signal,images,runId);
    if(!Array.isArray(result)||result.length!==rows.length||result.some(r=>!['Pass','Fail','Inconclusive'].includes(r.result)||!r.note))throw Error('Incomplete execution evidence');
    rows.forEach((r,i)=>Object.assign(r,{result:result[i].result,bridgeResult:result[i].bridgeResult,verification:result[i].verification,note:result[i].note,at:result[i].at,deviceRunId:result[i].deviceRunId,deviceIndex:i,image:images[i]}));
    recordAttempt(({Completed:'Pass',Failed:'Fail',Inconclusive:'Inconclusive'})[suiteVerdict(result)]);
    }catch(e){recordAttempt(signal.aborted?'Stopped':'Blocked',e.message);throw e}
    advance();
   }else if(step===4){
    const output=await execute(4,{rows,revision:w.sha,appRevision:appRev},signal,undefined,runId);
    if(typeof output!=='string'||!output.startsWith('<!doctype html>'))throw Error('Invalid report');
    const reportPolicy='<meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;; style-src &apos;unsafe-inline&apos;; img-src data:">';
    // Older reports use Polish metadata and rely on the client to supply the policy.
    html=output.replace(/<html lang="(?:pl|en)">/i,'<html lang="en">'+reportPolicy);
    html=html.replace(reportPolicy+'<meta charset="utf-8">'+reportPolicy,'<meta charset="utf-8">'+reportPolicy);
    const summary=missionUsage();
    const issues=failurePanel(rows);
    if(issues)html=/<body[^>]*>/i.test(html)?html.replace(/<body[^>]*>/i,tag=>tag+issues):html+issues;
    if(rows.some(r=>r.result==='Inconclusive')){
     const audit='<section><h2>Evidence review · '+suiteVerdict(rows)+'</h2>'+rows.map((r,i)=>'<h3>'+ (i+1)+' · '+escape(r.result)+'</h3><pre>'+escape(r.note)+'</pre>').join('')+'</section>';
     html=/<body[^>]*>/i.test(html)?html.replace(/<body[^>]*>/i,tag=>tag+audit):html+audit;
    }
    html=/<\/body>/i.test(html)?html.replace(/<\/body>/i,()=>summary+'</body>'):html+summary;
    step=5;
   }
  });
  if(scenarioTicket){
   const ticket=scenarioTicket;scenarioTicket=null;
   try{
    const data={scope:pinnedScope,runId,runStart,runTarget,step,rows,events,appRev,generation,error,checkpointVersion:progress.version(runId)};
    const compact={...data,rows:rows.map(({image,...rest})=>rest)};
    localStorage.setItem('qa-scenario-return',JSON.stringify(compact));
    if(step===4&&rows.every(r=>r.result))returnWindow=Date.now()+10000;
    try{sessionStorage.removeItem('qa-scenario-return');sessionStorage.setItem('qa-scenario-return',JSON.stringify(data))}catch{}
    }catch(e){error='Return snapshot unavailable · '+e.message;draw()}
   try{
    await bridge.command('exploration-finished',{status:error||rows.some(r=>r.result==='Fail')?'failed':'completed',ticket,runId,scenario:true});
   }catch(e){error='Automatic return unavailable · '+e.message;draw()}
  }
 }
 let observationLimit=6;
 let savingMap=false,inspector=null, applicationMap=null, mapRun=null, mapController=null;
 const savedMapKey='qa-map-return-result';
 function recordMap(run,skill,error){
  const screens=run.screens||[];
  saveRun(run.runId,'Map Application',run.startedAt||null,run.finishedAt&&run.startedAt?run.finishedAt-run.startedAt:null,run.status,run.calls||[],{
   target:run.packageName,build:run.build||null,steps:skill?[{name:skill.name,repo:skill.repo,version:skill.version,revision:skill.revision}]:[],
   evidence:{coverage:run.coverage,observations:screens.length,actions:run.steps||[],screens:screens.map(s=>({screen:s.screenNumber,window:s.window,labels:(s.nodes||[]).map(n=>n.text||n.description).filter(Boolean)}))},error
  });
 }
 try{
  const requested=new URL(location.href).searchParams.get('mapResult');
  let saved=JSON.parse(sessionStorage.getItem(savedMapKey))||JSON.parse(localStorage.getItem(savedMapKey));
  if(requested){
   const handoff=JSON.parse(localStorage.getItem(savedMapKey));
   if(handoff?.run?.runId===requested){
    saved=handoff;sessionStorage.setItem(savedMapKey,JSON.stringify(saved));
    localStorage.removeItem(savedMapKey);
   }else if(saved?.run?.runId!==requested)saved=null;
  }
  if(saved?.run&&Array.isArray(saved.run.screens)&&Array.isArray(saved.run.calls)){
   mapRun=saved.run;applicationMap=saved.map;
   const restored=mapRun;
   if(restored.screens?.length&&!restored.screens.some(s=>s.screenshot))storedMap(restored.runId).then(full=>{
    if(full&&mapRun===restored&&full.screens?.length===restored.screens.length&&full.status===restored.status){mapRun=full;draw()}
   }).catch(()=>{});inspector=saved.skill;startError=saved.error||'';mode='map';
   if(!mapRun.historyRecorded&&!localStorage.getItem('qa-map-imported:'+mapRun.runId)){recordMap(mapRun,inspector,startError);localStorage.setItem('qa-map-imported:'+mapRun.runId,'1')}
  }
 }catch{}
 let launchTicket=null;
 $('app-key').addEventListener('vaultchange',()=>{if(!starting&&mode==='map')draw()});
 $('budget-form').addEventListener('submit',()=>{if(!starting)launchTicket=null});

 function prepareLaunch(target){
  if(bridge.desktop)return;
  if(launchTicket?.target===target)return;
  const entry={target};launchTicket=entry;
  bridge.command('select-app',{packageName:target}).then(selected=>{
   if(launchTicket!==entry||bridge.target.value!==target)return;
   if(selected.build)sessionStorage.setItem('qa-installed-build:'+target,selected.build);else sessionStorage.removeItem('qa-installed-build:'+target);
   if(selected.packageName!==target)throw Error('Bridge did not confirm the selected application.');
   entry.label=selected.label;entry.build=selected.build;entry.version=selected.versionName;
   return bridge.command('exploration-ticket',{packageName:target});
  }).then(result=>{
   if(launchTicket!==entry||!result)return;
   if(!/^[a-f0-9-]{36}$/.test(result.ticket))throw Error('Invalid Bridge launch ticket.');
   entry.value=result.ticket;entry.scenarioReturn=result.scenarioReturn===true;
  }).catch(e=>{
   if(launchTicket!==entry)return;
   if(/recently detected/.test(e.message)){
    bridge.target.value='';bridge.feedback.textContent='Selection expired. Open the app on your phone, then Refresh Apps and select it again.';
    startError=bridge.feedback.textContent;
   }
   entry.unsupported=/Unsupported Android adapter command/i.test(e.message);entry.error=entry.unsupported?'This Bridge does not support exploration tickets. Install Android adapter from Sandbox commit 5b67434 or later.':e.message}).finally(()=>{if(launchTicket===entry)draw()});
 }
 function openSelectedApp(){
  requireRunning();
  const ticket=launchTicket.value;launchTicket=null;
  location.href='intent://launch/'+ticket+'#Intent;scheme=asqo-explore;package=com.qaorchestrator.androidbridge;end';
  return ticket;
 }
 function mapRepo(){try{return project().repo}catch{return null}}
 let preparing=false,allowMapKey=false,mapGrant=null;
 window.addEventListener('qa-revoke-map',()=>{mapGrant=null;allowMapKey=false});

 async function exploreWithSkill(){
  if(starting||savingMap||mapGate()){draw();return}
  const ticket=launchTicket?.value;
  if(!ticket){launchTicket=null;draw();return}
  const chosen=bridge.target.value;
  const fail=message=>{startError=message;draw()};
  if(!chosen||launchTicket.target!==chosen)return fail('Select the app again in Connections.');
  if(engine.value==='ollama')return fail('Local mode supports text only. Android mapping is unavailable.');
  if(!$('mission-model-key').value.trim())return fail('AI key unavailable. Unlock the vault or enter a key in Vault.');
  if(preparing)return;
  preparing=true;
  const epoch=mapEpoch;
  let resolved;
  try{
   resolved=await inspectSource(bridge.sources());
   if(epoch!==mapEpoch)return;
   mapMeta=resolved.meta;
   if(mapGate()){draw();return}
   const response=await deviceRequest('/api/budget?mission='+crypto.randomUUID(),{});
   const state=await response.json();
   if(!response.ok||!state.configured)return fail('Save limits in Connections → Models before exploration.');
   if(state.scopes.some(s=>s.limit!==null&&s.spent>=s.limit))return fail('AI budget reached. Check Connections → Models.');
   const recent=await bridge.command('recent-apps');
   if(!recent.apps.some(a=>a.packageName===chosen)){
    bridge.target.value='';launchTicket=null;
    return fail('App no longer detected. Open it, then use Refresh Apps in Connections → Android.');
   }
   if((bridge.qaEnabled&&!bridge.qaEnabled())||epoch!==mapEpoch||mapGate()){draw();return}
   if(launchTicket?.value!==ticket||bridge.target.value!==chosen||mode!=='map'||document.hidden||!$('mission-model-key').value.trim())return fail('Setup changed. Check the target and credentials and retry.');
  }catch(e){return fail(e.message)}finally{preparing=false}
  try{sessionStorage.removeItem(savedMapKey);localStorage.removeItem(savedMapKey)}catch{}
  starting=true;startError='';inspector=null;applicationMap=null;
  openSelectedApp();
  draw();
  const target=bridge.target.value;
  const controller=missionController();
  mapController=controller;
  mapRun={limit:observationLimit,repository:mapRepo(),build:sessionStorage.getItem('qa-installed-build:'+target),startedAt:Date.now(),runId:crypto.randomUUID(),packageName:target,status:'running',screens:[],steps:[],calls:[]};
  if(allowMapKey)mapGrant={id:mapRun.runId,key:$('mission-model-key').value.trim(),until:Date.now()+115000};
  allowMapKey=false;
  const timer=setTimeout(()=>{mapGrant=null;controller.abort()},115000);
  mapRun.time=new Date().toLocaleTimeString('en-GB');
  try{
   const {code,meta}=resolved;
   requireApproval(meta,mapRun.runId);inspector=meta;draw();
   applicationMap=await phone.inspect(code,inspector,mapRun,controller.signal,async()=>{
    draw();
    const checkpoint={...mapRun,status:'Inconclusive',coverage:{...mapRun.coverage,partial:true,reason:'Checkpoint · exploration not finalized'}};
    recordMap(checkpoint,inspector,'');
    try{await storedMap(checkpoint.runId,checkpoint)}catch{startError='Checkpoint images unavailable.'}
   });
  }catch(e){mapRun.status='failed';startError=controller.signal.aborted?'Exploration stopped or timed out.':e.message}
  finally{
   clearTimeout(timer);
   mapGrant=null;const status=controller.signal.aborted?'stopped':mapRun.status;
   if(status!=='completed'&&mapRun.coverage)Object.assign(mapRun.coverage,{partial:true,reason:startError||status});
   mapRun.status=status;mapRun.finishedAt=Date.now();recordMap(mapRun,inspector,startError);mapRun.historyRecorded=true;
   if(mapRun.screens.length)try{await storedMap(mapRun.runId,mapRun)}catch{startError+=' Map storage unavailable.'}
   try{
    const result=JSON.stringify({run:mapRun,map:applicationMap,skill:inspector,error:startError},(key,v)=>key==='screenshot'?undefined:v);
    sessionStorage.setItem(savedMapKey,result);localStorage.setItem(savedMapKey,result)
   }
   catch{startError+=' Result available in this tab only.'}
   try{await bridge.command('exploration-finished',{status,ticket,runId:mapRun.runId})}
   catch{startError+=(startError?' ':'')+'Automatic return unavailable. Check the connection and Bridge version.'}
   starting=false;draw();
  }
 }
 function mapUsage(run){
  if(!run)return '';
  const known=run.calls.filter(call=>call.usage);
  if(run.calls.length&&!known.length)return 'Token usage unavailable';
  const usage={input:0,output:0,total:0};
  for(const call of known)for(const key of Object.keys(usage))usage[key]+=call.usage[key];
  return tokenUsage({requested:true,usage})+(known.length<run.calls.length?' (partial)':'');
 }
 function draw(focus=false){
  if(bridge.administration)return;
  const maps=mode==='map',connected=bridge.connected(),target=bridge.target.value;
  if((['plan','gherkin','custom'].includes(mode))&&connected&&target&&!extra.running()&&!custom.running())prepareLaunch(target);
  const run=maps?mapRun:bridge.report(),active=run?.status==='running',count=run?.screens?.length||0;
  const ok=run?.status==='completed'&&count>0&&(!target||target===run.packageName);
  const done=maps?(ok?2:connected&&target&&(launchTicket?.value||starting||active)?1:0):step;
  const index=maps?Math.min(done,1):selected;
  const list=maps?['Connect device','Map application']:labels.map((name,i)=>w?.steps[i]?.title||name);
  const blocked=i=>!!storyGate(i)||offline||!w||!!checks[i]||(i===3&&(!targetOK()||active));
  const outcome=suiteVerdict(rows);
  const outputs=maps?['Device ready',count+' screens']:[rows.length+' stories',rows.length+' drafts','Approved',rows.filter(r=>r.result==='Pass').length+'/'+rows.length+' passed','HTML ready'];
  const source=w&&!offline?w.repo+' · '+w.sha.slice(0,8):(busy?'Checking sources':'Sources unavailable');
  $('source-state').textContent=source+(error&&!w?' · '+error:'');
  root.innerHTML=`<div class="wf-top"><div class="wf-tabs" role="group" aria-label="Mission type"><button data-mode="map" aria-pressed="${maps}">Map application</button><button data-mode="plan" aria-pressed="${mode==='plan'}">Mission Chat</button><button data-mode="custom" aria-pressed="${mode==='custom'}">Workflow builder</button></div><header class="mission-mode-title panel-head"><div><h2></h2><p></p></div></header>
  <span class="wf-progress">${done} / ${list.length} complete <progress value="${done}" max="${list.length}"></progress></span>
  ${maps?btn('map-reset','Reset',starting||active||savingMap,false):btn('restart','Reset',!!busy,false)}</div>
  ${maps?'':`<div class="wf-actions source-line">${dot(busy&&!w?null:!!w&&!offline,source)}${btn('again','Recheck',!!busy,false)}${btn('settings','Connections',!!busy,false)}</div>`}
  ${maps?missionUsage(mapRun?.calls||[]):missionUsage()+historyPanel()}
  <div class="wf-grid"><div class="wf-track">${list.map((title,i)=>{
    const complete=i<done,bad=!complete&&(maps?((i===1&&mapGate())||!connected||!target||startError||run?.status==='failed'):blocked(i)||i===step&&error);
    const verdict=!maps&&i===3&&complete&&outcome!=='Completed'?outcome:'';
    const status=verdict||(complete?'Done':i===done&&(maps?active||starting:busy)?'Running':bad?'Blocked':i!==done?'Waiting':!maps&&i===2?'Approval':'Ready');
    const inputs=maps?dot(connected,'Android adapter')+dot(connected&&!!target&&!!launchTicket?.value,'App confirmed'):
     (i===2?dot(step>=2,'Human review'):dot(checks[i]===undefined?null:!checks[i]&&!storyGate(i),w?.steps[i]?.use||'Skill'))+
     (i>0&&i!==2?dot(step>=i?true:null,w?.steps[i]?.input||'Input'):'')+
     (i===3?dot(connected,'Bridge')+dot(targetOK(),'App selected'):'');
    const mapSkill=maps&&i===1;
    const info=stepDetails(maps?[]:events,i);
    const meta=info.last?.revision?info.last:verified[i];
    const provenanceVisible=!maps&&i!==2&&!info.last?.manual&&meta?.revision&&meta.workflowRevision===w?.sha;
    const executor=info.models?(i===2?'Human approval · AI review · ':'Model · ')+info.models+(i===3?' · Android adapter':''):info.last?.manual?'Manual drafting':executorLabel(i,maps);
    const models=mapSkill?[...new Set((mapRun?.calls||[]).map(c=>c.model).filter(Boolean))]:[];
    return `<button class="wf-card ${mode==='stories'?'story-card':''} ${verdict?verdict==='Failed'?'blocked':'review':complete?'done':bad?'blocked':status==='Approval'?'review':''}" data-index="${i}" aria-current="${index===i}" ${maps||i>step||busy?'disabled':''}>
    <span class="wf-num">${verdict?'!':complete?'✓':'0'+(i+1)}</span><span class="wf-title">${escape(title)}</span><span class="wf-state">${status}</span>
    <span class="wf-io">${inputs}<span>›</span>${dot(verdict?verdict==='Failed'?false:null:complete?true:bad?false:null,complete?outputs[i]:bad?'Blocked':'Pending')}</span>
    ${!complete&&(maps?i===1&&mapGate():verified[i]&&storyGate(i))?'<span class="skill-ref">'+escape(maps?mapGate():storyGate(i))+'</span>':''}
    <span class="executor-ref">${mapSkill?escape(['app-inspector',...models].join(' · ')):escape(executor)}</span>
    ${mapSkill&&mapRun?'<span class="skill-ref">'+escape(mapUsage(mapRun))+'</span>':''}
    ${mapSkill&&inspector?'<span class="skill-ref">GitHub · '+escape(inspector.repo)+' · v'+escape(inspector.version)+' · '+escape(inspector.revision.slice(0,8))+'</span>':''}
    ${info.tokens?'<span class="skill-ref token-line">'+escape(info.tokens)+'</span>':''}
    ${provenanceVisible?'<span class="skill-ref">'+escape(meta.name+' · v'+meta.version+' · '+meta.repo+' @ '+meta.revision.slice(0,8))+'</span>':''}</button>`;
  }).join('')}</div><section class="panel wf-detail" tabindex="-1"><div class="wf-kicker">${maps?'ANDROID ADAPTER':index===2?'HUMAN REVIEW':escape(w?.steps[index]?.use||'GITHUB')} · STEP 0${index+1}</div><h2>${escape(list[index])}</h2>${maps?(inspector?skillOrigin(inspector,{state:mapRun.status,time:mapRun.time}):''):provenance(index)}<div id="workarea"></div>
  <p role="alert" class="wf-error">${escape(maps?mapGate()||startError:(index>=step&&verified[index]&&storyGate(index))||error||checks[index]||'')}</p>
  <footer>Save reports separately. Checkpoints exclude screenshots and require this browser.</footer></section></div>`;
  const area=$('workarea');
  if(mode==='stories'){
   const label=document.createElement('label');
   label.className='knowledge-choice';
   const toggle=document.createElement('input');toggle.type='checkbox';toggle.style.width='auto';toggle.checked=useMemory;toggle.disabled=!!busy;
   toggle.onchange=()=>{useMemory=toggle.checked;draw()};
   const caption=document.createElement('span'),hint=document.createElement('small');
   caption.textContent='Use QA knowledge';hint.textContent='Share documents, lessons and matching run summaries with skills and the selected model.';
   caption.append(hint);label.append(toggle,caption);
   root.querySelector('.wf-top').after(label,progress.panel);machine.refresh();
   const detail=events.findLast(e=>e.index===index)?.memoryLabel;
   if(detail){const hint=document.createElement('small');hint.textContent=detail;area.before(hint)}
  }
  root.querySelector('.mission-mode-title p').textContent={stories:'Prepare scenarios from user stories and review them before execution.',map:'Explore the selected app and capture its screens.',gherkin:'Execute approved Gherkin scenarios on Android.',plan:'Describe a testing goal and review the proposed approach.',custom:'Arrange skills and decision gates, then run each step.'}[mode];
  root.querySelector('.mission-mode-title h2').textContent=root.querySelector('[data-mode][aria-pressed=true]')?.textContent ?? (mode==='stories'?'Saved story run':'Saved Gherkin result');
  for(const tab of root.querySelectorAll('[data-mode]')){
   iconButton(tab,tab.dataset.mode,tab.textContent);
   tab.append(({stories:'Stories',map:'Map',gherkin:'Gherkin',plan:'Chat',custom:'Workflow'})[tab.dataset.mode]);
  }
  root.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{if(['map','plan','custom'].includes(b.dataset.mode)&&!busy&&!extra.running()&&!custom.running()){mode=b.dataset.mode;if(mode==='map')void refreshMapGate();draw()}});
  if(bridge.desktop&&maps){
   custom.show(false);extra.show('');
   root.querySelectorAll(':scope > :not(.wf-top), .wf-top > :not(.wf-tabs,.mission-mode-title)').forEach(el=>el.remove());
   desktopMap(root);
   if(desktopMap.running())root.querySelectorAll('[data-mode]').forEach(b=>b.disabled=true);
   return;
  }
  if(bridge.desktop&&connected)root.querySelector('.mission-mode-title p').textContent+=' · '+bridge.target.dataset.serial+' · '+target;
  if(!hasSources(bridge.sources())&&!step&&['map','plan'].includes(mode)){
   custom.show(false);extra.show('');
   root.querySelectorAll(':scope > :not(.wf-top), .wf-top > :not(.wf-tabs,.mission-mode-title)').forEach(el=>el.remove());
   root.insertAdjacentHTML('beforeend','<section class="panel wf-detail"><h2>Configure Mission sources</h2><p>Add a skills repository in Sources.</p>'+btn('setup-sources','Set up sources')+'</section>');
   $('setup-sources').onclick=()=>openConnection('repos-panel');return;
  }
  if(maps)root.querySelector('.wf-top').after(progress.panel);
  extra.show(mode);custom.show(mode==='custom');
  if(['gherkin','plan','custom'].includes(mode)){
   root.querySelectorAll(':scope > :not(.wf-top), .wf-top > :not(.wf-tabs,.mission-mode-title)').forEach(el=>el.remove());
   return;
  }
  if(maps){
   if(!connected)launchTicket=null;
   $('map-reset').onclick=()=>{
    if(starting||mapRun?.status==='running'||savingMap)return;
    if(mapRun&&!confirm('Reset this mapping session? The current preview will close. History and saved maps will stay on this device.'))return;
    try{clearMapResult(mapRun?.runId,[sessionStorage,localStorage])}
    catch{startError='Could not clear the local session. Please retry.';draw();return}
    const url=new URL(location.href);url.searchParams.delete('mapResult');history.replaceState(null,'',url);
    if(mapChoice?.id==='latest')mapChoice=null;
    allowMapKey=false;inspector=applicationMap=mapRun=mapController=launchTicket=null;startError='';bridge.feedback.textContent='';
    draw();
   };
   if(connected&&target&&!starting&&!active)prepareLaunch(target);
   area.innerHTML=`<p>${connected?'Connected':'Android adapter planned · ADB and UI Automator.'}</p><strong>${escape(connected&&target?[launchTicket?.label||bridge.target.selectedOptions?.[0]?.textContent,launchTicket?.version,launchTicket?.build&&'Build '+launchTicket.build].filter(Boolean).join(' · '):'Choose an app in Connections → Android')}</strong>
   <p>${escape(connected&&target?target+' · '+(bridge.target.dataset.origin||'Android adapter'):'')} · ${$('vault-lock').hidden?'Vault locked':'Vault unlocked'} · ${$('mission-model-key').value.trim()?'AI key present':'AI key unavailable'}</p>
   <p>Exploration opens the app and taps navigation controls on your phone. The model receives screen labels and selects one navigation action per observation, with a 115 s time limit. Stops after 3 repeated views or when the inspector stops. Counts describe observed controls only.</p><label>Observation limit<select id="map-limit" ${active||starting?'disabled':''}>${[6,12,18].map(n=>'<option '+(observationLimit===n?'selected':'')+'>'+n+'</option>').join('')}</select></label>
   ${!starting&&!active?'<label class="map-grant"><input type="checkbox" id="allow-map-key" '+(allowMapKey?'checked':'')+'><span><strong>Use AI after auto-lock</strong><small>This run only · up to 115 seconds. Manual lock revokes access.</small></span></label>':''}
   <a href="#connections" id="setup">View planned adapters</a><p role="status">${escape(bridge.feedback.textContent)}</p>
   ${active?btn('halt','Stop exploration'):btn('explore',launchTicket?.unsupported?'Bridge update required':launchTicket?.error?'Retry app preparation':connected&&target&&!launchTicket?.value?'Preparing selected app…':'Explore selected app',!!mapGate()||!connected||!target||starting||savingMap||launchTicket?.unsupported||(!launchTicket?.value&&!launchTicket?.error))}
   ${run?`<h3>Latest run · ${escape(run.appLabel||run.packageName)}</h3><p>${escape(run.coverage?.partial&&run.status==='completed'?'Completed · Partial coverage':run.status)} · ${count} observations</p><p>${run.coverage?escape(coverageText(run.coverage)):''}</p><ol class="map-path">${run.screens?.map((s,i)=>`<li><span class="wf-num">${String(i+1).padStart(2,'0')}</span><strong>${escape(s.window||'Screen')}</strong><small>${s.nodes?.length||0} nodes</small></li>`).join('')||''}</ol>${btn('export-map','JSON',active,false)}`:''}`;
   if($('allow-map-key'))$('allow-map-key').onchange=e=>allowMapKey=e.target.checked;
   $('setup').onclick=e=>{e.preventDefault();openConnection('android-card')};
   area.insertAdjacentHTML('afterbegin','<p class="map-inspector"><strong>App Inspector</strong> · '+(inspector?escape(inspector.repo)+' @ '+escape(inspector.revision.slice(0,8))+' · v'+escape(inspector.version):'Configured skill sources')+' · Android adapter</p>'+ (mapRun?.calls?.length?'<details class="map-decisions"><summary>Model decisions · '+mapRun.calls.length+'</summary>'+mapRun.calls.map((call,i)=>'<p>Decision '+(i+1)+' · '+escape(call.model||'Model unavailable')+' · '+escape(tokenUsage({...call,requested:true}))+'</p>').join('')+'</details>':''));
   if(launchTicket?.error)area.insertAdjacentHTML('beforeend','<p role="alert">App preparation: '+escape(launchTicket.error)+'</p>');
   $('map-limit').onchange=e=>{observationLimit=mapLimit(Number(e.target.value));draw()};
   if($('explore')){
    const box=document.createElement('section');$('explore').before(box);
    costPanel(box,[{task:'inspect-app',repeat:observationLimit-1,extra:3800}],null,'Exploration estimate');
    $('explore').onclick=exploreWithSkill;
   }
   if($('halt'))$('halt').onclick=()=>mapController?.abort();
   if(run?.screens?.length){
    area.insertAdjacentHTML('beforeend',btn('view-map','View map',active,false)+btn('map-pdf','Export PDF',active||starting,true)+btn('save-app-map','Save to repo',active||savingMap||!mapRepo(),false)+'<p id="map-save-status" role="status"></p>');
    $('view-map').onclick=()=>showMap(run);
    $('map-pdf').onclick=e=>exportMapPDF(run,e.currentTarget);
    const tools=document.createElement('div');tools.className='map-tools';area.append(tools);
    tools.append($('view-map'),$('map-pdf'),$('export-map'),$('save-app-map'));
    $('save-app-map').onclick=async()=>{
     const key=project(),path='qa/maps/'+encodeURIComponent(run.runId)+'.json';
     if(run.repository&&key.repo!==run.repository){startError='Select the original application repository.';draw();return}
     if(!confirm('Save screen captures and navigation to '+key.repo+'/'+path+'?'))return;
     savingMap=true;draw();
     try{
      const data=await app('/contents/'+path,key,{message:'Save application map '+run.runId,content:btoa(Array.from(new TextEncoder().encode(JSON.stringify(run)),b=>String.fromCharCode(b)).join(''))});
      startError='Map saved · '+data.commit.sha.slice(0,8);
     }catch(e){startError=e.message}
     savingMap=false;bridge.feedback.textContent=startError;draw();
    };
   }
   if($('export-map'))$('export-map').onclick=applicationMap&&applicationMap.runId===run.runId?()=>download('application-map.json','application/json',JSON.stringify({...applicationMap,calls:mapRun.calls},null,2)):()=>download('partial-application-map.json','application/json',JSON.stringify(mapRun,null,2));
   return;
  }
  root.querySelectorAll('[data-mode]').forEach(b=>b.disabled=!!busy);
  $('again').onclick=check;$('settings').onclick=connections;
  $('restart').onclick=()=>{if(step&&!confirm('Discard this run and check the latest skill revision?'))return;
   mode='map';machine.reset();void progress.clear(runId);localReply=undefined;pinnedScope=null;runId=runStart=undefined;journal.reset();rows=[];verified=[];events=[];generation='';step=selected=0;checks=[];w=null;html=error=commit=appRev='';check()};
  root.querySelectorAll('[data-index]').forEach(b=>b.onclick=()=>{selected=Number(b.dataset.index);draw(true)});
  if(busy){
   area.innerHTML='<p role="status">'+escape(busy)+'…</p>'+(controller&&step===3&&!busy.includes('Commit')?btn('cancel','Stop',false,false):'');
   if($('cancel'))$('cancel').onclick=()=>controller.abort();return;
  }
  const past=index<step;
  const breakdown=index>=3&&rows.some(r=>r.result)?'<div class="verdict-strip">'+['Pass','Fail','Inconclusive'].map(v=>verdictBadge(v).replace('>'+v+'<','>'+rows.filter(r=>r.result===v).length+' '+v+'<')).join('')+'</div>':'';

  const cards=breakdown+rows.map((r,i)=>`<article><strong>${escape(r.file)}</strong>${index<2?reading(r.text,"story"):index>=3&&r.result?'':reading(r.scenario)}
   ${r.result&&index>=3?resultView(r,i)+(r.image?'<img alt="Device evidence" style="width:100%" src="'+r.image+'">':''):''}</article>`).join('');
  if(!w)area.innerHTML='<p>Workflow unavailable. Check GitHub access and retry. No local fallback.</p>';
  else if(past)area.innerHTML=cards+'<div class="step-buttons">'+btn('reopen',index===2?'Edit scenarios':('Repeat step · '+labels[index]))+(step<5?btn('resume','Resume workflow'):btn('html','Download HTML report'))+'</div>';
  else if(index===0){
   area.innerHTML=`<p>Choose one Markdown or TXT file per story. Model-backed steps send their inputs to the selected provider.</p>
   <label class="wf-drop"><strong>Choose files or drop them here</strong>TXT · MD · up to 30 files<input type="file" multiple accept=".txt,.md,.markdown" id="stories" ${blocked(0)?'disabled':''}></label>
   <section class="story-repository"><div><strong>Application repository</strong><small>${escape($('app-url').value.replace(/^https:\/\/github\.com\//,'')||'No repository selected')}</small></div>
   <div class="repo-actions">${btn('select-story-repo',appOK?'Change repository':'Choose repository',false,!appOK)}${btn('fetch-stories','Load stories',blocked(0)||!appOK,appOK)}</div></section>`;
   const estimate=document.createElement('section');area.querySelector('.wf-drop').before(estimate);
   function priceStories(records,extra,caption){
    costPanel(estimate,[{task:'load-stories',skill:verified[0],records,extra:extra+(useMemory?3000:0)}],runId,caption);
   }
   priceStories(rows.length?rows.map(r=>r.text):[''],rows.length?0:1000,rows.length?'Story analysis':'Example · one 1 KB story');
   if(rows.length){
    area.insertAdjacentHTML('beforeend',rows.map((r,i)=>`<label>${escape(r.file)}<textarea data-story="${i}" rows="5">${escape(r.text)}</textarea></label>`).join('')+btn('use-stories','Use these stories',!!blocked(0)));
    area.querySelectorAll('[data-story]').forEach(t=>t.oninput=()=>priceStories(Array.from(area.querySelectorAll('[data-story]'),f=>f.value),0,'Story analysis'));
    $('use-stories').onclick=()=>loadFiles(async()=>Array.from(area.querySelectorAll('[data-story]'),el=>({file:rows[Number(el.dataset.story)].file,text:el.value})));
   }
   const read=files=>{
    if(!files.length||blocked(0))return;
    loadFiles(async()=>{
     if(files.length>30||files.some(f=>!/[.](txt|md|markdown)$/i.test(f.name)||f.size>262144))throw Error('Select up to 30 TXT or Markdown files, 256 KB each.');
     return Promise.all(files.map(async f=>({file:f.name,text:await f.text()})));
    })
   };
   $('stories').onchange=e=>read([...e.target.files]);
   const drop=root.querySelector('.wf-drop');drop.ondragover=e=>e.preventDefault();drop.ondrop=e=>{e.preventDefault();read([...e.dataTransfer.files])};
   $('select-story-repo').onclick=chooseAppRepository;
   $('fetch-stories').onclick=()=>task('Finding story files',discoverStories);
   if(appOK && catalog?.repo===project().repo){
    area.insertAdjacentHTML('beforeend','<p>File search · GitHub API · 0 model tokens. Use selected file to run model analysis.</p>');
    if(catalog.files.length){
     area.insertAdjacentHTML('beforeend','<label>Story file<select id="story-file"><option value="">Choose a file…</option>'+catalog.files.map((file,i)=>'<option value="'+i+'">'+escape(file.path)+'</option>').join('')+'</select></label>'+btn('load-selected','Use selected file',true));
     const picker=$('story-file'), use=$('load-selected');
     picker.onchange=()=>{use.disabled=picker.value===''||!!blocked(0);priceStories([''],picker.value===''?1000:catalog.files[Number(picker.value)].size,picker.value===''?'Example · one 1 KB story':'Selected story analysis')};
     use.onclick=()=>loadFiles(null,{repo:catalog.repo,revision:catalog.revision,file:catalog.files[Number(picker.value)]});
    }else area.insertAdjacentHTML('beforeend','<p role="status">No Markdown or TXT files found in this repository.</p>');
   }
  }else{
   const info=['','Model routing: '+escape([engine.selectedOptions[0].textContent,engine.value&&route.value,engine.value&&route.value==='manual'&&$('model-id').value].filter(Boolean).join(' · '))+'. Change it in Connections → Models.','Generated by '+escape(generation)+'. Review and approve the drafts.','Android adapter runs approved steps in the selected app and records the observed result.','Review the results before creating the offline HTML report. It may contain original screenshots.'];
   area.innerHTML='<p>'+info[index]+'</p>'+(index===2?review():cards)+btn('advance',actions[index],!!blocked(index));
   if(index===1){
    const attempt=events.findLast(e=>e.index===1);
    if(step===1&&error&&attempt?.state==='Failed'&&attempt?.requested&&attempt.state!=='Stopped'&&!blocked(1)&&allowManualDrafts(verified)){
     const offer=document.createElement('section'),message=document.createElement('p'),accept=document.createElement('button');
     offer.className='panel';message.textContent='Replan · keep loaded stories and write Gherkin manually. This replaces the draft response. Review and approval are still required. Extra AI cost $0 for drafting. The previous request may have been billed.';
     accept.className='secondary';accept.textContent='Approve manual drafting';
     const expected=runId;
     accept.onclick=()=>{
      if(expected!==runId||step!==1||machine.locked||!allowManualDrafts(verified))return;
      task('Manual drafting',async()=>{
       for(const row of rows){delete row.assessment;delete row.generated;row.scenario=''}
       generation='tester · manual replan';
       events.push({index:1,manual:true,name:'Manual drafting',state:'Approved',time:new Date().toLocaleTimeString('en-GB')});
       advance();
      });
     };
     offer.append(message,accept);$('advance').before(offer);
    }
    const files=mapCatalog&&mapCatalog.repo===project().repo?mapCatalog.files:[];
    const latest=mapRun&&mapRun.repository===mapRepo()&&mapRun.screens?.length&&mapFitsBuild(mapRun)&&(!target||target===mapRun.packageName)?mapRun:null;
    area.querySelector('#advance').insertAdjacentHTML('beforebegin','<section class="story-repository"><label>Application map (optional)<select id="draft-map"><option value="">Story only</option>'+ (latest?'<option value="latest">Latest exploration · '+escape(latest.packageName)+' · build '+escape(latest.build||'unknown')+'</option>':'')+files.map((f,i)=>'<option value="'+i+'">'+escape(f.path)+'</option>').join('')+'</select></label>'+btn('list-maps','Load repository maps',!!busy||!appOK,false)+'<p role="status">'+escape(chosenMap()?'Selected · '+chosenMap().packageName+' · build '+(chosenMap().build||'unknown'):mapCatalog?.repo===project().repo&&!files.length?'No maps in qa/maps.':'')+'</p></section>');
    const picker=$('draft-map');picker.disabled=!!busy;picker.value=chosenMap()?mapChoice.id:'';
    $('list-maps').onclick=()=>task('Finding application maps',loadMapFiles);
    picker.onchange=()=>{
     const id=picker.value,key=project();mapChoice=null;
     if(!id){draw();return}
     task('Loading application map',async()=>{
      const raw=id==='latest'?latest:JSON.parse(decode(await app('/git/blobs/'+files[Number(id)].sha,key)));
      if(target&&raw.packageName!==target)throw Error('Map belongs to another Android application.');
      if(!mapFitsBuild(raw))throw Error('Map belongs to another application build.');
      mapChoice={repo:key.repo,id,map:compactMap(raw)};
     });
    };
   }
   if(index===3){
    if(connected&&target&&!busy&&!scenarioTicket)prepareLaunch(target);
    const button=$('advance');
    if(launchTicket?.error){button.textContent='Retry app preparation';button.title=launchTicket.error}
    else if(!launchTicket?.value){button.disabled=true;button.textContent='Preparing selected app…'}
    else if(!launchTicket.scenarioReturn){button.disabled=true;button.textContent='Update Android adapter for scenario return'}
   }
   const costBox=document.createElement('section');$('advance').before(costBox);
   function forecast(){
    const drafts=rows.map(r=>r.scenario||r.text||''),jobs=[],memory=useMemory?3000:0;
    if(index<=1&&localReply?.index!==1)jobs.push({task:'prepare-gherkin',skill:verified[1],records:rows.map(r=>r.text),extra:memory,map:chosenMap()});
    if(index<=3)jobs.push({task:'execute-android',skill:verified[3],records:drafts,extra:memory+(index===1?500*rows.length:0)});
    if(localReply?.index===4){costBox.textContent='Saved response · no additional AI cost';return}
    jobs.push({task:'execution-report',skill:verified[4],records:index===4?modelRecords(4):drafts,extra:memory+(index<4?300*rows.length:0)});
    costPanel(costBox,jobs,runId);
   }
   forecast();
   if(localReply?.index===step)$('advance').textContent='Finish from saved response';
   $('advance').onclick=()=>action();
   const refreshQuality=index===2?qualityPanel(area,rows,events.findLast(e=>e.index===1),runId,task,async signal=>{
    if(progress.version(runId))await saveProgress(false,true);
    await assess(rows,events,phone,signal,runId);
   }):null;
   area.querySelectorAll('textarea').forEach(el=>el.oninput=()=>{rows[el.dataset.i].scenario=el.value;el.closest("details").nextElementSibling.innerHTML=reading(el.value);refreshQuality?.(Number(el.dataset.i));forecast()});
  }
  if(step>=3){
   area.insertAdjacentHTML('beforeend',`<section class="feature-export">${!commit&&repositories.length?'<label>Save to repository<select id="commit-target">'+options(destinationRepo)+'</select></label>':''}<div class="step-buttons">${files()}${commit?'<span>Committed · '+escape(commit.slice(0,8))+'</span>':btn('commit','Commit .feature',(repositories.length?!destinationRepo:!appOK)||!$('app-key').value.trim(),false)}</div><p>Project default branch · qa/features · optional write</p></section>`);
   $('feature').onclick=()=>download('stories.feature','text/plain',feature());
   if($('commit-target'))$('commit-target').onchange=()=>{destinationRepo=$('commit-target').value;draw()};
   if($('commit'))$('commit').onclick=()=>{
    const path='qa/features/stories-'+Date.now()+'.feature';
    const destination=repositories.length?{repo:destinationRepo,token:$('app-key').value.trim()}:project();
    if(!confirm('Create '+destination.repo+'/'+path+' on its default branch?'))return;
    task('Commit feature',async()=>{
     const data=await app('/contents/'+path,destination,{message:'Add reviewed Android scenarios',content:btoa(Array.from(new TextEncoder().encode(feature()),n=>String.fromCharCode(n)).join(''))});
     commit=data.commit.sha;
    })
   };
  }
  if($('reopen'))$('reopen').onclick=()=>{
   if(!index){void progress.clear(runId);runId=runStart=undefined;pinnedScope=null}
   localReply=undefined;step=selected=index;if(step)readyStory();else machine.reset();
   html=error='';
   if(index<=2)commit='';
   if(index<=3)for(const row of rows){
    delete row.deviceRunId;delete row.deviceIndex;delete row.result;delete row.bridgeResult;delete row.verification;delete row.note;delete row.at;delete row.image;
   }
   draw(true);
  };
  if($('resume'))$('resume').onclick=()=>{selected=step;draw(true)};
  if($('html'))$('html').onclick=()=>download('QA-report-'+Date.now()+'.html','text/html',html);
  if(focus){const panel=root.querySelector('.wf-detail');panel.focus({preventScroll:true});if(innerWidth<950||panel.getBoundingClientRect().top<0)panel.scrollIntoView({block:'start'})}
 }
 let last='';
 function sync(){
  if(!bridge.connected()||launchTicket?.target!==bridge.target.value)launchTicket=null;
  const key=[bridge.connected(),bridge.target.dataset?.serial,bridge.target.value,bridge.report()?.status].join('/');
  if(last!==key){last=key;if(!busy)draw()}
  else if(mode==='map')draw();
 }
 new MutationObserver(sync).observe($('android-card'),{subtree:true,childList:true,characterData:true});
 bridge.target.addEventListener('change',()=>{allowMapKey=false;launchTicket=null;startError='';sync()});
 async function replayStories({record,mode:strategy,updates}){
  const s=record.snapshot,config=bridge.sources();
  const available=()=>!busy&&!step&&!runId&&!extra.running()&&!custom.running()&&!starting&&!machine.locked;
  if(!available())throw Error('Reset the current Stories run before replay.');
  const current=()=>JSON.stringify([bridge.sources(),bridge.target.value,sessionStorage.getItem('qa-installed-build:'+bridge.target.value),localStorage.getItem('qa-project-repo'),engine.value,route.value,$('model-id').value]);
  const before=current(),pins=storyRevisions(s,strategy,updates,config);
  if((s.target||'')!==bridge.target.value||s.project!==(localStorage.getItem('qa-project-repo')||applicationRepo(bridge.target.value)))throw Error('Select the recorded target and project.');
  const drift=[],build=bridge.target.value?sessionStorage.getItem('qa-installed-build:'+bridge.target.value):null;
  if(build!==s.build)drift.push('Build · '+(s.build||'unknown')+' → '+(build||'unknown'));
  if(record.replay.route!==[engine.value,route.value,$('model-id').value].join('/'))drift.push('Model routing differs');
  const latest=strategy==='latest';
  if(!latest&&!/^[a-f0-9]{40}$/i.test(s.workflow.revision||''))throw Error('Missing workflow commit');
  const plan=await definition(latest?config:config.map(x=>x.name===s.workflow.repo?{...x,ref:s.workflow.revision}:x).sort((a,b)=>Number(b.name===s.workflow.repo)-Number(a.name===s.workflow.repo)));
  if(plan.repo!==s.workflow.repo||plan.id!==s.workflow.id)throw Error('Workflow source changed');
  if(plan.sha!==s.workflow.revision)drift.push('Workflow · '+plan.sha.slice(0,8));
  plan.pins=pins;
  const meta=[];
  for(const [i,item] of plan.steps.entries()){
   if(i===2)continue;
   await moduleFor(plan,i,m=>meta[i]=m);
   const errors=dependencies(meta[i],meta.filter(Boolean).slice(0,-1));
   if(errors.length)throw Error(errors.join(' · '));
   if(item.use!==s.plan[i].key||meta[i].revision!==s.plan[i].revision||meta[i].version!==s.plan[i].version||meta[i].repo!==s.plan[i].repo)
    drift.push(item.use+' · '+meta[i].version+' @ '+meta[i].revision.slice(0,8));
  }
  if(!available()||before!==current())throw Error('Configuration changed. Check again.');
  if(strategy==='exact'&&drift.length)throw Error('Exact replay blocked · '+drift.join(' · '));
  if(!confirm([strategy+' · Stories',...drift,drift.length?'':'No detected changes to selected skills, routing or build.', 'Load this configuration? Select files again. QA memory is off. Review costs and approve each stage.'].filter(Boolean).join('\n')))return false;
  await restoreChecks(meta,readSkillSource,invoke,plan);
  if(!available()||before!==current())throw Error('Configuration changed. Check again.');
  w=plan;verified=meta;checks=plan.steps.map(()=>'');useMemory=false;offline=false;mode='stories';selected=0;mapChoice=null;error='';
  progress.notice('Replay · '+strategy+' · '+s.id+' · select inputs to start. Reset returns to current sources.');
  location.hash='run';draw();window.scrollTo(0,0);return true;
 }
 window.addEventListener('qa-replay',async({detail})=>{
  try{
   if(bridge.qaEnabled && !bridge.qaEnabled())return detail.done('QA Assistant disabled.');
   if(detail.record.name==='Test User Stories')return detail.done('Use Workflow builder for new runs.');
   if(!await custom.replay(detail,()=>!busy&&!step&&!extra.running()&&!starting&&!machine.locked))return detail.done('Replay cancelled.');
   mode='custom';location.hash='run';draw();detail.done('Loaded into Custom.');window.scrollTo(0,0);
  }catch(e){detail.done(e.message)}
 });
 window.addEventListener('beforeunload',e=>{if(rows.length&&!(step===4&&!busy&&Date.now()<returnWindow)){e.preventDefault();e.returnValue=true}});
 function updateGates(){
  if(mode==='stories'||mode==='map')draw();
 }
 window.addEventListener('mission-approval-change',updateGates);
 window.addEventListener('skill-decisions-changed',updateGates);
 window.addEventListener('storage',e=>{
  if(e.key&&e.key!=='qa.chat.quarantine.v1')return;
  restoreChecks(verified,readSkillSource,invoke,w).catch(()=>{}).finally(updateGates);
  if(mode==='map')void refreshMapGate();
  updateGates();
 });
 window.addEventListener('mission-sources-changed',()=>{mapEpoch++;mapMeta=null;if(step&&mode==='map')void refreshMapGate();if(!step&&!busy){w=null;check()}});
 const returned=new URL(location.href).searchParams.get('scenarioResult');
 if(returned){
  try{
   const readSaved=(storage,key)=>{try{return JSON.parse(storage.getItem(key))}catch{return null}};
   const [tabReturn,compactReturn]=[sessionStorage,localStorage].map(s=>readSaved(s,'qa-scenario-return'));
   const saved=compactReturn?.runId===returned&&compactReturn.rows?.[0]?.deviceRunId!==tabReturn?.rows?.[0]?.deviceRunId?compactReturn:[tabReturn,compactReturn].find(r=>r?.runId===returned);
   const other=readSaved(localStorage,'qa-phone-return');
   if(other?.id===returned&&['plan','custom','gherkin'].includes(other.page)){mode=other.page;if(mode==='custom')custom.restore(other.data);else extra.restore(other.data);history.replaceState(null,'',location.pathname+'#run')}
   else if(saved){if(!saved.scope)throw Error("Missing scope");pinnedScope=saved.scope;progress.attach(saved.runId,saved.checkpointVersion);({runId,runStart,runTarget,step,rows,events,appRev,generation,error}=saved);selected=step;mode='stories';if(step===4){readyStory();progress.notice('Android result restored · '+suiteVerdict(rows))}history.replaceState(null,'',location.pathname+'#run')}
  }catch{progress.notice('Could not restore the Android result. Check History or Resume before retrying.')}
 }
 check();
 if(!bridge.desktop&&!hasSources(bridge.sources())&&location.hash==='#run')openConnection('repos-panel',false);
 return {
  active:()=>!!desktopMap?.running()||starting||preparing||!!busy||extra.running()||custom.running()||savingMap,
  label:()=>desktopMap?.running()?'Mapa / sanity':starting?'Mapowanie':preparing?'Przygotowanie':savingMap?'Zapis mapy':busy||(extra.running()?'Mission Chat':custom.running()?'Workflow':''),
  cancellable:()=>!!desktopMap?.running()||!!controller||(starting&&!!mapController)||extra.running()||custom.running(),
  cancel(){if(desktopMap?.running())desktopMap.cancel();if(starting)mapController?.abort();controller?.abort();extra.cancel();if(custom.running())custom.cancel()},
  select(next){
   if(!['map','plan','custom'].includes(next)||this.active()||bridge.qaEnabled&&!bridge.qaEnabled())return false
   mode=next;draw();if(mode==='map')void refreshMapGate()
   return true
  }
 }
}

export function bridgeFinishStatus(data){
 if(data.status==='Stopped')return 'stopped';
 if(data.failed||data.status==='Failed'||data.status==='Blocked')return 'failed';
 return 'completed';
}
