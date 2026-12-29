import {mountSkills,titles} from './profile-skills.js'
import {mountRadar} from './radar.js'
import {roadmap,skillSource} from './assistant-plan.js'
import {profiles,authorize,manager,auditSummary,qaSummary} from './assistant-core.js'
import {readAuditEntries} from './device-store.js'
import {flushAudit,retained} from './security-audit.js'
import {stopped} from './safety-stop.js'

const el=id=>document.getElementById(id)
const key=id=>'asqo.manager.v1.'+id
function enabled(id){
 try{return localStorage.getItem(key(id)+'.active')!=='off'}catch{return false}
}
export const qaEnabled=()=>enabled('qa')
const names=Object.fromEntries(roadmap.map(item=>[item.id,item.name]))
const tasks={...titles,'ai-research-radar':'Szkic raportu AI',map:'App Inspector · mapowanie aplikacji',plan:'Mission Chat',custom:'Workflow builder',summary:'Podsumuj przebiegi QA',audit:'Podsumuj dziennik',denied:'Przejrzyj odmowy',watch:'Monitoruj co 15 sekund'}
const remote=t=>['map','plan','custom'].includes(t)
const time=()=>new Date().toLocaleTimeString('pl-PL')
function remember(id,text){
 const list=el(id+'-log')
 if(text){
  const li=document.createElement('li')
  li.textContent=new Date().toLocaleString('pl-PL')+' · '+text
  list.prepend(li)
  if(list.children.length>30)list.lastChild.remove()
  try{localStorage.setItem(key(id)+'.history',JSON.stringify([...list.children].map(n=>n.textContent)))}catch{el('am-msg').textContent='Nie można zapisać historii.'}
 }
}
function restore(id){
 try{
  const log=JSON.parse(localStorage.getItem(key(id)+'.history')||'[]')
  for(const entry of log.slice(0,30)){
   const li=document.createElement('li');li.textContent=entry;el(id+'-log').append(li)
  }
  const task=localStorage.getItem(key(id)+'.last')
  if(profiles[id].includes(task))el(id+'-task').value=task
 }catch{el('am-msg').textContent='Nie można odtworzyć ustawień.'}
}
let submitQA
export function runQA(task,execute){
 if(!submitQA)throw Error('QA manager unavailable')
 return submitQA(task,execute)
}
export function installManager(qa){
 const root=el('assistants')
 root.innerHTML='<div class="am-bar"><strong>ASQO Hub · Asystenci</strong><span id="am-count"></span></div><div class="am-overview"></div><div class="am-bar am-work"><strong id="am-heading">Zadania</strong><span>Sesja lokalna · RC8.16</span></div><div class="am-grid"></div><p role="status" id="am-msg"></p><p class="am-foot">Wyłączenie blokuje nowe zadania profilu. Monitoring działa podczas pracy aplikacji. Stop all zatrzymuje wszystkie misje. Ustawienia aplikacji są wspólne.</p>'
 // Keep each form mounted so navigation never cancels a job or resets a draft.
 function selectProfile(id){
  const next=roadmap.find(item=>item.id===id)||roadmap[0]
  for(const item of roadmap){
   const selected=item===next
   el(item.id+'-card').hidden=!selected
   el(item.id+'-pick').setAttribute('aria-pressed',String(selected))
   el(item.id+'-tile').classList.toggle('am-selected',selected)
  }
  el('am-heading').textContent=Object.hasOwn(profiles,next.id)?'Zadania':'Plan profilu'
  try{localStorage.setItem(key('selected'),next.id)}catch{}
 }
 for(const item of roadmap){
  const live=Object.hasOwn(profiles,item.id)
  const tile=document.createElement('article')
  tile.id=item.id+'-tile'
  tile.className='am-tile'+(live?' am-live':'')
  tile.innerHTML=`<button type="button" class="am-pick" id="${item.id}-pick" aria-controls="${item.id}-card" aria-label="${item.name}">
   <span class="am-tag"><b>${item.icon}</b><span id="road-${item.id}">${live?'Dostępny':'W planie'}</span></span>
   <strong>${item.name}</strong><span class="am-goal">${item.goal}</span></button>
   ${live?`<label class="am-toggle"><input role="switch" aria-label="${item.name}" type="checkbox" id="${item.id}-switch"><span></span></label>`:''}`
  tile.querySelector('button').onclick=()=>selectProfile(item.id)
  root.querySelector('.am-overview').append(tile)
  const card=document.createElement('article')
  card.id=item.id+'-card'
  card.hidden=true
  card.setAttribute('aria-label',item.name)
  if(!live)card.innerHTML=`<h2>${item.name}</h2><p>${item.goal} Ten profil nie ma jeszcze dostępu do zadań.</p>`
  root.querySelector('.am-grid').append(card)
 }
 let runRadar
 const ids=Object.keys(profiles)
 const forms=new Map(),pending=new Map()
 const readers=Object.fromEntries(ids.map(id=>[id,async(task,signal)=>{
  if(Object.hasOwn(titles,task))return pending.get(id)(signal)
  if(id==='intelligence')return runRadar(task,signal)
  if(id==='qa')return qaSummary(localStorage)
  if(id!=='security')throw Error('Nieobsługiwane zadanie')
  await flushAudit()
  signal.throwIfAborted()
  const rows=retained(await readAuditEntries()).map(({area,decision})=>({area,decision}))
  return auditSummary(rows,task)
 }]))
 const jobs=manager(readers,stopped,(id,task,status,result)=>{
  const out=el(id+'-result')
  out.textContent=time()+' · '+status+' · '+tasks[task]+(result?'\n'+result:'')
  if(status!=='Monitoruje')remember(id,tasks[task]+' · '+status)
  render()
 },15000,3,{
  enabled,
  get storage(){return localStorage},
  storageError(){el('am-msg').textContent='Historia zadań jest dostępna tylko w tej sesji.'}
 })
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
  el('am-count').textContent=blocked?'Zatrzymanie awaryjne':'Włączone: '+ids.filter(enabled).length+' / '+ids.length+'   ·   Skille: '+roadmap.flatMap(a=>a.skills).length
  el('run').inert=blocked||!qaEnabled()
  for(const id of ids){
   const on=enabled(id),actual=id==='qa'&&qa.active(),running=jobs.running(id),busy=actual||running
   const task=el(id+'-task').value,sw=el(id+'-switch')
   forms.get(id).update(task,blocked||!on||busy)
   if(id==='intelligence'){
    el(id+'-card').querySelector('.radar-panel').hidden=task!=='ai-research-radar'
    if(task!=='ai-research-radar')el(id+'-result').nextElementSibling.hidden=true
   }
   sw.checked=on;sw.disabled=busy
   if(id==='qa')el('qa-open-missions').hidden=!on||blocked
   el(id+'-state').textContent=blocked?'STOP':!on?'Wyłączony':actual?qa.label():running?'W toku':'Gotowy'
   el('road-'+id).textContent=el(id+'-state').textContent
   el(id+'-card').dataset.status=blocked||!on?'off':busy?'busy':'ready'
   el(id+'-tile').dataset.status=el(id+'-card').dataset.status
   el(id+'-task').disabled=el(id+'-start').disabled=blocked||!on||busy
   el(id+'-start').textContent=remote(task)?'Otwórz misję':task==='ai-research-radar'?'Utwórz szkic':Object.hasOwn(titles,task)?'Uruchom skill':'Zleć zadanie'
   el(id+'-stop').disabled=!running
   el(id+'-stop').hidden=actual
   el(id+'-stopqa').hidden=!actual
   el(id+'-stopqa').disabled=!qa.cancellable()
   el(id+'-hint').textContent=busy?'Przed wyłączeniem zakończ zadanie.':remote(task)?'Wybierz dane i zatwierdź wykonanie w QA.':Object.hasOwn(titles,task)?'Wynik pojawi się poniżej. Do historii trafią tylko metadane.':'Odczyt lokalny bez wywołania modelu.'
  }
 }
 for(const id of ids){
  const card=el(id+'-card')
  card.innerHTML=`<div class="am-top"><span class="am-icon">${id==='qa'?'QA':id==='intelligence'?'AI':'SA'}</span><div><h2>${names[id]}</h2><span class="am-status" id="${id}-state"></span></div>
  </div>
  <p>${id==='qa'?'Misje QA, testy i historia przebiegów. Dostęp zgodny z regułami QA.':roadmap.find(item=>item.id===id).goal}</p>
  <label for="${id}-task">Zadanie</label><select id="${id}-task">${profiles[id].map(t=>'<option value="'+t+'">'+tasks[t]+'</option>').join('')}</select>
  <p class="am-hint" id="${id}-hint"></p><div class="am-actions"><button class="primary" id="${id}-start"></button><button class="secondary" id="${id}-stop">Zatrzymaj</button><button class="secondary" id="${id}-stopqa" hidden>Zatrzymaj misję QA</button></div>
  <output id="${id}-result">Brak wyników w tej sesji.</output>
  <ol id="${id}-log" hidden style="display:none"></ol>
  <a href="${id==='qa'?'#history':'#audit'}">${id==='qa'?'Pełna historia QA':'Dziennik ASQO'} →</a>`
  if(id==='intelligence'){card.querySelector('a').remove();runRadar=mountRadar(card)}
  if(id==='qa'){
   card.querySelector('a').remove()
   card.querySelector('.am-top').insertAdjacentHTML('afterend',
    '<div class="qa-links" role="navigation" aria-label="QA Assistant"><a href="#run" id="qa-open-missions">Missions</a><a href="#history">History</a><a href="#maintenance">Maintain</a></div>')
  }
  if(!['qa','intelligence','security'].includes(id))card.querySelector('a').remove()
  forms.set(id,mountSkills(card,id,()=>enabled(id)))
  restore(id)
  el(id+'-switch').onchange=e=>{
   if(jobs.running(id)||(id==='qa'&&qa.active())){e.target.checked=enabled(id);return}
   try{
    localStorage.setItem(key(id)+'.active',e.target.checked?'on':'off')
    remember(id,e.target.checked?'Włączono':'Wyłączono')
   }catch{e.target.checked=enabled(id);el('am-msg').textContent='Zapis niedostępny.'}
   render()
  }
  el(id+'-task').onchange=render
  el(id+'-start').onclick=async()=>{
   const task=el(id+'-task').value
   el('am-msg').textContent=''
   try{
    authorize(id,task,enabled(id),stopped())
    if(id==='qa'&&qa.active()||jobs.running(id))return
    localStorage.setItem(key(id)+'.last',task)
    if(remote(task)){
     if(!qa.select(task))throw Error('Zakończ poprzednią misję.')
     remember(id,'Otwarto · '+tasks[task])
     location.hash='run'
    }else if(Object.hasOwn(titles,task)){
     pending.set(id,forms.get(id).capture())
     try{await jobs.start(id,task,enabled(id))}finally{pending.delete(id)}
    }else await jobs.start(id,task,enabled(id))
   }catch(err){el(id+'-result').textContent=err instanceof SyntaxError?'Sprawdź składnię JSON.':err.message}
  }
  el(id+'-stop').onclick=()=>jobs.stop(id)
  el(id+'-stopqa').onclick=()=>{if(jobs.running('qa'))jobs.stop('qa');else qa.cancel();remember(id,'Wysłano żądanie zatrzymania misji QA')}
 }
 for(const item of roadmap){
  const live=Object.hasOwn(profiles,item.id)
  const info=document.createElement('div')
  info.className='am-info'
  info.innerHTML=`<div class="am-owner">Właściciel · ${item.owner}</div>
   <div class="am-scope">${live?'Zakres':'Brak dostępu · plan'} · ${item.scope}</div>
   <details><summary>Skille · ${item.skills.length}</summary><div>${item.skills.map(skill=>{
    const ref=skillSource(item.id,skill)
    return '<code>'+skill+'</code><small>'+(ref?(ref.pilot?'PILOT · lokalnie':ref.draft?'DRAFT · tylko opis':'Katalog')+'</small><small class="am-repo" title="'+ref.path+'">'+ref.repository:'Planowany')+'</small>'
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
  el(item.id+'-card').append(info)
 }
 let initial='qa'
 try{initial=localStorage.getItem(key('selected'))}catch{}
 selectProfile(initial)
 const sync=()=>{
  if(stopped())for(const id of ids)jobs.stop(id)
  render()
 }
 window.addEventListener('hashchange',sync)
 el('qa-stop-all').addEventListener('click',sync)
 setInterval(sync,500)
 sync()
}
