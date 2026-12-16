const el=id=>document.getElementById(id)
const header=document.createElement('header')
header.id='desk'
header.innerHTML='<strong>◇ QA Assistant</strong><small id="profile">Offline</small><button id="cost">Budget …</button><button id="skills">Skills</button><button id="links">Links</button><button id="runs">Runs</button><button id="logs">Audit</button>'
document.body.prepend(header)
header.append(el('qa-safety'))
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
el('logs').onclick=()=>go('history',null,'audit-panel')
function refresh(){
 const usage=el('spent-monthly').textContent
 el('cost').textContent='Budget '+(usage||'—')
 el('cost').title='Mission '+el('spent-mission').textContent+' · Today '+el('spent-daily').textContent
 if(!el('budget-monthly').hidden)el('cost').append(el('budget-monthly').cloneNode(false))
 el('cost').querySelector('progress')?.removeAttribute('id')
 el('skills').textContent='Skills '+(el('sr-area').hidden?'· review':document.querySelectorAll('#sr-list .sr-approved').length+' approved')
 el('links').textContent='Links '+document.querySelectorAll('.adapter-card .status-live').length
 el('runs').textContent='Runs '+Object.keys(localStorage).filter(k=>k.startsWith('qa-run-history:')).length
}
const observer=new MutationObserver(refresh)
observer.observe(document.querySelector('main'),{childList:true,subtree:true,attributes:true,attributeFilter:['class','hidden']})
refresh()
if(globalThis.desktopHost?.connected){
 document.body.classList.add('connected')
 el('profile').textContent='Network enabled'
}
