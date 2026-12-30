import {installLessonReview} from './lesson-review.js';
import {installAudit} from './security-audit.js';
import {installStop} from './safety-stop.js';
import {iconButton} from './ui-icons.js';
import {renderRuns,confirmDeletion} from './run-history.js';
import {projectRepository,readConfig,saveConfig,validRepo,validRef,validPath,hasSources} from './source-config.js';
import {resolveSource,replaceSource} from './source-update.js';
import {sourceSelection} from './source-gate.js';
const $=id=>document.getElementById(id);
import {installManager} from './assistants.js';
import {installModels} from './models.js'
const APP_BUILD=220;
if($('app-build'))$('app-build').textContent='Build '+APP_BUILD;
import {workflow} from './workflow.js';
renderRuns();
const state={sources:[]};
import {setup} from './offline.js';
setup();state.sources=readConfig();
function id(){return crypto.randomUUID();}
function renderSources(){
 $('quick-sources').textContent=state.sources.length+' sources'
 $('local-demo').hidden=state.sources.some(s=>s.name==='local/qa-demo')
}
let editing=null,dialogVersion=0
$('add-repo').onclick=()=>openSource(null)
function openSource(source){
 dialogVersion++
 editing=source
 const dialog=$('repo-dialog')
 $('source-form').reset()
 const title=source?'Update repository':'Add repository'
 dialog.querySelector('h2').textContent=title
 dialog.setAttribute('aria-label',title)
 dialog.querySelector('[type=submit]').textContent=source?'Update':'Add'
 dialog.querySelector('details').open=!!source
 $('source-url').readOnly=$('source-kind').disabled=!!source
 $('source-url').value=source?.name||''
 $('source-kind').value=source?.kind||'skills'
 $('knowledge-field').hidden=$('source-kind').value==='skills'
 $('knowledge-path').value=source?.path||'README.md'
 const requested=source?.requestedRef||source?.ref||''
 $('source-ref').value=requested==='HEAD'||/^[a-f0-9]{40}$/i.test(requested)?'':requested

 $('source-feedback').textContent=globalThis.desktopHost?.connected?'':'GitHub requires npm run connected.'
 $('repo-dialog').showModal()
}
$('cancel-repo').onclick=()=>$('repo-dialog').close()
function setSources(sources){
  saveConfig(sources);state.sources=sources;renderSources();
  window.dispatchEvent(new Event('mission-sources-changed'));
}

function navigate(){
  const routes={sources:'repos-panel',models:'models-panel',vault:'credentials-panel'}
  const ids=['assistants','sources','models','vault','connections','history','maintenance','audit'];
  const requested=location.hash.slice(1);const section=ids.includes(requested)?requested:'assistants';
  if(section!==requested)history.replaceState(null,'','#'+section);
  for(const idName of ids)$(routes[idName]||idName).hidden=idName!==section;
  const titles={assistants:['Assistants','Manage assistants and review activity. Send requests to Codex by voice or chat.'],sources:['Sources',''],models:['Models',''],vault:['Vault',''],audit:["Security audit","Local decisions"],maintenance:['Lesson permissions','Review access to QA lessons.'],connections:['Connections','Connect execution adapters, skill repositories, and QA knowledge.'],history:['Mission History','Run statistics saved on this device.']};
  $('page-title').textContent=titles[section][0];$('page-subtitle').textContent=titles[section][1];
  const qaPage=['history','maintenance'].includes(section);
  $('qa-pages').hidden=!qaPage;
  for(const link of document.querySelectorAll('nav a, #qa-pages a'))link.hash==='#'+section?link.setAttribute('aria-current','page'):link.removeAttribute('aria-current');
}

$('source-kind').onchange=()=>{$('knowledge-field').hidden=$('source-kind').value==='skills'};
$('source-form').addEventListener('submit',async event=>{
  event.preventDefault();
  const button=event.currentTarget.querySelector('button');if(button.disabled)return;button.disabled=true;
  try{
    const version=dialogVersion,previous=editing,kind=$('source-kind').value;
    const {name,ref}=sourceSelection(projectRepository($('source-url').value),$('source-ref').value,kind);
    const source={id:id(),name,url:'https://github.com/'+name,ref,kind,path:$('knowledge-path').value.trim()};
    if(!validRepo(source.name)||!validRef(source.ref))throw Error('Enter a valid GitHub repository and branch or ref.');
    if(source.kind!=='skills'&&(!validPath(source.path)||!/[.](md|txt)$/i.test(source.path)))throw Error('Enter the path to a Markdown or text file.');
    if(!previous&&source.kind!=='knowledge'&&state.sources.some(s=>s.kind!=='knowledge'&&s.name.toLowerCase()===source.name.toLowerCase()))throw Error('Use Update on the existing repository.');
    if(!previous&&state.sources.some(s=>s.name===source.name&&s.ref===source.ref&&s.kind===source.kind&&(s.kind==='skills'||s.path===source.path)))throw Error('This source is already configured.');
    $('source-feedback').textContent='Checking repository and revision…';
    if(!globalThis.desktopHost?.connected)throw Error('Use npm run connected for GitHub.');
    const resolved=await resolveSource(source);
    if(!$('repo-dialog').open||version!==dialogVersion)return
    setSources(replaceSource(state.sources,previous,resolved));$('source-url').value='';
    $('source-form').reset();$('knowledge-field').hidden=true;$('repo-dialog').close();
  }catch(error){$('source-feedback').textContent=error.message}finally{button.disabled=false}
});
history.scrollRestoration='manual';
window.addEventListener('pageshow',()=>requestAnimationFrame(()=>window.scrollTo({top:0,behavior:'instant'})));
window.addEventListener('hashchange',navigate);
installAudit(confirmDeletion);
installLessonReview();

renderSources()
navigate()
installStop(async()=>{})
workflow({administration:true,
 updateSource:openSource,
 setSourceActive:(source,active)=>setSources(state.sources.map(s=>s===source?{...s,active}:s)),
 removeSource:source=>confirmDeletion('Remove repository?',source.name+' · Remove this source from the local list?',()=>setSources(state.sources.filter(s=>s!==source))),
 sources:()=>state.sources,target:$('android-native-app')
})
import {installWebAdapter} from './web-adapter.js'
installWebAdapter()
installManager()
installModels()
