import {installLessonReview} from './lesson-review.js';
import {installAudit} from './security-audit.js';
import {installStop,withPhone,stopped} from './safety-stop.js';
import {iconButton} from './ui-icons.js';
import {saveRun,renderRuns,confirmDeletion} from './run-history.js';
import {readConfig,saveConfig,validRepo,validRef,validPath,hasSources} from './source-config.js';
import {read} from './runtime.js';
import {browserCheck,suiteVerdict} from './mission-engine.js';
import {browserCommand} from './browser-runner.js';
import {androidBridgeCommand,androidBridgeConnected,connectAndroidBridge,disconnectAndroidBridge,onAndroidBridge} from './android-bridge-client.js';

const $=id=>document.getElementById(id);
const APP_BUILD=214;
if($('app-build'))$('app-build').textContent='Build '+APP_BUILD;
import {workflow} from './workflow.js';
renderRuns();
const memory = new Map();
const defaultState={sources:[],sessions:[],browserLog:[],androidLog:[],iosLog:[],androidExploration:null,browserSessionId:'',resourceScope:{mode:'all',sourceIds:[]},executionPreference:{mode:'auto',provider:'openai',model:''}};
let state=structuredClone(defaultState);
import {setup} from './offline.js';
setup();state.sources=readConfig();
let selectedSessionId='';
let browserSnapshot;
let busy=new Set();
let explorationPollTimer;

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
const sourceChecks=new Map();
function renderSources(){
  $('quick-sources').textContent=state.sources.length+' source'+(state.sources.length===1?'':'s');
  $('quick-sources').dataset.on=String(state.sources.length>0);
  $('sources-mission').hidden=!hasSources(state.sources);
  const root=$('source-list');root.replaceChildren();
  if(!state.sources.length){root.innerHTML='<p class="empty-state">No sources configured yet.</p>';return;}
  for(const source of state.sources){
    const row=document.createElement('div');row.className='history-entry repository-entry';row.setAttribute('role','listitem');
    const info=document.createElement('div');info.className='source-info';
    const name=document.createElement('strong');name.textContent=source.name;
    const kind=document.createElement('small');kind.textContent=[sourceKindName(source.kind),source.ref].filter(Boolean).join(" · ");
    const note=document.createElement('small');note.setAttribute('role','status');
    note.textContent=sourceChecks.get(source.id)?.message||(source.kind==='skills'?'':source.path);
    info.append(name,kind,note);
    const actions=document.createElement('div');actions.className='button-row';
    const verify=document.createElement('button');verify.className='secondary';verify.type='button';const check=sourceChecks.get(source.id);verify.disabled=!!check?.pending;
    iconButton(verify,'verify','Check repository · '+source.name);verify.classList.add('wf-icon');
    verify.onclick=()=>verifySource(source,verify,note);
    const remove=document.createElement('button');remove.className='secondary';remove.type='button';iconButton(remove,'trash','Remove '+source.name+' from Mission sources');remove.classList.add('wf-icon','remove-source');remove.onclick=()=>{setSources(state.sources.filter(item=>item.id!==source.id));};
    actions.append(verify,remove);row.append(info,actions);root.append(row);
  }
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
  body.append(request,target,events);location.hash='#history';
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
  $('smoke-run').disabled=!latest||snapshot.closed||!state.browserSessionId;
  $('browser-refresh').disabled=!snapshot?.captures?.length;
}
function renderAndroidExploration(report){
  const section=$('android-exploration-results');
  if(!report){section.hidden=true;return;}
  section.hidden=false;
  const screens=Array.isArray(report.screens)?report.screens:[];
  const steps=Array.isArray(report.steps)?report.steps:[];
  const status=report.status==='running'?'Running on phone':report.status==='failed'?'Stopped with an error':'Completed';
  const duration=report.summary?.durationMs?` · ${(report.summary.durationMs/1000).toFixed(1)} sec`:'';
  $('android-exploration-summary').textContent=`${status} · ${report.appLabel||report.packageName} · ${screens.length} screen(s) · ${report.summary?.interactionCount??steps.filter(item=>item.kind==='step'&&item.message?.startsWith('Tapped ')).length} tap(s)${duration}${report.error?' · '+report.error:''}`;
  const stepsRoot=$('android-exploration-steps');stepsRoot.replaceChildren();
  for(const entry of steps){
    const row=document.createElement('div');row.className='android-exploration-step';
    const stamp=entry.at?`${time(new Date(entry.at))} · `:'';
    row.textContent=stamp+(entry.message||entry.kind||'Bridge event');stepsRoot.append(row);
  }
  const screensRoot=$('android-exploration-screens');screensRoot.replaceChildren();
  for(const screen of screens){
    const card=document.createElement('article');card.className='android-screen-card';
    const title=document.createElement('h3');title.textContent=`Screen ${screen.screenNumber||screensRoot.children.length+1} · ${screen.window||'Android screen'}`;card.append(title);
    if(screen.screenshot){const image=document.createElement('img');image.src=screen.screenshot;image.alt=`Android exploration screen ${screen.screenNumber||''}`;card.append(image);
      const download=document.createElement('a');download.href=screen.screenshot;download.download=`android-screen-${String(screen.screenNumber||screensRoot.children.length+1).padStart(2,'0')}.jpg`;download.textContent='Download screenshot';card.append(download);}
    const details=document.createElement('details');details.className='tree-details';
    const summary=document.createElement('summary');summary.textContent=`Accessibility tree · ${screen.nodes?.length||0} nodes`;
    const pre=document.createElement('pre');pre.textContent=JSON.stringify(screen.nodes||[],null,2);details.append(summary,pre);card.append(details);screensRoot.append(card);
  }
  $('android-stop-exploration').disabled=report.status!=='running';
}
let manualLease;
function updateAndroidExploration(report){
  if(manualLease?.id===report.runId&&report.status!=='running'){manualLease.release();manualLease=null}
  if(report.runId && report.startedAt)saveRun('android-'+report.runId,'Exploration · '+(report.appLabel||report.packageName),report.startedAt,report.summary?.durationMs??(report.finishedAt?report.finishedAt-report.startedAt:null),report.status,[],{target:report.packageName,steps:report.steps,evidence:(report.screens||[]).map(s=>({runId:report.runId,screen:s.screenNumber,window:s.window}))});
  state.androidExploration=report;renderAndroidExploration(report);setAndroidControls(androidBridgeConnected());
  $('android-exploration-feedback').textContent=report.status==='running'
    ? (report.steps?.at(-1)?.message || 'Waiting for the selected app…')
    : report.status==='failed' ? (report.error||'Exploration stopped.')
      : 'Exploration report is ready. It includes screenshots and accessibility data for the screens visited.';
}
function setAndroidControls(connected){
  $('quick-android').textContent=connected?'Android connected':'Android offline';
  $('quick-android').dataset.on=String(connected);
  $('android-disconnect').disabled=!connected;
  $('android-target-refresh').disabled=!!appRefresh;
  $('android-native-app').disabled=!connected;
  $('android-run-exploration').disabled=!connected||!$('android-native-app').value||state.androidExploration?.status==='running';
  $('android-stop-exploration').disabled=!connected||state.androidExploration?.status!=='running';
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
function setSources(sources){
  saveConfig(sources);state.sources=sources;renderSources();
  window.dispatchEvent(new Event('mission-sources-changed'));
}
async function checkPublicSource(source){
  const sha=await read(source.name,source.ref);
  if(source.kind!=='skills'){
    const text=await read(source.name,sha,source.path);
    if(!text.trim()||text.length>262144)throw Error('Choose a nonempty knowledge document under 256 KB.');
  }
  return sha;
}
async function verifySource(source,button,note){
  if(sourceChecks.get(source.id)?.pending)return;
  sourceChecks.set(source.id,{pending:true,message:'Checking public access…'});
  note.textContent='Checking public access…';button.disabled=true;
  let message;
  try{
    const sha=await checkPublicSource(source);
    message='Verified · '+source.ref+' · '+sha.slice(0,8);
  }catch(error){message='Check failed · '+error.message}
  if(!state.sources.some(s=>s.id===source.id)){sourceChecks.delete(source.id);return}
  sourceChecks.set(source.id,{message});
  if(button.isConnected){note.textContent=message;button.disabled=false}
  else renderSources();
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
  state.browserSessionId=id();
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
  await logged('browser','Close preview session',async()=>{const result=await browserCommand('finish',{id:state.browserSessionId,persisted:browserSnapshot?.captures?.length||0});state.browserSessionId='';renderBrowserPreview();return result;}).catch(()=>{});
}

let appRefresh;
function refreshRecentAndroidApps(){
  if(appRefresh)return appRefresh;
  const button=$('android-target-refresh'),hint=$('android-target-hint'),select=$('android-native-app');
  button.disabled=true;button.textContent='Refreshing…';
  hint.textContent='Reading recent apps from Android Bridge…';
  appRefresh=Promise.resolve().then(async()=>{
    if(!androidBridgeConnected()){
      const token=localStorage.getItem(trustKey),code=memory.get('qa-android-pair-code');
      if(reconnectPaused||(!token&&!code))throw Error('Start Android Bridge, enter the pairing code and tap Connect.');
      hint.textContent='Reconnecting to Android Bridge…';
      await connectAndroidBridge(code||'',token?{token}:{});
    }
    // Read-only request has its own requestId. The shared action lock can skip it.
    const result=await androidBridgeCommand('recent-apps');
    if(!androidBridgeConnected())throw Error('Bridge disconnected. Tap Connect and retry.');
    if(!Array.isArray(result?.apps))throw Error('Invalid recent apps response. Reconnect Android Bridge.');
    const apps=result.apps.filter(app=>app?.packageName);
    const previous=select.value;
    const preferred=[result.selectedPackage,previous].find(pkg=>apps.some(app=>app.packageName===pkg))||'';
    const options=apps.map(app=>new Option((app.label||app.packageName)+' · '+app.packageName,app.packageName));
    if(!preferred)options.unshift(new Option(apps.length?'Choose a recent app':'No recent native apps detected',''));
    select.replaceChildren(...options);
    select.dataset.origin='Android Bridge';
    select.value=preferred;select.disabled=!apps.length;
    $('android-run-exploration').disabled=!preferred||state.androidExploration?.status==='running';
    const latest=apps[0];
    hint.textContent='Updated '+new Date().toLocaleTimeString()+' · '+(latest?
      apps.length+' apps · Most recent: '+(latest.label||latest.packageName)+'. '+(preferred?'Selected: '+preferred+'.':'Choose an app from the list.'):
      'No apps detected. Check Android Bridge Accessibility, open the test app, return here and tap Refresh apps.');
    addLog('android','Refresh apps · '+apps.length+' detected','ok');
    return result;
  }).catch(error=>{
    hint.textContent=error.message+' '+(androidBridgeConnected()?'If the Bridge is unresponsive, disconnect and reconnect.':'');
    addLog('android',hint.textContent,'error');
    throw error;
  }).finally(()=>{
    appRefresh=null;button.disabled=false;button.textContent='Refresh apps';
  });
  return appRefresh;
}
async function selectRecentAndroidApp(){
  const packageName=$('android-native-app').value;
  if(!packageName)return;
  const result=await androidBridgeCommand('select-app',{packageName});
  if($('android-native-app').value!==packageName)return;
  $('android-target-hint').textContent=`Bridge target: ${result?.label||packageName}. Tap Explore to open it full-screen and map its screens.`;
  $('android-run-exploration').disabled=false;
}
const trustKey='qa-android-browser-token';
let reconnectPaused=false, resuming=false;
function refreshTrust(){
  const saved=Boolean(localStorage.getItem(trustKey));
  $('forget-android').hidden=!saved;
  $('remember-android').checked=saved;
  $('android-pair-code').placeholder=saved?'Saved pairing':'6-digit code';
  $('android-connect').textContent=saved?'Reconnect':'Connect';
}
async function resumeAndroid(){
  const token=localStorage.getItem(trustKey);
  if(!token||reconnectPaused||document.hidden||resuming||busy.has('android')||androidBridgeConnected())return;
  resuming=true;
  try{
    await connectAndroidBridge('',{token});
    if(reconnectPaused)return;
    setAndroidControls(true);
    $('android-connection-feedback').textContent='Connected through saved pairing.';
    await refreshRecentAndroidApps();
  }catch(error){
    if(reconnectPaused)return;
    if(error.message.startsWith('Saved pairing expired')){
      localStorage.removeItem(trustKey);refreshTrust();
    }
    $('android-connection-feedback').textContent=error.retryable?'Start Android Bridge on this phone to reconnect.':error.message;
  }finally{resuming=false;}
}
refreshTrust();
window.setInterval(resumeAndroid,10000);
window.addEventListener('pageshow',()=>{refreshTrust();void resumeAndroid();});
$('forget-android').onclick=async()=>{
  reconnectPaused=true;
  try{
    const token=localStorage.getItem(trustKey);
    if(!androidBridgeConnected())await connectAndroidBridge('',{token});
    await androidBridgeCommand('forget-browser',{token});
    localStorage.removeItem(trustKey);refreshTrust();
    $('android-disconnect').click();
    $('android-connection-feedback').textContent='Browser forgotten. Pair again with the six-digit code.';
  }catch(error){$('android-connection-feedback').textContent='Start the Bridge and retry forgetting this browser. '+error.message;}
};
async function connectAndroid(){
  const code=$('android-pair-code').value.trim();
  const feedback=$('android-connection-feedback');
  if(busy.has('android'))return;
  if(!code&&localStorage.getItem(trustKey)){reconnectPaused=false;await resumeAndroid();return;}
  if(resuming)return;
  reconnectPaused=false;
  $('android-connect').disabled=true;
  feedback.textContent='Connecting to Android Bridge…';
  try{
    const remember=$('remember-android').checked;
    const result=await logged('android','Pair phone',()=>connectAndroidBridge(code,{remember}));
    if(result?.token){
      localStorage.setItem(trustKey,result.token);
      refreshTrust();
    }else if(remember){
      feedback.textContent='Connected for this session only. The Android Bridge did not issue a pairing token. Update the Bridge on this phone, then pair once from this installed app.';
      $('remember-android').checked=false;
    }
  }catch(error){
    setStatus($('android-status'),'error','Connection failed');
    feedback.textContent=error?.message||'Connection failed for an unknown reason. Check the Android adapter log for details.';
    return;
  }finally{$('android-connect').disabled=false;}
  $('android-pair-code').value='';
  memory.set('qa-android-pair-code',code);
  setAndroidControls(true);
  if(!feedback.textContent.startsWith('Connected for this session only.'))feedback.textContent=localStorage.getItem(trustKey)?'Connected. Pairing saved in this app.':'Connected for this session.';
  await refreshRecentAndroidApps().catch(error=>addLog('android','Could not load recent apps: '+(error?.message||'unknown error'),'error'));
  setAndroidControls(true);
}
async function runAndroidExploration(){
  const packageName=$('android-native-app').value;
  if(!packageName){$('android-exploration-feedback').textContent='Choose a recently used native app first.';return;}
  $('android-run-exploration').disabled=true;
  $('android-exploration-feedback').textContent='Starting Android exploration…';
  try{
    const result=await new Promise((resolve,reject)=>{
      withPhone(async()=>{
        const result=await logged('android','Start app exploration',()=>androidBridgeCommand('run-exploration',{packageName,maxScreens:6,maxInteractions:8}));
        if(!result?.runId)throw Error('Android did not confirm the run.');
        if(stopped()){
          await androidBridgeCommand('stop-exploration');
          throw Error('Emergency stop active.');
        }
        await new Promise(release=>{manualLease={id:result.runId,release};resolve(result)});
      }).catch(reject);
    });
    const report={runId:result.runId,packageName,appLabel:result.appLabel,status:'running',startedAt:Date.now(),revision:0,screens:[],steps:[{kind:'status',message:'Opening the selected app on the phone…'}]};
    memory.set('qa-android-active-run',result.runId);
    updateAndroidExploration(report);
    $('android-exploration-feedback').textContent='If the app does not open, tap its icon within 30 seconds. Exploration will start automatically.';
    setAndroidControls(true);
    clearTimeout(explorationPollTimer);
    explorationPollTimer=setTimeout(()=>{if(!document.hidden)void refreshAndroidExploration();},2500);
  }catch(error){
    $('android-exploration-feedback').textContent=error?.message||'Could not start Android exploration.';
    $('android-run-exploration').disabled=false;
  }
}
async function stopAndroidExploration(){
  if(!androidBridgeConnected())return;
  try{
    await logged('android','Stop app exploration',()=>androidBridgeCommand('stop-exploration'));
    await refreshAndroidExploration();
  }catch(error){$('android-exploration-feedback').textContent=error?.message||'Could not stop the exploration.';}
}
async function refreshAndroidExploration(){
  const runId=state.androidExploration?.runId||memory.get('qa-android-active-run');
  if(!runId)return;
  const pairCode=memory.get('qa-android-pair-code');
  if(!androidBridgeConnected()&&!reconnectPaused&&localStorage.getItem(trustKey))await resumeAndroid();
  else if(!androidBridgeConnected()&&!reconnectPaused&&pairCode){
    try{await connectAndroidBridge(pairCode);setAndroidControls(true);}
    catch(error){$('android-exploration-feedback').textContent=error?.message||'Bridge reconnection failed.';return;}
  }
  if(!androidBridgeConnected())return;
  try{
    const result=await androidBridgeCommand('exploration-result',{runId});
    if(result?.report){updateAndroidExploration(result.report);if(result.report.status!=='running')memory.delete('qa-android-active-run');}
  }catch(error){
    if(!String(error?.message||'').includes('No saved exploration report'))addLog('android','Could not refresh exploration report: '+(error?.message||'unknown error'),'error');
  }
  if(state.androidExploration?.status==='running'&&document.visibilityState==='visible'){
    clearTimeout(explorationPollTimer);explorationPollTimer=setTimeout(()=>void refreshAndroidExploration(),2200);
  }
}
function exportAndroidExploration(){
  if(!state.androidExploration)return;
  const blob=new Blob([JSON.stringify(state.androidExploration,null,2)],{type:'application/json'});
  const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=`android-exploration-${state.androidExploration.runId}.json`;link.click();URL.revokeObjectURL(link.href);
}
function repoDetails(value){
  const url=new URL(value);if(url.protocol!=='https:'||url.hostname!=='github.com')throw new Error('Enter a GitHub repository URL.');
  const parts=url.pathname.split('/').filter(Boolean);if(parts.length<2)throw new Error('Include the owner and repository name.');
  const owner=parts[0],name=parts[1].replace(/\.git$/i,'');
  if(!/^[A-Za-z0-9_.-]+$/.test(owner)||!/^[A-Za-z0-9_.-]+$/.test(name))throw new Error('Repository URL is not valid.');
  return {owner,name,url:`https://github.com/${owner}/${name}`};
}
function navigate(){
  const ids=['run','connections','history','maintenance'];
  const requested=location.hash.slice(1);const section=ids.includes(requested)?requested:'run';
  if(section!==requested)history.replaceState(null,'','#'+section);
  for(const idName of ids)$(idName).hidden=idName!==section;
  const titles={maintenance:['Maintenance','Review skill quality and compare regressions.'],run:['QA Assistant','Check inputs, approve scenarios and inspect each result.'],connections:['Connections','Connect execution adapters, skill repositories, and QA knowledge.'],history:['Mission History','Run statistics saved on this device.']};
  $('page-title').textContent=titles[section][0];$('page-subtitle').textContent=titles[section][1];
  for(const link of document.querySelectorAll('nav a'))link.hash==='#'+section?link.setAttribute('aria-current','page'):link.removeAttribute('aria-current');
}

$('source-kind').onchange=()=>{$('knowledge-field').hidden=$('source-kind').value==='skills'};
$('source-form').addEventListener('submit',async event=>{
  event.preventDefault();
  const button=event.currentTarget.querySelector('button');if(button.disabled)return;button.disabled=true;
  try{
    const repo=repoDetails($('source-url').value.trim());
    const source={id:id(),name:repo.owner+'/'+repo.name,url:repo.url,ref:$('source-ref').value.trim()||'HEAD',kind:$('source-kind').value,path:$('knowledge-path').value.trim()};
    if(!validRepo(source.name)||!validRef(source.ref))throw Error('Enter a valid GitHub repository and branch or ref.');
    if(source.kind!=='skills'&&(!validPath(source.path)||!/[.](md|txt)$/i.test(source.path)))throw Error('Enter the path to a Markdown or text file.');
    if(state.sources.some(s=>s.name===source.name&&s.ref===source.ref&&s.kind===source.kind&&(s.kind==='skills'||s.path===source.path)))throw Error('This source is already configured.');
    $('source-feedback').textContent='Checking public access…';
    const sha=await checkPublicSource(source);
    sourceChecks.set(source.id,{message:'Verified · '+source.ref+' · '+sha.slice(0,8)});
    setSources([...state.sources,source]);$('source-url').value='';
    $('source-feedback').textContent=hasSources(state.sources)?'Configuration saved. Open Mission to use these sources.':'Knowledge saved. Add a skills and workflows repository to open Mission.';
  }catch(error){$('source-feedback').textContent=error.message}finally{button.disabled=false}
});
$('browser-probe').onclick=()=>probeBrowser().catch(()=>{});
$('browser-open').onclick=()=>openBrowserTarget();
$('smoke-run').onclick=async()=>{
 const session=state.browserSessionId,heading=$('smoke-heading').value.trim(),notice=$('smoke-result');
 if(!heading||!session){notice.textContent='Open a preview and enter an expected heading.';return}
 if(busy.has('browser'))return;
 const previous=browserSnapshot?.captures?.at(-1)?.view?.id,start=Date.now();
 notice.textContent='Checking…';
 await logged('browser','Heading check',async()=>{
  let row=browserCheck(null,heading,previous);
  try{
   await browserCommand('capture',{id:session});
   const result=await browserCommand('sync',{id:session,offset:0,persisted:0});
   if(state.browserSessionId!==session||result.closed||result.error)throw Error('Preview changed or unavailable.');
   renderBrowserPreview(result);
   row=browserCheck(result.captures?.at(-1)?.view,heading,previous);
   setStatus($('browser-status'),'ok','Connected');
  }finally{
   notice.textContent=row.result+' · '+row.note;
   saveRun(id(),'Browser smoke',start,Date.now()-start,suiteVerdict([row]),[],{target:'Browser',project:null,evidence:[row]});
  }
 }).catch(()=>{});
};
$('browser-refresh').onclick=()=>captureBrowser();
$('browser-focus').onclick=()=>focusBrowser();
$('browser-finish').onclick=()=>finishBrowser();
$('android-connect').onclick=()=>connectAndroid();
$('android-run-exploration').onclick=()=>runAndroidExploration();
$('android-stop-exploration').onclick=()=>stopAndroidExploration();
$('android-export-exploration').onclick=()=>exportAndroidExploration();
$('android-target-refresh').onclick=()=>refreshRecentAndroidApps().catch(()=>{});
$('android-native-app').addEventListener('change',()=>{ $('android-native-app').dataset.origin='Your selection';selectRecentAndroidApp().catch(e=>{ $('android-target-hint').textContent=e.message+' Open the app and refresh the list.'; $('android-run-exploration').disabled=true }) });
$('android-disconnect').onclick=async()=>{
  reconnectPaused=true;
  if(state.androidExploration?.status==='running')await stopAndroidExploration().catch(()=>{});
  memory.delete('qa-android-pair-code');memory.delete('qa-android-active-run');
  disconnectAndroidBridge();setAndroidControls(false);addLog('android','Disconnected by user','info');
};
document.querySelectorAll('[data-clear-log]').forEach(button=>button.onclick=()=>{const adapter=button.dataset.clearLog;state[adapter==='browser'?'browserLog':adapter==='ios'?'iosLog':'androidLog']=[];renderLogs(adapter);});
$('delete-session').onclick=()=>{state.sessions=state.sessions.filter(item=>item.id!==selectedSessionId);selectedSessionId='';$('session-detail').hidden=true;};
history.scrollRestoration='manual';
window.addEventListener('pageshow',()=>requestAnimationFrame(()=>window.scrollTo({top:0,behavior:'instant'})));
window.addEventListener('hashchange',navigate);
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible'){
    if(state.androidExploration?.status==='running')void refreshAndroidExploration();
    else if(localStorage.getItem(trustKey))void resumeAndroid();
    else if(!reconnectPaused&&!androidBridgeConnected()&&!busy.has('android')){
      const code=memory.get('qa-android-pair-code');
      if(code)connectAndroidBridge(code).then(refreshRecentAndroidApps).catch(error=>{
        $('android-connection-feedback').textContent=error.message;
      });
    }
  }
  else clearTimeout(explorationPollTimer);
});
onAndroidBridge(event=>{
  if(event.type==='state'){
    const connected=event.state==='connected';setAndroidControls(connected);addLog('android',`Connection state: ${event.state}`,connected?'ok':event.state==='error'?'error':'info');
    if(connected) $('android-connection-feedback').textContent='Connected to Android Bridge.';
  }else if(event.type==='exploration-progress'){
    if(event.runId===state.androidExploration?.runId){
      const progress=event.event?.message||'Android exploration is running.';
      $('android-exploration-feedback').textContent=progress;
      if(event.event?.kind==='complete'||event.event?.kind==='error')void refreshAndroidExploration();
    }
  }else if(event.type==='response')addLog('android','Received adapter event','info');
});
renderSources();renderLogs('browser');renderLogs('android');renderLogs('ios');renderAndroidExploration(state.androidExploration);setAndroidControls(androidBridgeConnected());navigate();
if(state.browserSessionId){void syncBrowser().then(()=>setStatus($('browser-status'),'connected','Session restored')).catch(error=>{state.browserSessionId='';setStatus($('browser-status'),'planned','Not checked');});}
if(state.androidExploration?.status==='running')void refreshAndroidExploration();

installAudit(confirmDeletion);
installLessonReview();
installStop(async()=>{
  if(state.browserSessionId){const id=state.browserSessionId;state.browserSessionId='';renderBrowserPreview();void browserCommand('finish',{id,persisted:0}).catch(()=>{})}
  if(androidBridgeConnected()&&(manualLease||state.androidExploration?.status==='running'))await stopAndroidExploration();
});
workflow({
 sources:()=>state.sources,
 command: androidBridgeCommand, connected: androidBridgeConnected,
 target: $('android-native-app'),
 onTargetRestored(app){
  $('android-target-hint').textContent='Bridge target: '+app.packageName;
  setAndroidControls(androidBridgeConnected());
 },
 report: ()=>state.androidExploration,
 feedback: $('android-exploration-feedback'),
 start: runAndroidExploration, stop:stopAndroidExploration, download:exportAndroidExploration
});
