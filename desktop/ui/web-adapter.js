export async function webStatus(change){
 const entries=await globalThis.desktopHost?.adapters?.(change)
 return entries?.find(item=>item.capability==='public-job-counters')
}
export async function webReady(){
 try{
  const item=await webStatus()
  return item?.enabled===true&&item.connected&&item.availability==='ready'
 }catch{return false}
}
export function installWebAdapter(){
 const byId=id=>document.getElementById(id)
 const button=byId('web-toggle'),status=byId('web-status'),detail=byId('web-description')
 let current,version=0
 async function refresh(change){
  const turn=++version
  button.disabled=true
  try{
   const item=await webStatus(change)
   if(turn!==version)return
   if(!item)throw Error()
   current=item
   button.textContent=item.enabled?'Disable':'Enable'
   status.textContent=(item.enabled?'Enabled':'Disabled')+' · '+(item.connected?'Connected':'Offline')
   detail.textContent='Installation: '+item.availability.replaceAll('_',' ')+'. Last check this session · Just Join IT: '+item.jj+' · Pracuj.pl: '+item.pracuj
   button.disabled=false
   if(change&&!item.enabled)window.dispatchEvent(new Event('web-disabled'))
  }catch{
   status.textContent='Unavailable'
   detail.textContent='Could not read or save adapter settings. Reopen Details to refresh.'
  }
 }
 button.onclick=()=>refresh({id:current.id,enabled:!current.enabled})
 byId('tab-browser-card').addEventListener('click',()=>refresh())
 window.addEventListener('hashchange',()=>{if(location.hash==='#connections')refresh()})
 window.addEventListener('web-activity',()=>refresh())
 refresh()
}
