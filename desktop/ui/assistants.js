import {stateLabel,cause,mountHistory,renderReadiness} from './administration.js'
import {selected as modelFor} from './models.js'
import {mountEvaluation} from './evaluation.js'
import {mountGoogle} from './google.js'
import {mountDocument} from './document-draft.js'
import {sourceAllowed,native} from './source-gate.js'
import {assistantHandler,profileStatus} from './assistant-dispatch.js'
import {titles} from './profile-skills.js'
import {mountRadar,listenForRadar} from './radar.js'
import {runRadar} from './radar-run.js'
import {roadmap,skillSource} from './assistant-plan.js'
import {profiles,manager} from './assistant-core.js'
import {stopped} from './safety-stop.js'

const el=id=>document.getElementById(id)
let remindersEnabled=false
const key=id=>'asqo.manager.v1.'+id
function enabled(id,unknown=false){
 if(id==='google')return globalThis.localStorage?.getItem(key(id)+'.active')==='on'
 if(id==='health')return remindersEnabled
 try{return localStorage.getItem(key(id)+'.active')!=='off'}catch{return unknown}
}
const names=Object.fromEntries(roadmap.map(item=>[item.id,item.name]))
const radarTask='ai-research-radar'
const tasks={'document-draft':'Preview document draft',agent:'Model delegation',...titles,[radarTask]:'AI Radar',map:'App Inspector · Map an application',plan:'QA plan',custom:'QA workflow',summary:'Summarize QA runs',audit:'Summarize the audit log',denied:'Review denied actions',watch:'Monitor every 15 seconds'}
// Only metadata survives a restart.
function activity(jobs,id){
 return [...jobs.tasks(),...jobs.history().reverse()].filter(job=>job.profile===id)
}
// Legacy workflow modules import this entry point. Desktop has no local mission dispatcher.
export function runQA(){throw Error('Use the central orchestrator.')}
export function installManager(){
 const root=el('assistants')
 root.innerHTML=`<div class="am-bar"><strong>ASQO AI Manager</strong><span id="am-count"></span></div>
 <div class="am-overview"></div>
 <div class="am-bar am-work"><strong>Profile readiness</strong></div>
 <div class="am-grid"></div><section id="admin-history"></section><p role="status" id="am-msg"></p>
 <p class="am-foot">Use Codex voice or chat to request work. Disabling an assistant blocks new requests. Stop all cancels work on this device.</p>`
 let current,version=0
 const historyView=mountHistory(el('admin-history'),names,tasks)
 function selectProfile(id){
  const next=roadmap.find(item=>item.id===id)||roadmap[0]
  for(const item of roadmap){
   const selected=item===next
   el(item.id+'-card').hidden=!selected
   el(item.id+'-pick').setAttribute('aria-pressed',String(selected))
   el(item.id+'-tile').classList.toggle('am-selected',selected)
  }
  current=next.id
  void refreshChecks()
  try{localStorage.setItem(key('selected'),next.id)}catch{}
 }
 for(const item of roadmap){
  const live=Object.hasOwn(profiles,item.id)
  const tile=document.createElement('article')
  tile.id=item.id+'-tile'
  tile.className='am-tile'+(live?' am-live':'')
  tile.innerHTML=`<button type="button" class="am-pick" id="${item.id}-pick" aria-controls="${item.id}-card" aria-label="${item.name}">
   <span class="am-tag"><b>${item.icon}</b><span id="road-${item.id}">${live?'Available':'Planned'}</span></span>
   <strong>${item.name}</strong><span class="am-goal">${item.goal}</span></button>
   ${live?`<label class="am-toggle"><input role="switch" aria-label="${item.name}" type="checkbox" id="${item.id}-switch"><span></span></label>`:''}`
  tile.querySelector('button').onclick=()=>selectProfile(item.id)
  root.querySelector('.am-overview').append(tile)
  const card=document.createElement('article')
  card.id=item.id+'-card'
  card.hidden=true
  card.setAttribute('aria-label',item.name)
  if(!live)card.innerHTML=`<h2>${item.name}</h2><p>${item.goal} This profile cannot run tasks yet.</p>`
  root.querySelector('.am-grid').append(card)
 }
 let radar,readRadar,syncDocument,google
 const ids=Object.keys(profiles)
 const readers={}
 function remind(minutes,signal,guard){
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{
    if(!guard())return reject(Error())
    const banner=document.createElement('button')
    banner.className='panel'
    banner.style.cssText='position:fixed;bottom:1rem;right:1rem;z-index:60'
    banner.textContent='Time for a break · Dismiss'
    banner.onclick=()=>banner.remove()
    document.body.append(banner)
    resolve('Break reminder displayed.')
   },minutes*60000)
   signal.addEventListener('abort',()=>{clearTimeout(timer);reject(Error())},{once:true})
  })
 }
 const radarReader=(task,signal)=>{
  if(task!==radarTask||!readRadar||!sourceAllowed('intelligence',task))throw Error('Missing Radar request')
  return readRadar(signal).then(report=>{
   if(!sourceAllowed('intelligence',task))throw Error()
   return report
  })
 }
 function showHistory(id){
  const list=el(id+'-log')
  const rows=activity(jobs,id)
  list.replaceChildren()
  for(const job of rows.slice(0,3)){
   const li=document.createElement('li')
   li.textContent=new Date(job.createdAt).toLocaleString('en-GB')+' · '+(tasks[job.task]||job.task)+' · '
   li.append(stateLabel(job))
   const reason=cause(job)
   if(reason)li.append(' · '+reason)
   list.append(li)
  }
  if(!rows.length)list.textContent=id==='health'?'No history stored for this profile.':'No activity recorded.'
 }
 const jobs=manager(readers,stopped,id=>{
  showHistory(id)
  void historyView([...jobs.tasks(),...jobs.history().reverse()])
  render()
 },15000,3,{
  enabled,
  get storage(){return localStorage},
  storageError(){el('am-msg').textContent='Activity history is available only for this session.'}
 })
 const assistant=assistantHandler({jobs,enabled,stageGoogle:(name,data)=>google.stage(name,data),connected:()=>globalThis.desktopHost?.connected,remind})
 window.addEventListener('web-disabled',()=>assistant.revoke('qa-it-report'))
 Object.assign(readers,assistant.readers)
 readers.intelligence=(task,signal)=>task===radarTask?radarReader(task,signal):assistant.readers.intelligence(task,signal)
 function activityLabel(id){
  const status=profileStatus(id,enabled,jobs)
  return status==='Ready'?'Active':status
 }
 async function refreshChecks(){
  if(!current||root.hidden)return
  const token=++version,id=current,host=globalThis.desktopHost
  const profile=activityLabel(id)
  const target=el(id+'-readiness')
  let connection='offline',skills=[]
  if(host?.connected){
   try{connection=await host.radarHealth()}catch{connection='unknown'}
  }
  if(token!==version)return
  if(profile==='Active')skills=await assistant.readiness(id)
  if(token!==version||profile!==activityLabel(id))return
  renderReadiness(target,{profile,connection,skills,model:modelFor(id)})
 }
 function revoke(){
  void refreshChecks()
  assistant.revoke()
  for(const job of jobs.tasks())if(job.task!=='agent'&&!sourceAllowed(job.profile,job.task))jobs.stop(job.profile)
 }
 el('agent-session').checked=false
 el('agent-session').addEventListener('change',revoke)
 el('app-key').addEventListener('vaultchange',revoke)
 el('mission-model-key').addEventListener('input',revoke)
 el('assistant-models').addEventListener('change',revoke)
 for(const event of ['mission-sources-changed','skill-decisions-changed','storage'])window.addEventListener(event,revoke)
 let last=''
 function render(){
  const blocked=stopped()
  const state=JSON.stringify([blocked,...ids.flatMap(id=>[enabled(id),jobs.running(id)])])
  if(last===state)return
  void refreshChecks()
  syncDocument?.()
  google?.sync()
  last=state
  el('am-count').textContent=blocked?'Emergency stop':'Enabled: '+ids.filter(id=>enabled(id)).length+' / '+ids.length+'   ·   Skills: '+roadmap.flatMap(a=>a.skills).length
  for(const id of ids){
   const on=enabled(id),busy=jobs.running(id)
   const sw=el(id+'-switch')
   if(id==='intelligence')radar.update(blocked||!on||busy)
   sw.checked=on;sw.disabled=busy
   el(id+'-state').textContent=activityLabel(id)
   el('road-'+id).textContent=el(id+'-state').textContent
   el(id+'-card').dataset.status=blocked||!on?'off':busy?'busy':'ready'
   el(id+'-tile').dataset.status=el(id+'-card').dataset.status
   el(id+'-stop').hidden=!busy
  }
 }
 for(const id of ids){
  const card=el(id+'-card')
  card.innerHTML=`<div class="am-top"><span class="am-icon">${roadmap.find(a=>a.id===id).icon}</span><div><h2>${names[id]}</h2><span class="am-status" id="${id}-state"></span></div>
  </div>
  <button type="button" class="secondary" id="${id}-stop" hidden>Stop</button>
  <div class="admin-checks" id="${id}-readiness">Checking local conditions…</div>
  <h3>Recent activity</h3><ol aria-label="Activity history"  id="${id}-log"></ol>
  ${id==='qa'?'<div class="qa-links"><a href="#history">QA history</a><a href="#maintenance">Lesson permissions</a></div>':id==='security'?'<a href="#audit">Security audit</a>':''}`
  if(id==='evaluation')mountEvaluation(card,assistant.smoke,()=>enabled(id)&&!stopped()&&globalThis.desktopHost?.connected)
  if(id==='google')google=mountGoogle(card,()=>enabled(id)&&!stopped())
  if(id==='document')syncDocument=mountDocument(card,jobs,()=>enabled(id)&&!stopped())
  if(id==='intelligence')radar=mountRadar(runRadar)
  showHistory(id)
  el(id+'-switch').onchange=e=>{
   if(jobs.running(id)){e.target.checked=enabled(id);return}
   try{
    if(id==='health')remindersEnabled=e.target.checked
    else localStorage.setItem(key(id)+'.active',e.target.checked?'on':'off')
   }catch{e.target.checked=enabled(id);el('am-msg').textContent='Could not save changes.'}
   if(!enabled(id))assistant.revoke()
   render()
  }
  el(id+'-stop').onclick=()=>{
   if(jobs.running(id))jobs.stop(id)
  }
 }
 for(const item of roadmap){
  const live=Object.hasOwn(profiles,item.id)
  const info=document.createElement('div')
  info.className='am-info'
  info.innerHTML=`<div class="am-owner">Owner · ${item.owner}</div>
   <div class="am-scope">${live?'Scope':'Planned · no access'} · ${item.scope}</div>
   <details><summary>Skills · ${item.skills.length}</summary><div>${item.skills.map(skill=>{
    if(Object.hasOwn(native,skill))return '<code>'+skill+'</code><small>Built-in · managed in Sources</small>'
    const ref=skillSource(item.id,skill)
    return '<code>'+skill+'</code><small>'+(ref?(ref.pilot?'PILOT · Local copy':ref.draft?'DRAFT · description only':'Catalogue')+'</small><small class="am-repo" title="'+ref.path+'">'+ref.repository:'Planned')+'</small>'
   }).join('')}</div></details>`
  el(item.id+'-card').append(info)
 }
 let initial='qa'
 try{initial=localStorage.getItem(key('selected'))}catch{}
 selectProfile(initial)
 void historyView(jobs.history().reverse())
 for(const event of ['asqo-models','web-activity','web-disabled','hashchange','focus'])window.addEventListener(event,refreshChecks)
 setInterval(()=>{if(!root.hidden&&!document.hidden)void refreshChecks()},15000)
 const sync=()=>{
  if(stopped()){assistant.revoke();for(const id of ids)jobs.stop(id)}
  render()
 }
 window.addEventListener('hashchange',sync)
 el('qa-stop-all').addEventListener('click',sync)
 setInterval(sync,500)
 sync()
 listenForRadar(globalThis.desktopHost,radar,{
  assistant:assistant.handle,
  enabled:()=>enabled('intelligence')&&sourceAllowed('intelligence',radarTask),
  busy:()=>jobs.running('intelligence')||!!readRadar,
  async start(execute){
   readRadar=execute
   try{return await jobs.start('intelligence',radarTask,enabled('intelligence'))}
   finally{readRadar=null}
  }
 })
}
