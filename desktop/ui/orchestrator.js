import {installLessonReview} from './lesson-review.js';
import {installAudit} from './security-audit.js';
import {installStop} from './safety-stop.js';
import {iconButton} from './ui-icons.js';
import {renderRuns,confirmDeletion} from './run-history.js';
import {projectRepository,readConfig,saveConfig,validRepo,validRef,validPath,hasSources} from './source-config.js';
import {read} from './runtime.js';
const $=id=>document.getElementById(id);
import {installManager,qaEnabled} from './assistants.js';
const APP_BUILD=219;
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
$('add-repo').onclick=()=>{
 $('source-feedback').textContent=globalThis.desktopHost?.connected?'':'GitHub requires npm run connected.'
 $('repo-dialog').showModal()
}
$('cancel-repo').onclick=()=>$('repo-dialog').close()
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
function navigate(){
  const routes={sources:'repos-panel',models:'models-panel',vault:'credentials-panel'}
  const ids=['assistants','sources','models','vault','run','connections','history','maintenance','audit'];
  const requested=location.hash.slice(1);const section=ids.includes(requested)&&(requested!=='run'||qaEnabled())?requested:'assistants';
  if(section!==requested)history.replaceState(null,'','#'+section);
  for(const idName of ids)$(routes[idName]||idName).hidden=idName!==section;
  const titles={assistants:['Assistants','Manage assistant profiles and tasks on this device.'],sources:['Sources',''],models:['Models',''],vault:['Vault',''],audit:["Security audit","Local decisions"],maintenance:['Maintenance','Review skill quality and compare regressions.'],run:['QA Assistant','Check inputs, approve scenarios and inspect each result.'],connections:['Connections','Connect execution adapters, skill repositories, and QA knowledge.'],history:['Mission History','Run statistics saved on this device.']};
  $('page-title').textContent=titles[section][0];$('page-subtitle').textContent=titles[section][1];
  const qaPage=['run','history','maintenance'].includes(section);
  $('qa-pages').hidden=!qaPage;
  $('qa-pages').querySelector('[href="#run"]').hidden=!qaEnabled();
  for(const link of document.querySelectorAll('nav a, #qa-pages a'))link.hash==='#'+section?link.setAttribute('aria-current','page'):link.removeAttribute('aria-current');
}

$('source-kind').onchange=()=>{$('knowledge-field').hidden=$('source-kind').value==='skills'};
$('source-form').addEventListener('submit',async event=>{
  event.preventDefault();
  const button=event.currentTarget.querySelector('button');if(button.disabled)return;button.disabled=true;
  try{
    const name=projectRepository($('source-url').value);
    const source={id:id(),name,url:'https://github.com/'+name,ref:$('source-ref').value.trim()||'HEAD',kind:$('source-kind').value,path:$('knowledge-path').value.trim()};
    if(!validRepo(source.name)||!validRef(source.ref))throw Error('Enter a valid GitHub repository and branch or ref.');
    if(source.kind!=='skills'&&(!validPath(source.path)||!/[.](md|txt)$/i.test(source.path)))throw Error('Enter the path to a Markdown or text file.');
    if(source.kind!=='knowledge'&&state.sources.some(s=>s.kind!=='knowledge'&&s.name.toLowerCase()===source.name.toLowerCase()))throw Error('This skill repository is already listed.');
    if(state.sources.some(s=>s.name===source.name&&s.ref===source.ref&&s.kind===source.kind&&(s.kind==='skills'||s.path===source.path)))throw Error('This source is already configured.');
    $('source-feedback').textContent='Checking public access…';
    if(!globalThis.desktopHost?.connected)throw Error('Use npm run connected for GitHub.');
    await checkPublicSource(source);

    setSources([...state.sources,source]);$('source-url').value='';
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
const unavailable=async()=>{throw Error('Desktop adapter not installed')}
const qaTools=workflow({qaEnabled,
 removeSource:source=>confirmDeletion('Remove repository?',source.name+' · Remove this source from the local list?',()=>setSources(state.sources.filter(s=>s!==source))),
 desktop:true,sources:()=>state.sources,connected:()=>Boolean($('android-native-app').dataset.serial&&$('android-native-app').value),command:unavailable,
 target:$('android-native-app'),feedback:$('android-exploration-feedback'),
 report:()=>null,start:unavailable,stop:unavailable,download:unavailable
})

installManager(qaTools)
