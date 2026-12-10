import {browserCommand} from './browser-runner.js';
import {androidBridgeCommand,androidBridgeConnected,connectAndroidBridge,disconnectAndroidBridge,onAndroidBridge} from './android-bridge-client.js';
import {createMission,decideMissionGate} from './orchestration-core.js';
import {loadRepositoryResources} from './source-loader.js';

const $=id=>document.getElementById(id);
const storageKey='qa-orchestrator.host.v1';
const defaultState={sources:[],sessions:[],browserLog:[],androidLog:[],iosLog:[],browserSessionId:'',resourceScope:{mode:'all',sourceIds:[]},executionPreference:{mode:'auto',provider:'openai',model:''}};
let state=loadState();
let selectedSessionId='';
let browserSnapshot;
let androidSnapshot;
let busy=new Set();

function loadState(){
  try { return {...defaultState,...JSON.parse(localStorage.getItem(storageKey)||'{}'),settings:{...defaultState.settings,...JSON.parse(localStorage.getItem(storageKey)||'{}').settings}}; }
  catch { return structuredClone(defaultState); }
}
function save(){try{localStorage.setItem(storageKey,JSON.stringify(state));}catch{}}
function id(){return crypto.randomUUID();}
function time(value=Date.now()){return new Intl.DateTimeFormat(undefined,{hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(value);}
function date(value){return new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(new Date(value));}
function safeText(value){return String(value??'');}
function cleanTarget(raw){
  const url=new URL(raw);
  if(url.protocol!=='https:'||url.username||url.password||url.origin===location.origin) throw new Error('Use an HTTPS application URL without embedded credentials.');
  return url.href;
}
function setStatus(element,stateName,label){
  if(!element)return;
  element.textContent=label;
  element.dataset.state=stateName;
  element.classList.remove('status-live','status-partial','status-planned');
  element.classList.add(stateName==='connected'?'status-live':stateName==='error'?'status-partial':'status-planned');
}
function addLog(adapter,message,status='info'){
  const key=adapter==='browser'?'browserLog':adapter==='ios'?'iosLog':'androidLog';
  state[key].unshift({id:id(),at:new Date().toISOString(),message:safeText(message),status});
  state[key]=state[key].slice(0,100);
  save();
  renderLogs(adapter);
}
function renderLogs(adapter){
  const root=$(adapter+'-log');
  const entries=state[adapter==='browser'?'browserLog':adapter==='ios'?'iosLog':'androidLog'];
  root.replaceChildren();
  if(!entries.length){root.innerHTML='<li class="empty-state">No adapter events yet.</li>';return;}
  for(const entry of entries){
    const row=document.createElement('li');
    const stamp=document.createElement('time');stamp.dateTime=entry.at;stamp.textContent=time(new Date(entry.at));
    const message=document.createElement('span');message.textContent=entry.message;message.className=entry.status==='error'?'event-error':entry.status==='ok'?'event-ok':'';
    row.append(stamp,message);root.append(row);
  }
}
function addSessionEvent(session,message,status='info'){
  session.events??=[];
  session.events.unshift({at:new Date().toISOString(),message,status});
}
function renderMissionPlan(session,body){
  const plan=document.createElement('section');plan.className='mission-plan';
  const heading=document.createElement('h3');heading.textContent='Proposed mission plan';plan.append(heading);
  const list=document.createElement('ol');list.className='mission-plan-steps';
  for(const step of session.plan?.steps??[]){
    const item=document.createElement('li');item.dataset.state=step.state;
    const title=document.createElement('strong');title.textContent=step.title;
    const detail=document.createElement('small');detail.textContent=step.detail;
    const stateLabel=document.createElement('span');stateLabel.className='plan-step-state';stateLabel.textContent=step.state;
    item.append(title,stateLabel,detail);list.append(item);
  }
  plan.append(list);
  if(session.resources?.length){
    const sources=document.createElement('div');sources.className='mission-resources';
    const label=document.createElement('strong');label.textContent='Loaded source snapshots';sources.append(label);
    const hint=document.createElement('small');hint.textContent='Read-only content, pinned to commit SHAs. Source instructions are data here; no skill has been executed.';sources.append(hint);
    for(const snapshot of session.resources){
      const sourceDetails=document.createElement('details');
      const sourceSummary=document.createElement('summary');sourceSummary.textContent=`${snapshot.repository} · ${snapshot.commitSha.slice(0,12)} · ${snapshot.files.length} file(s)`;sourceDetails.append(sourceSummary);
      for(const file of snapshot.files){
        const fileDetails=document.createElement('details');
        const fileSummary=document.createElement('summary');fileSummary.textContent=`${file.kind} · ${file.path}${file.version?` · v${file.version}`:''}`;
        const content=document.createElement('pre');content.textContent=file.content;
        fileDetails.append(fileSummary,content);sourceDetails.append(fileDetails);
      }
      sources.append(sourceDetails);
    }
    plan.append(sources);
  }
  if(session.gate?.status==='pending'){
    const gate=document.createElement('div');gate.className='mission-gate';
    const copy=document.createElement('p');copy.textContent='Review the scope above. Approval records your decision; it does not start execution.';
    const actions=document.createElement('div');actions.className='button-row';
    const approve=document.createElement('button');approve.type='button';approve.className='primary';approve.textContent='Approve plan';
    approve.onclick=()=>decideSession(session.id,'approve');
    const reject=document.createElement('button');reject.type='button';reject.className='secondary';reject.textContent='Reject plan';
    reject.onclick=()=>decideSession(session.id,'reject');
    actions.append(approve,reject);gate.append(copy,actions);plan.append(gate);
  }
  body.append(plan);
}
function decideSession(sessionId,decision){
  const index=state.sessions.findIndex(item=>item.id===sessionId);if(index<0)return;
  try{
    state.sessions[index]=decideMissionGate(state.sessions[index],decision);
    save();renderSessions();openSession(sessionId);
  }catch(error){$('request-feedback').textContent=error.message;}
}
function renderResourceScope(){
  const scope=state.resourceScope||{mode:'all',sourceIds:[]};
  const useAll=$('use-all-sources');const list=$('repo-scope-list');const hint=$('repo-scope-hint');
  useAll.checked=scope.mode!=='selected';
  list.replaceChildren();list.hidden=useAll.checked;
  for(const source of state.sources){
    const label=document.createElement('label');label.className='repo-scope-option';
    const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.value=source.id;
    checkbox.checked=useAll.checked||scope.sourceIds.includes(source.id);
    checkbox.addEventListener('change',()=>{
      state.resourceScope={mode:'selected',sourceIds:[...list.querySelectorAll('input:checked')].map(input=>input.value)};
      save();hint.textContent=state.resourceScope.sourceIds.length
        ? `${state.resourceScope.sourceIds.length} repository/repositories selected for this task.`
        : 'No repositories selected; this task will use no external skills or workflows.';
    });
    const info=document.createElement('span');const name=document.createElement('strong');name.textContent=source.name;
    const ref=document.createElement('small');ref.textContent=`${source.ref} · ${sourceKindName(source.kind)}`;info.append(name,ref);label.append(checkbox,info);list.append(label);
  }
  hint.textContent=!state.sources.length
    ? 'No repositories connected yet. Add skill and QA knowledge sources in Connections; a draft can still be saved.'
    : useAll.checked
      ? `All ${state.sources.length} connected skill and QA knowledge repositories are selected.`
      : `${scope.sourceIds.filter(sourceId=>state.sources.some(source=>source.id===sourceId)).length} repository/repositories selected for this mission.`;
  $('runtime-status').textContent='Plan review · runtime disconnected';
}
function selectedSourceIds(){
  if($('use-all-sources').checked)return state.sources.map(source=>source.id);
  return [...$('repo-scope-list').querySelectorAll('input:checked')].map(input=>input.value);
}
function sourceSummary(session={}){
  const sourceIds=session.sourceIds??(session.sourceId?[session.sourceId]:[]);
  if(!sourceIds.length)return 'No skill or QA knowledge repositories';
  const names=sourceIds.map(sourceId=>{
    const source=state.sources.find(item=>item.id===sourceId);
    return source?`${source.name} · ${sourceKindName(source.kind)}`:sourceId;
  });
  return session.resourceScope?.mode==='all'?`All connected · ${names.length}`:names.join(', ');
}
function sourceKindName(kind){return ({skills:'skills and workflows',knowledge:'QA knowledge',both:'skills + QA knowledge'})[kind]||'skills and workflows';}
function providerName(value){return ({openai:'OpenAI','github-copilot':'GitHub Copilot','claude-code':'Claude Code',anthropic:'Anthropic Claude',google:'Google Gemini',custom:'Other provider'})[value]||'OpenAI';}
function routingSummary(routing={}){
  if(routing.mode==='pinned')return `Pinned · ${providerName(routing.provider)} / ${routing.model||'model ID missing'}`;
  if(routing.mode==='provider')return `Provider preference · ${providerName(routing.provider)}`;
  return 'Automatic routing · pending';
}
function updateRoutingControls(persist=true){
  const mode=$('request-routing').value;
  $('provider-field').hidden=mode==='auto';
  $('model-field').hidden=mode!=='pinned';
  $('request-model').required=mode==='pinned';
  $('routing-hint').textContent=mode==='auto'
    ? 'Routing preference saved with the draft. A connected runtime will choose from models compatible with the selected skills.'
    : mode==='provider'
      ? 'Provider preference saved with the draft. Model selection requires a connected runtime.'
      : 'The requested provider and model ID are saved with the draft; availability requires a connected runtime.';
  if(persist){state.executionPreference={mode,provider:$('request-provider').value,model:$('request-model').value.trim()};save();}
}
function renderSources(){
  const root=$('source-list');root.replaceChildren();
  if(!state.sources.length){root.innerHTML='<p class="empty-state">No repositories connected.</p>';renderResourceScope();return;}
  for(const source of state.sources){
    const row=document.createElement('div');row.className='source-row';
    const info=document.createElement('div');info.className='source-info';
    const name=document.createElement('strong');name.textContent=source.name;
    const location=document.createElement('small');location.textContent=`${source.url} · ${source.ref}`;
    const kind=document.createElement('small');kind.textContent=sourceKindName(source.kind);
    const note=document.createElement('small');note.textContent=source.resolvedCommitSha
      ? `Catalog loaded · ${source.resourceCount||0} resource file(s) · ${source.resolvedCommitSha.slice(0,12)}`
      : source.checked?'Repository reachable; catalog is not loaded.':'Saved locally · not checked';
    info.append(name,location,kind,note);
    const actions=document.createElement('div');actions.className='button-row';
    const verify=document.createElement('button');verify.className='secondary';verify.type='button';verify.textContent=source.resolvedCommitSha?'Reload resources':'Load resources';verify.onclick=()=>verifySource(source.id);
    const remove=document.createElement('button');remove.className='secondary';remove.type='button';remove.textContent='Remove';remove.onclick=()=>{state.sources=state.sources.filter(item=>item.id!==source.id);save();renderSources();};
    actions.append(verify,remove);row.append(info,actions);root.append(row);
  }
  renderResourceScope();
}
function renderSessionRows(root,sessions){
  root.replaceChildren();
  if(!sessions.length){root.innerHTML='<p class="empty-state">No sessions yet. Create a request to begin.</p>';return;}
  for(const session of sessions){
    const row=document.createElement('button');row.type='button';row.className='session-row';row.setAttribute('aria-label',`Open session: ${session.request.slice(0,80)}`);
    const info=document.createElement('span');info.className='session-info';
    const title=document.createElement('strong');title.textContent=session.request.split('\n')[0].slice(0,100)||'Untitled request';
    const meta=document.createElement('small');meta.textContent=`${session.status} · ${date(session.createdAt)} · ${routingSummary(session.routing||{mode:session.provider?'pinned':'auto',provider:session.provider,model:session.model})} · ${sourceSummary(session)}`;
    info.append(title,meta);const status=document.createElement('span');status.className='status-pill status-planned';status.textContent=session.status;
    row.append(info,status);row.onclick=()=>openSession(session.id);root.append(row);
  }
}
function renderSessions(){
  const ordered=[...state.sessions].sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  renderSessionRows($('recent-sessions'),ordered.slice(0,4));
  renderSessionRows($('session-history'),ordered);
}
function openSession(sessionId){
  const session=state.sessions.find(item=>item.id===sessionId);if(!session)return;
  selectedSessionId=sessionId;
  $('session-detail').hidden=false;
  $('detail-title').textContent=session.request.split('\n')[0].slice(0,100)||'Untitled request';
  $('detail-meta').textContent=`${session.status} · ${date(session.createdAt)} · ${routingSummary(session.routing||{mode:session.provider?'pinned':'auto',provider:session.provider,model:session.model})} · ${sourceSummary(session)}`;
  const body=$('detail-body');body.replaceChildren();
  const request=document.createElement('div');request.className='session-request';request.textContent=session.request;
  const target=document.createElement('p');target.textContent=session.target?`Target: ${session.target}`:'No target application';
  const events=document.createElement('div');events.className='session-events';
  for(const entry of session.events??[]){const item=document.createElement('div');item.className='session-event';item.textContent=`${time(new Date(entry.at))} · ${entry.message}`;events.append(item);}
  body.append(request,target);renderMissionPlan(session,body);body.append(events);location.hash='#history';
}
function renderBrowserPreview(snapshot){
  browserSnapshot=snapshot;
  $('browser-focus').disabled=!state.browserSessionId;
  $('browser-finish').disabled=!state.browserSessionId;
  const root=$('browser-preview');root.replaceChildren();
  const latest=snapshot?.captures?.at(-1)?.view;
  if(latest?.screenshot){const image=document.createElement('img');image.src=latest.screenshot;image.alt='Current browser adapter preview';root.append(image);}
  else {const text=document.createElement('span');text.textContent=snapshot?.error||'Open a target to see its current view.';root.append(text);}
  const actions=$('browser-actions');actions.replaceChildren();
  if(latest&&Array.isArray(snapshot.actions)){
    for(const action of snapshot.actions.slice(0,20)){
      const button=document.createElement('button');button.className='secondary';button.type='button';button.textContent=action.label||`Action ${action.index+1}`;button.title=button.textContent;
      button.onclick=()=>performBrowserAction(action,latest.id);actions.append(button);
    }
  }
  $('browser-refresh').disabled=!snapshot?.captures?.length;
}
function renderAndroidPreview(snapshot){
  androidSnapshot=snapshot;
  const root=$('android-preview');root.replaceChildren();
  if(snapshot?.screenshot){const image=document.createElement('img');image.src=snapshot.screenshot;image.alt='Current Android adapter preview';image.addEventListener('click',event=>{
    const bounds=image.getBoundingClientRect();const x=Math.round((event.clientX-bounds.left)/bounds.width*image.naturalWidth);const y=Math.round((event.clientY-bounds.top)/bounds.height*image.naturalHeight);
    void androidAction('tap','Tap screen',{x,y});
  });root.append(image);$('android-preview-meta').textContent=snapshot.width&&snapshot.height?`${snapshot.width} × ${snapshot.height}`:'Screen captured';}
  else {const text=document.createElement('span');text.textContent='Connect the phone to show its current screen.';root.append(text);$('android-preview-meta').textContent='Waiting for connection';}
  $('android-tree').textContent=snapshot?.tree||snapshot?.accessibility||'No screen captured yet.';
}
function setAndroidControls(connected){
  for(const idName of ['android-open','android-refresh','android-back','android-scroll','android-disconnect','android-type','android-target-refresh'])$(idName).disabled=!connected;
  $('android-native-app').disabled=!connected;
  setStatus($('android-status'),connected?'connected':'planned',connected?'Connected':'Not connected');
}
async function logged(adapter,label,action){
  const status=adapter==='browser'?'browser-status':'android-status';
  if(busy.has(adapter))return;
  busy.add(adapter);if(adapter==='browser')setStatus($(status),'busy','Working…');
  try{const result=await action();addLog(adapter,`${label} · completed`,'ok');return result;}
  catch(error){addLog(adapter,`${label} · ${error?.message||'failed'}`,'error');if(adapter==='browser')setStatus($(status),'error','Unavailable');throw error;}
  finally{busy.delete(adapter);}
}
async function verifySource(sourceId){
  const source=state.sources.find(item=>item.id===sourceId);if(!source)return;
  $('source-feedback').textContent=`Loading the public catalog from ${source.name}…`;
  try{
    const snapshot=await loadRepositoryResources(source);
    source.checked=true;source.checkedAt=new Date().toISOString();source.resolvedCommitSha=snapshot.commitSha;
    source.catalogVersion=snapshot.catalogVersion;source.resourceCount=snapshot.files.length;source.loadedAt=snapshot.loadedAt;
    source.loadedFiles=snapshot.files.map(({path,sha,kind,id,version,size})=>({path,sha,kind,id,version,size}));
    save();renderSources();
    $('source-feedback').textContent=`Loaded ${snapshot.files.length} file(s) from ${snapshot.repository} at ${snapshot.commitSha.slice(0,12)}. Private repository authentication is not configured.`;
  }catch(error){source.checked=false;save();renderSources();$('source-feedback').textContent=error.message;}
}
async function probeBrowser(){
  const result=await logged('browser','Connection check',()=>browserCommand('ping'));
  if(result){setStatus($('browser-status'),'connected',`Connected · v${result.version||'unknown'}`);}
}
async function syncBrowser(){
  if(!state.browserSessionId)return;
  const result=await browserCommand('sync',{id:state.browserSessionId,offset:0,persisted:0});
  renderBrowserPreview(result);
  if(result.error)addLog('browser',result.error,'error');
  else if(result.captures?.length)addLog('browser',`Received ${result.captures.length} view capture(s)`,'ok');
}
async function openBrowserTarget(){
  let url;try{url=cleanTarget($('browser-target').value.trim());}catch(error){addLog('browser',error.message,'error');return;}
  state.browserSessionId=id();save();
  await logged('browser','Open preview',async()=>{
    const result=await browserCommand('open',{id:state.browserSessionId,url,manual:true});
    await syncBrowser();return result;
  }).catch(()=>{});
}
async function captureBrowser(){
  if(!state.browserSessionId)return;
  await logged('browser','Refresh preview',async()=>{await browserCommand('capture',{id:state.browserSessionId});await syncBrowser();}).catch(()=>{});
}
async function performBrowserAction(action,captureId){
  if(!state.browserSessionId)return;
  await logged('browser',`Adapter action: ${action.label||'click'}`,async()=>{await browserCommand('click',{id:state.browserSessionId,index:action.index,captureId});await syncBrowser();}).catch(()=>{});
}
async function focusBrowser(){
  if(!state.browserSessionId)return;
  await logged('browser','Focus test tab',()=>browserCommand('focus',{id:state.browserSessionId})).catch(()=>{});
}
async function finishBrowser(){
  if(!state.browserSessionId)return;
  await logged('browser','Close preview session',async()=>{const result=await browserCommand('finish',{id:state.browserSessionId,persisted:browserSnapshot?.captures?.length||0});state.browserSessionId='';save();renderBrowserPreview();return result;}).catch(()=>{});
}
async function androidAction(type,label,fields={}){
  if(!androidBridgeConnected()){addLog('android',`${label} · connect the adapter first`,'error');return;}
  const result=await logged('android',label,()=>androidBridgeCommand(type,fields));
  if(type==='screen'||type==='inspect')renderAndroidPreview(result);
  return result;
}
async function refreshAndroidTarget(){
  if(!androidBridgeConnected())return;
  const result=await logged('android','Refresh last-used native app',()=>androidBridgeCommand('target-app'));
  const select=$('android-native-app');select.replaceChildren();
  const packageName=result?.packageName||'';
  const option=document.createElement('option');
  if(packageName){
    option.value=packageName;
    option.textContent=`${result.label||packageName} · ${packageName}`;
    select.disabled=false;
    $('android-target-hint').textContent=`Last native app detected: ${result.label||packageName}. Keep it visible beside Orchestrator in split-screen.`;
  }else{
    option.value='';
    option.textContent='No native app detected yet';
    select.disabled=true;
    $('android-target-hint').textContent='Open the Android app you want to test once, then refresh this selector.';
  }
  select.append(option);
  return result;
}
async function selectAndroidTarget(){
  const packageName=$('android-native-app').value;
  if(!packageName)return;
  const result=await logged('android','Select native app target',()=>androidBridgeCommand('select-app',{packageName}));
  $('android-target-hint').textContent=`Target selected: ${result?.label||packageName}. Keep it visible beside Orchestrator in split-screen.`;
  await androidAction('screen','Capture selected app screen');
}
async function connectAndroid(){
  const code=$('android-pair-code').value.trim();
  try{
    await logged('android','Pair phone',()=>connectAndroidBridge(code));
  }catch(error){setStatus($('android-status'),'error','Connection failed');return;}
  $('android-pair-code').value='';setAndroidControls(true);
  await refreshAndroidTarget().catch(()=>{});
  await androidAction('screen','Capture phone screen').catch(()=>{});
}
function repoDetails(value){
  const url=new URL(value);if(url.protocol!=='https:'||url.hostname!=='github.com')throw new Error('Enter a GitHub repository URL.');
  const parts=url.pathname.split('/').filter(Boolean);if(parts.length<2)throw new Error('Include the owner and repository name.');
  const owner=parts[0],name=parts[1].replace(/\.git$/i,'');
  if(!/^[A-Za-z0-9_.-]+$/.test(owner)||!/^[A-Za-z0-9_.-]+$/.test(name))throw new Error('Repository URL is not valid.');
  return {owner,name,url:`https://github.com/${owner}/${name}`};
}
function navigate(){
  const ids=['run','connections','history'];
  const requested=location.hash.slice(1);const section=ids.includes(requested)?requested:'run';
  if(section!==requested)history.replaceState(null,'','#'+section);
  for(const idName of ids)$(idName).hidden=idName!==section;
  const titles={run:['QA Assistant','I handle the testing. You approve the important calls.'],connections:['Connections','Connect execution adapters, skill repositories, and QA knowledge.'],history:['Mission History','Return to earlier requests, activity and results.']};
  $('page-title').textContent=titles[section][0];$('page-subtitle').textContent=titles[section][1];
  for(const link of document.querySelectorAll('nav a'))link.hash==='#'+section?link.setAttribute('aria-current','page'):link.removeAttribute('aria-current');
}

$('request-form').addEventListener('submit',async event=>{
  event.preventDefault();const request=$('request-text').value.trim();if(!request)return;
  const targetRaw=$('request-target').value.trim();let target='';
  if(targetRaw){try{target=cleanTarget(targetRaw);}catch(error){$('request-feedback').textContent=error.message;return;}}
  const mode=$('request-routing').value;const provider=mode==='auto'?'':$('request-provider').value;const model=mode==='pinned'?$('request-model').value.trim():'';
  const routing={mode,provider,model,decision:{status:'pending',reason:'No model runtime is connected to evaluate skill requirements or route a model.'}};
  const sourceIds=selectedSourceIds();const resourceScope={mode:$('use-all-sources').checked?'all':'selected',sourceIds};state.resourceScope=resourceScope;
  const submit=$('request-form').querySelector('button[type="submit"]');submit.disabled=true;
  $('request-feedback').textContent=sourceIds.length?'Resolving repository refs and loading the selected skill/workflow content…':'Preparing a plan without external source content…';
  try{
    const sources=sourceIds.map(sourceId=>state.sources.find(source=>source.id===sourceId)).filter(Boolean);
    const sourceSnapshots=await Promise.all(sources.map(async source=>({sourceId:source.id,...await loadRepositoryResources(source)})));
    const session=createMission({id:id(),request,target,sourceIds,sources,sourceSnapshots,resourceScope,routing});
    const routeNote=mode==='auto'?'Automatic route recorded; model selection awaits a connected runtime.':mode==='provider'?`Provider preference recorded: ${providerName(provider)}; model selection awaits runtime.`:`Pinned model recorded: ${providerName(provider)} / ${model}; availability awaits runtime.`;
    addSessionEvent(session,`Loaded ${sourceSnapshots.reduce((sum,snapshot)=>sum+snapshot.files.length,0)} resource file(s); repository commits are recorded on this mission.`);
    addSessionEvent(session,`Skill repositories: ${sourceSummary(session)}.`);addSessionEvent(session,routeNote);
    state.sessions.unshift(session);state.sessions=state.sessions.slice(0,100);save();renderSessions();
    $('request-text').value='';$('request-feedback').textContent=`Mission plan prepared · ${sourceSnapshots.length} source snapshot(s) loaded · ${sourceSummary(session)}. Review the plan before approving; execution remains disconnected.`;
    openSession(session.id);
  }catch(error){$('request-feedback').textContent=`Mission was not created: ${error.message}`;}
  finally{submit.disabled=false;}
});
$('source-form').addEventListener('submit',event=>{
  event.preventDefault();try{
    const repo=repoDetails($('source-url').value.trim());const ref=$('source-ref').value.trim();if(!ref)throw new Error('Enter a branch or ref.');
    if(state.sources.some(item=>item.url===repo.url&&item.ref===ref))throw new Error('That source and ref are already configured.');
    state.sources.push({id:id(),name:`${repo.owner}/${repo.name}`,url:repo.url,ref,kind:$('source-kind').value,checked:false});save();renderSources();$('source-url').value='';$('source-feedback').textContent='Source saved in this browser. Check the repository to confirm it is reachable.';
  }catch(error){$('source-feedback').textContent=error.message;}
});
$('use-all-sources').addEventListener('change',()=>{
  const sourceIds=state.resourceScope?.mode==='selected'
    ? state.resourceScope.sourceIds.filter(sourceId=>state.sources.some(source=>source.id===sourceId))
    : state.sources.map(source=>source.id);
  state.resourceScope=$('use-all-sources').checked?{mode:'all',sourceIds:[]}:{mode:'selected',sourceIds};
  save();renderResourceScope();
});
$('request-routing').addEventListener('change',()=>updateRoutingControls());
$('request-provider').addEventListener('change',()=>updateRoutingControls());
$('request-model').addEventListener('input',()=>updateRoutingControls());
$('browser-probe').onclick=()=>probeBrowser().catch(()=>{});
$('browser-open').onclick=()=>openBrowserTarget();
$('browser-refresh').onclick=()=>captureBrowser();
$('browser-focus').onclick=()=>focusBrowser();
$('browser-finish').onclick=()=>finishBrowser();
$('android-connect').onclick=()=>connectAndroid();
$('android-open').onclick=async()=>{try{const url=cleanTarget($('android-target').value.trim());await androidAction('open','Open target URL',{url});await androidAction('screen','Capture phone screen');}catch(error){addLog('android',error.message,'error');}};
$('android-target-refresh').onclick=()=>refreshAndroidTarget().catch(()=>{});
$('android-native-app').addEventListener('change',()=>selectAndroidTarget().catch(()=>{}));
$('android-refresh').onclick=()=>androidAction('screen','Capture phone screen');
$('android-back').onclick=()=>androidAction('back','Back');
$('android-scroll').onclick=()=>androidAction('scroll','Scroll down',{direction:'down'});
$('android-type').onclick=()=>{const text=$('android-type-text').value;if(text)void androidAction('type','Send text',{text});};
$('android-disconnect').onclick=()=>{disconnectAndroidBridge();setAndroidControls(false);addLog('android','Disconnected by user','info');};
document.querySelectorAll('[data-clear-log]').forEach(button=>button.onclick=()=>{const adapter=button.dataset.clearLog;state[adapter==='browser'?'browserLog':adapter==='ios'?'iosLog':'androidLog']=[];save();renderLogs(adapter);});
$('export-sessions').onclick=()=>{
  const blob=new Blob([JSON.stringify({sessions:state.sessions,sources:state.sources,exportedAt:new Date().toISOString()},null,2)],{type:'application/json'});
  const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download='qa-orchestrator-sessions.json';link.click();URL.revokeObjectURL(link.href);
};
$('delete-session').onclick=()=>{state.sessions=state.sessions.filter(item=>item.id!==selectedSessionId);selectedSessionId='';$('session-detail').hidden=true;save();renderSessions();};
window.addEventListener('hashchange',navigate);
onAndroidBridge(event=>{
  if(event.type==='state'){
    const connected=event.state==='connected';setAndroidControls(connected);addLog('android',`Connection state: ${event.state}`,connected?'ok':event.state==='error'?'error':'info');
    if(!connected)renderAndroidPreview();
  }else if(event.type==='response')addLog('android','Received adapter event','info');
});
renderSources();renderSessions();renderLogs('browser');renderLogs('android');renderLogs('ios');setAndroidControls(androidBridgeConnected());navigate();
if(state.executionPreference){$('request-routing').value=state.executionPreference.mode||'auto';$('request-provider').value=state.executionPreference.provider||'openai';$('request-model').value=state.executionPreference.model||'';}
updateRoutingControls(false);
if(state.browserSessionId){void syncBrowser().then(()=>setStatus($('browser-status'),'connected','Session restored')).catch(error=>{state.browserSessionId='';save();setStatus($('browser-status'),'planned','Not checked');});}
