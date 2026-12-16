const el=id=>document.getElementById(id)
const header=document.createElement('header')
header.id='desk'
header.innerHTML='<strong>◇ QA Assistant 1.0 RC3</strong><small id="profile">Offline</small><button id="cost">Budget …</button><button id="skills">Skills</button><button id="links">Links</button><button id="runs">Runs</button><button id="logs">Audit</button>'
document.body.prepend(header)
header.append(el('qa-safety'))
el('logs').title='Security Audit Log · retained DENY events'
const usage=document.createElement('button')
usage.textContent='AI · —'
usage.title='Last model and reported tokens in this session'
usage.onclick=()=>go('connections','models-panel','models-panel')
header.insertBefore(usage,el('cost'))
let total=0
window.addEventListener('qa-usage',({detail})=>{
 total+=detail.total
 usage.textContent=detail.model+' · '+total+' tok'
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
el('cost').onclick=()=>go('connections','models-panel','budget-form')
el('skills').onclick=()=>go('connections','repos-panel','repos-panel')
el('links').onclick=()=>go('connections','android-card','connections')
el('runs').onclick=()=>go('history',null,'history')
el('logs').onclick=()=>openAudit('DENY')
function refresh(){
 const usage=el('spent-monthly').textContent
 el('cost').textContent='Budget '+(usage||'—')
 el('cost').title='Mission '+el('spent-mission').textContent+' · Today '+el('spent-daily').textContent
 if(!el('budget-monthly').hidden)el('cost').append(el('budget-monthly').cloneNode(false))
 el('cost').querySelector('progress')?.removeAttribute('id')
 el('skills').textContent='Skills '+(el('sr-area').hidden?'· review':(el('sr-list').dataset.approved||'0')+' approved')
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
 b.textContent=value||'All decisions'
 b.onclick=()=>selectDecision(value)
 shortcuts.append(b)
}
decision.addEventListener('input',syncFilters)
syncFilters()
el('audit-list').closest('table').parentElement.before(shortcuts)

const rail=document.querySelector('.desktop-nav')
function shortcut(label,path,action){
 const button=document.createElement('button')
 button.type='button'
 button.innerHTML='<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="'+path+'"/></svg>'
 button.append(label)
 button.onclick=action
 rail.append(button)
}
shortcut('Blocked','M3 12a9 9 0 1 1 18 0 9 9 0 0 1-18 0 M6 18 18 6',()=>openAudit('DENY'))
shortcut('Skills','M3 4h7v7H3z M14 4h7v7h-7z M3 15h7v6H3z M14 15h7v6h-7z',()=>el('skills').click())
shortcut('Models','M12 2 2 8l10 6 10-6z M2 13l10 6 10-6',()=>usage.click())
shortcut('Vault','M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3',()=>go('connections','credentials-panel','credentials-panel'))
