import {mountReminder} from './pause-reminder.js'
import {mountReadiness} from './readiness.js'
import {installRoutines} from './routines.js'
import {mountSkills,titles} from './profile-skills.js'
import {mountRadar,listenForRadar} from './radar.js'
import {runRadar} from './radar-run.js'
import {roadmap,skillSource} from './assistant-plan.js'
import {profiles,authorize,manager,auditSummary,qaSummary} from './assistant-core.js'
import {readAuditEntries} from './device-store.js'
import {flushAudit,retained} from './security-audit.js'
import {stopped} from './safety-stop.js'

const el=id=>document.getElementById(id)
let remindersEnabled=false
const key=id=>'asqo.manager.v1.'+id
function enabled(id){
 if(id==='health')return remindersEnabled
 try{return localStorage.getItem(key(id)+'.active')!=='off'}catch{return false}
}
export const qaEnabled=()=>enabled('qa')
const names=Object.fromEntries(roadmap.map(item=>[item.id,item.name]))
const radarTask='ai-research-radar'
const tasks={...titles,[radarTask]:'AI Radar',map:'App Inspector · Map an application',plan:'Mission Chat',custom:'Workflow builder',summary:'Summarize QA runs',audit:'Summarize the audit log',denied:'Review denied actions',watch:'Monitor every 15 seconds'}
const remote=t=>['map','plan','custom'].includes(t)
const time=()=>new Date().toLocaleTimeString('en-GB')
function remember(id,text){
 if(id==='health')return
 const list=el(id+'-log')
 if(text){
  const li=document.createElement('li')
  li.textContent=new Date().toLocaleString('en-GB')+' · '+text
  list.prepend(li)
  if(list.children.length>30)list.lastChild.remove()
  try{localStorage.setItem(key(id)+'.history',JSON.stringify([...list.children].map(n=>n.textContent)))}catch{el('am-msg').textContent='Could not save history.'}
 }
}
function restore(id){
 if(id==='health')return
 try{
  const log=JSON.parse(localStorage.getItem(key(id)+'.history')||'[]')
  for(const entry of log.slice(0,30)){
   const li=document.createElement('li');li.textContent=entry;el(id+'-log').append(li)
  }
  const task=localStorage.getItem(key(id)+'.last')
  if(id!=='intelligence'&&profiles[id].includes(task))el(id+'-task').value=task
 }catch{el('am-msg').textContent='Could not restore settings.'}
}
let submitQA
export function runQA(task,execute){
 if(!submitQA)throw Error('QA manager unavailable')
 return submitQA(task,execute)
}
export function installManager(qa){
 const root=el('assistants')
 root.innerHTML='<div class="am-bar"><strong>ASQO Hub · Assistants</strong><span id="am-count"></span></div><div class="am-overview"></div><div class="am-bar am-work"><strong id="am-heading">Tasks</strong><span>Local session</span></div><div class="am-grid"></div><p role="status" id="am-msg"></p><p class="am-foot">Disabling a profile blocks new tasks. Monitoring runs while the app is open. Stop all ends all missions. Profiles share app settings.</p>'
 // Keep each form mounted so navigation never cancels a job or resets a draft.
 function selectProfile(id){
  const next=roadmap.find(item=>item.id===id)||roadmap[0]
  for(const item of roadmap){
   const selected=item===next
   el(item.id+'-card').hidden=!selected
   el(item.id+'-pick').setAttribute('aria-pressed',String(selected))
   el(item.id+'-tile').classList.toggle('am-selected',selected)
  }
  el('am-heading').textContent=Object.hasOwn(profiles,next.id)?'Tasks':'Profile plan'
  if(next.id==='intelligence'&&!jobs.running('intelligence')){
   el('intelligence-task').value=radarTask
   render()
  }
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
  tile.querySelector('button').onclick=()=>{
   selectProfile(item.id)
   if(item.id==='intelligence')el('intelligence-start').scrollIntoView({block:'nearest'})
  }
  root.querySelector('.am-overview').append(tile)
  const card=document.createElement('article')
  card.id=item.id+'-card'
  card.hidden=true
  card.setAttribute('aria-label',item.name)
  if(!live)card.innerHTML=`<h2>${item.name}</h2><p>${item.goal} This profile cannot run tasks yet.</p>`
  root.querySelector('.am-grid').append(card)
 }
 let radar,refreshBreak,refreshCoach,refreshRoutines
 const ids=Object.keys(profiles)
 const forms=new Map(),pending=new Map()
 const readers=Object.fromEntries(ids.map(id=>[id,async(task,signal)=>{
  if(Object.hasOwn(titles,task)||task===radarTask)return pending.get(id)(signal)
  if(id==='qa')return qaSummary(localStorage)
  if(id!=='security')throw Error('Unsupported task')
  await flushAudit()
  signal.throwIfAborted()
  const rows=retained(await readAuditEntries()).map(({area,decision})=>({area,decision}))
  return auditSummary(rows,task)
 }]))
 const jobs=manager(readers,stopped,(id,task,status,result)=>{
  const out=el(id+'-result')
  if(id==='intelligence')result=radar.display(task,status,result)
  const title=task===radarTask?tasks[task]+' · '+radar.mode:tasks[task]
  out.textContent=time()+' · '+status+' · '+title+(result?'\n'+result:'')
  if(status!=='Monitoring')remember(id,title+' · '+status)
  render()
 },15000,3,{
  enabled,
  get storage(){return localStorage},
  storageError(){el('am-msg').textContent='Task history is available only for this session.'}
 })
 async function queueSkill(id,task,execute){
  pending.set(id,execute)
  try{return await jobs.start(id,task,enabled(id))}finally{pending.delete(id)}
 }
 submitQA=async(task,execute)=>{
  try{
   return await jobs.mission(task,qaEnabled(),async signal=>{
    const cancel=()=>qa.cancel()
    signal.addEventListener('abort',cancel,{once:true})
    try{return await execute()}finally{signal.removeEventListener('abort',cancel)}
   })
  }catch(e){el('am-msg').textContent=e.message;alert(e.message)}
 }
 let last=''
 function render(){
  const blocked=stopped()
  const state=JSON.stringify([blocked,qa.label(),qa.cancellable(),...ids.flatMap(id=>[enabled(id),jobs.running(id),el(id+'-task').value])])
  if(last===state)return
  last=state
  el('am-count').textContent=blocked?'Emergency stop':'Enabled: '+ids.filter(enabled).length+' / '+ids.length+'   ·   Skills: '+roadmap.flatMap(a=>a.skills).length
  el('run').inert=blocked||!qaEnabled()
  for(const id of ids){
   const on=enabled(id),actual=id==='qa'&&qa.active(),running=jobs.running(id),busy=actual||running
   const task=el(id+'-task').value,sw=el(id+'-switch')
   forms.get(id).update(task,blocked||!on||busy)
   if(id==='health')refreshBreak?.()
   if(id==='intelligence')radar.update(task,blocked||!on||busy)
   sw.checked=on;sw.disabled=busy
   if(id==='qa')el('qa-open-missions').hidden=!on||blocked
   el(id+'-state').textContent=blocked?'STOP':!on?'Disabled':actual?qa.label():running?'Running':'Ready'
   el('road-'+id).textContent=el(id+'-state').textContent
   el(id+'-card').dataset.status=blocked||!on?'off':busy?'busy':'ready'
   el(id+'-tile').dataset.status=el(id+'-card').dataset.status
   el(id+'-task').disabled=el(id+'-start').disabled=blocked||!on||busy
   el(id+'-start').textContent=remote(task)?'Open mission':task===radarTask?radar.action:Object.hasOwn(titles,task)?'Run skill':'Run task'
   el(id+'-stop').disabled=!running
   el(id+'-stop').hidden=actual
   el(id+'-stopqa').hidden=!actual
   el(id+'-stopqa').disabled=!qa.cancellable()
   el(id+'-hint').textContent=busy?'Finish the task before disabling this profile.':remote(task)?'Select the input and approve the run in QA.':Object.hasOwn(titles,task)?'Results appear below. History stores only task metadata.':'Reads local data without calling a model.'
   if(task===radarTask&&!busy)el(id+'-hint').textContent=radar.hint
  }
 }
 for(const id of ids){
  const card=el(id+'-card')
  card.innerHTML=`<div class="am-top"><span class="am-icon">${roadmap.find(a=>a.id===id).icon}</span><div><h2>${names[id]}</h2><span class="am-status" id="${id}-state"></span></div>
  </div>
  <p>${id==='qa'?'Run QA missions, review tests and browse run history. QA permissions apply.':roadmap.find(item=>item.id===id).goal}</p>
  <label for="${id}-task">Task</label><select id="${id}-task">${profiles[id].map(t=>'<option value="'+t+'">'+tasks[t]+'</option>').join('')}</select>
  <p class="am-hint" id="${id}-hint"></p><div class="am-actions"><button class="primary" id="${id}-start"></button><button class="secondary" id="${id}-stop">Stop</button><button class="secondary" id="${id}-stopqa" hidden>Stop QA mission</button></div>
  <output id="${id}-result">No results yet this session.</output>
  <ol id="${id}-log" hidden style="display:none"></ol>
  <a href="${id==='qa'?'#history':'#audit'}">${id==='qa'?'Full QA history':'ASQO audit log'} →</a>`
  if(id==='intelligence'){
   card.querySelector('a').remove()
   radar=mountRadar(card,runRadar,()=>start(true))
  }
  if(id==='qa'){
   card.querySelector('a').remove()
   card.querySelector('.am-top').insertAdjacentHTML('afterend',
    '<div class="qa-links" role="navigation" aria-label="QA Assistant"><a href="#run" id="qa-open-missions">Missions</a><a href="#history">History</a><a href="#maintenance">Maintain</a></div>')
  }
  if(!['qa','intelligence','security'].includes(id))card.querySelector('a').remove()
  forms.set(id,mountSkills(card,id,()=>enabled(id)))
  restore(id)
  if(id==='health'){
   for(const node of [...card.children])if(!node.classList.contains('am-top')&&node.tagName!=='P'||node.classList.contains('am-hint'))node.hidden=true
   refreshBreak=mountReminder(card,{enabled:()=>enabled('health'),halted:stopped})
  }
  el(id+'-switch').onchange=e=>{
   if(jobs.running(id)||(id==='qa'&&qa.active())){e.target.checked=enabled(id);return}
   try{
    if(id==='health')remindersEnabled=e.target.checked
    else localStorage.setItem(key(id)+'.active',e.target.checked?'on':'off')
    remember(id,e.target.checked?'Enabled':'Disabled')
   }catch{e.target.checked=enabled(id);el('am-msg').textContent='Could not save changes.'}
   render();refreshRoutines?.();refreshCoach?.()
  }
  el(id+'-task').onchange=render
  el(id+'-start').onclick=()=>start()
  async function start(manual=false){
   if(id==='health')return
   const task=el(id+'-task').value
   el('am-msg').textContent=''
   try{
    authorize(id,task,enabled(id),stopped())
    if(id==='qa'&&qa.active()||jobs.running(id))return
    if(id!=='intelligence')localStorage.setItem(key(id)+'.last',task)
    if(remote(task)){
     if(!qa.select(task))throw Error('Finish the current mission first.')
     remember(id,'Opened · '+tasks[task])
     location.hash='run'
    }else if(task===radarTask||Object.hasOwn(titles,task)){
     await queueSkill(id,task,task===radarTask?radar.capture(manual):forms.get(id).capture())
    }else await jobs.start(id,task,enabled(id))
   }catch(err){el(id+'-result').textContent=err instanceof SyntaxError?'Check the JSON syntax.':err.message}
  }
  el(id+'-stop').onclick=()=>jobs.stop(id)
  el(id+'-stopqa').onclick=()=>{if(jobs.running('qa'))jobs.stop('qa');else qa.cancel();remember(id,'Requested a stop for the QA mission')}
 }
 for(const item of roadmap){
  const live=Object.hasOwn(profiles,item.id)
  const info=document.createElement('div')
  info.className='am-info'
  info.innerHTML=`<div class="am-owner">Owner · ${item.owner}</div>
   <div class="am-scope">${live?'Scope':'Planned · no access'} · ${item.scope}</div>
   <details><summary>Skills · ${item.skills.length}</summary><div>${item.skills.map(skill=>{
    const ref=skillSource(item.id,skill)
    return '<code>'+skill+'</code><small>'+(ref?(ref.pilot?'PILOT · local':ref.draft?'DRAFT · description only':'Catalogue')+'</small><small class="am-repo" title="'+ref.path+'">'+ref.repository:'Planned')+'</small>'
   }).join('')}</div></details>`
  for(const [index,node] of [...info.querySelectorAll('code')].entries()){
   const button=document.createElement('button')
   button.type='button';button.className='secondary'
   button.textContent=node.textContent
   button.onclick=()=>{
    const select=el(item.id+'-task')
    if(select.disabled)return
    const name=item.skills[index]
    select.value=name==='app-inspector'?'map':name
    render();select.focus()
   }
   node.replaceWith(button)
  }
  if(item.id!=='health')el(item.id+'-card').append(info)
 }
 const coach=document.createElement('div')
 root.querySelector('.am-overview').after(coach)
 refreshCoach=mountReadiness(coach,{enabled:qaEnabled,storage:localStorage,halted:stopped})
 // Health is session-only. The empty generic skill panel must never collect input.
 el('health-card').querySelector('.am-skill').remove()
 let initial='qa'
 try{initial=localStorage.getItem(key('selected'))}catch{}
 selectProfile(initial)
 refreshRoutines=installRoutines(root,{enabled,jobs,qaBusy:()=>qa.active()})
 const sync=()=>{
  if(stopped())for(const id of ids)jobs.stop(id)
  refreshCoach();refreshBreak()
  render()
 }
 window.addEventListener('hashchange',sync)
 el('qa-stop-all').addEventListener('click',sync)
 setInterval(sync,500)
 sync()
 listenForRadar(globalThis.desktopHost,radar,{
  enabled:()=>enabled('intelligence'),
  busy:()=>jobs.running('intelligence')||pending.has('intelligence'),
  start:execute=>{
   selectProfile('intelligence')
   location.hash='assistants'
   return queueSkill('intelligence',radarTask,execute)
  }
 })
}
