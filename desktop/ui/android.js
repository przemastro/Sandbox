import {requireRunning} from './safety-stop.js'
export function installAndroid(){
 const el=id=>document.getElementById(id), make=t=>document.createElement(t)
 const rows=el('adb-rows'), refresh=el('adb-refresh'), status=el('adb-status'), path=el('adb-path')
 const target=el('android-native-app'), label=make('small')
 label.id='adb-selection'
 el('cost').before(label)
 let detail,active
 function select(serial='',pkg=''){
  target.replaceChildren()
  if(pkg)target.add(new Option(pkg,pkg))
  target.dataset.serial=serial
  label.title=label.textContent=pkg?serial+' · '+pkg:''
  target.dispatchEvent(new Event('change'))
 }
 async function check(op,serial){
  requireRunning()
  if(!globalThis.desktopHost?.android)throw Error('Desktop adapter unavailable')
  const result=await desktopHost.android(op,serial)
  requireRunning()
  return result
 }
 async function expand(row,d){
  if(refresh.disabled)return
  detail?.remove()
  if(active===row){active=null;return}
  active=row
  detail=make('tr')
  row.after(detail)
  const cell=detail.insertCell()
  cell.colSpan=7
  cell.textContent='Checking screen and UI Automator…'
  refresh.disabled=true
  try{
   const {screen,apps,nodes}=await check('inspect',d.serial)
   cell.textContent=screen+' · '+(nodes?'UI Automator · '+nodes+' nodes · Ready for inspection':screen==='Unlocked'?'UI hierarchy unavailable':'Check screen and unlock device before retrying')
   cell.className=nodes?'ok':'warn'
   if(!nodes||!apps.length)return
   const filter=make('input'), list=make('select'), button=make('button')
   filter.placeholder='Filter packages'
   list.setAttribute('aria-label','Installed package')
   filter.oninput=()=>{
    list.replaceChildren(...apps.filter(p=>p.toLowerCase().includes(filter.value.toLowerCase())).map(p=>new Option(p,p)))
    button.disabled=!list.value
   }
   filter.oninput()
   button.textContent='Select'
   button.onclick=()=>{requireRunning();select(d.serial,list.value)}
   cell.append(make('br'),filter,list,button)
  }catch(e){cell.textContent=e.message}
  finally{refresh.disabled=false}
 }
 refresh.onclick=async()=>{
  if(refresh.disabled)return
  refresh.disabled=true
  rows.replaceChildren()
  active=null
  const summary=el('android-summary')
  summary.textContent='Checking…'
  status.textContent='Finding ADB…'
  path.textContent=''
  try{
   const result=await check('list')
   if(target.value&&!result.rows.some(d=>d.state==="device"&&d.serial===target.dataset.serial))select()
   status.textContent=result.version+' · '+(result.rows.length?result.rows.length+' detected':'No devices · connect USB or start emulator')
   const count=result.rows.filter(d=>d.state==='device').length
   summary.textContent=count?count+' authorized':result.rows.length?'Check device':'No devices'
   path.textContent=result.path
   for(const d of result.rows){
    const row=rows.insertRow(), online=d.state==='device'
    for(const val of [d.model,d.serial,d.type,d.release||'—',d.link])row.insertCell().textContent=val
    const state=row.insertCell(), action=row.insertCell()
    state.className=online?'ok':'warn'
    state.textContent=online?'Authorized':d.state
    if(online){
     const btn=make('button')
     btn.textContent='Inspect'
     action.append(btn)
     row.onclick=()=>expand(row,d)
    }else action.textContent=d.state==='unauthorized'?'Allow debugging on device':'Reconnect and refresh'
   }
  }catch(e){summary.textContent='Check ADB';status.textContent=e.message}
  finally{refresh.disabled=false}
 }
 const page=el('connections')
 let visible=false; const scan=()=>{const next=!page.hidden; if(next&&!visible&&!target.value)refresh.onclick();visible=next}
 const obs=new MutationObserver(scan)
 for(const node of [page,el('android-card')])obs.observe(node,{attributeFilter:['hidden']})
 scan()
}
