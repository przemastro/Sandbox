const el=id=>document.getElementById(id)
const header=document.createElement('header')
header.id='desk'
header.innerHTML='<strong>◇ ASQO · RC8.16</strong><small id="profile">Offline</small><button id="cost">Budget …</button><button id="skills">Skills</button><button id="links">Links</button><button id="runs">Runs</button><button id="logs">Audit</button>'
document.body.prepend(header)
header.append(el('qa-safety'))
el('logs').title='Security Audit Log · retained DENY events'
const usage=document.createElement('button')
usage.id='ai-selected-model'
const selectedModel=()=>{
 const radar=el('radar-model')
 const active=location.hash==='#assistants'&&document.querySelector('#intelligence-card:not([hidden]) #intelligence-task')?.value==='ai-research-radar'
 if(radar&&active)return radar.value==='astra'?'Radar · GPT-6.3 Astra':'Radar · Free'
 return 'QA · '+(el('model-id')?.value||'—')
}
const renderModel=()=>{usage.textContent=selectedModel()}
renderModel()
el('model-id')?.addEventListener('change',renderModel)
el('radar-model')?.addEventListener('change',renderModel)
window.addEventListener('hashchange',renderModel)
document.addEventListener('change',e=>{if(e.target.id==='intelligence-task')renderModel()})
if(el('assistants'))new MutationObserver(renderModel).observe(el('assistants'),{subtree:true,attributes:true,attributeFilter:['hidden','aria-pressed']})
usage.title='Models'
usage.onclick=()=>go('models',null,'models-panel')
header.insertBefore(usage,el('cost'))
let total=0
window.addEventListener('qa-usage',({detail})=>{
 total+=detail.total
 usage.title='Models · Last response: '+detail.model+' · '+total+' tok'
 renderModel()
})
const go=(page,tab,target)=>{
 location.hash=page
 if(tab)el('tab-'+tab).click()
 requestAnimationFrame(()=>{
  const item=el(target)
  if(item?.tagName==='DETAILS')item.open=true
  item?.scrollIntoView({block:'start'})
 })
}
el('cost').onclick=()=>go('models',null,'budget-form')
el('skills').onclick=()=>go('sources',null,'repos-panel')
el('links').onclick=()=>go('connections',null,'connections')
el('runs').onclick=()=>go('history',null,'history')
el('logs').onclick=()=>openAudit('DENY')
function refresh(){
 const usage=el('spent-monthly').textContent
 el('cost').textContent='Budget '+(usage||'—')
 el('cost').title='Mission '+el('spent-mission').textContent+' · Today '+el('spent-daily').textContent
 if(!el('budget-monthly').hidden)el('cost').append(el('budget-monthly').cloneNode(false))
 el('cost').querySelector('progress')?.removeAttribute('id')
 el('skills').textContent='Skills '+((el('sr-list').dataset.approved||'—')+' active')
 el('logs').textContent='Denied '+(el('audit-status').dataset.denied??'—')
 el('links').textContent='Adapters'
 el('runs').textContent='Runs '+Object.keys(localStorage).filter(k=>k.startsWith('qa-run-history:')).length
}
const observer=new MutationObserver(refresh)
observer.observe(document.querySelector('main'),{childList:true,subtree:true,attributes:true,attributeFilter:['class','hidden','data-denied','data-approved']})
refresh()
if(globalThis.desktopHost?.connected){
 document.body.classList.add('connected')
 el('profile').textContent=desktopHost.publish?'GitHub write':'Connected mode'
}
const decision=el('audit-decision')
const shortcuts=document.createElement('div')
shortcuts.className='audit-shortcuts'
const syncFilters=()=>{
 for(const b of shortcuts.children)b.setAttribute('aria-pressed',String(b.value===decision.value))
}
function selectDecision(value){
 decision.value=value
 decision.dispatchEvent(new Event('input',{bubbles:true}))
}
function openAudit(value){
 el('audit-area').value=''
 el('audit-search').value=''
 selectDecision(value)
 go('audit',null,'audit-panel')
}
for(const value of ['','ALLOW','DENY','STOP']){
 const b=document.createElement('button')
 b.type='button'
 b.value=value
 b.textContent=value==='DENY'?'Blocked · DENY':value||'All decisions'
 b.onclick=()=>selectDecision(value)
 shortcuts.append(b)
}
decision.addEventListener('input',syncFilters)
syncFilters()
el('audit-list').closest('table').parentElement.before(shortcuts)

import {installAndroid} from './android.js'
installAndroid()
