import {installLessonReview} from './lesson-review.js';
import {installAudit} from './security-audit.js';
import {installStop} from './safety-stop.js';
import {iconButton} from './ui-icons.js';
import {renderRuns,confirmDeletion} from './run-history.js';
import {readConfig,saveConfig,validRepo,validRef,validPath,hasSources} from './source-config.js';
import {read} from './runtime.js';
const $=id=>document.getElementById(id);
const APP_BUILD=214;
if($('app-build'))$('app-build').textContent='Build '+APP_BUILD;
import {workflow} from './workflow.js';
renderRuns();
const state={sources:[]};
import {setup} from './offline.js';
setup();state.sources=readConfig();
function id(){return crypto.randomUUID();}
function sourceKindName(kind){return ({skills:'skills and workflows',knowledge:'QA knowledge',both:'skills + QA knowledge'})[kind]||'skills and workflows';}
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
function repoDetails(value){
  const url=new URL(value);if(url.protocol!=='https:'||url.hostname!=='github.com')throw new Error('Enter a GitHub repository URL.');
  const parts=url.pathname.split('/').filter(Boolean);if(parts.length<2)throw new Error('Include the owner and repository name.');
  const owner=parts[0],name=parts[1].replace(/\.git$/i,'');
  if(!/^[A-Za-z0-9_.-]+$/.test(owner)||!/^[A-Za-z0-9_.-]+$/.test(name))throw new Error('Repository URL is not valid.');
  return {owner,name,url:`https://github.com/${owner}/${name}`};
}
function navigate(){
  const ids=['run','connections','history','maintenance','audit'];
  const requested=location.hash.slice(1);const section=ids.includes(requested)?requested:'run';
  if(section!==requested)history.replaceState(null,'','#'+section);
  for(const idName of ids)$(idName).hidden=idName!==section;
  const titles={audit:["Security audit","Local decisions"],maintenance:['Maintenance','Review skill quality and compare regressions.'],run:['QA Assistant','Check inputs, approve scenarios and inspect each result.'],connections:['Connections','Connect execution adapters, skill repositories, and QA knowledge.'],history:['Mission History','Run statistics saved on this device.']};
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
history.scrollRestoration='manual';
window.addEventListener('pageshow',()=>requestAnimationFrame(()=>window.scrollTo({top:0,behavior:'instant'})));
window.addEventListener('hashchange',navigate);
installAudit(confirmDeletion);
installLessonReview();

renderSources()
navigate()
installStop(async()=>{})
const unavailable=async()=>{throw Error('Desktop adapter not installed')}
workflow({
 sources:()=>state.sources,connected:()=>false,command:unavailable,
 target:$('android-native-app'),feedback:$('android-exploration-feedback'),
 report:()=>null,start:unavailable,stop:unavailable,download:unavailable
})
