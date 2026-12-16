import {showMap,exportMapPDF} from './application-map.js'
const archive='qa-desktop-maps-v1'
function savedMaps(){
 const list=JSON.parse(localStorage.getItem(archive)||'[]')
 if(!Array.isArray(list))throw Error('Invalid map archive')
 return list
}
function exportJSON(run){
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob([JSON.stringify(run,null,2)],{type:'application/json'}))
 link.download='QA-map-'+run.packageName+'-'+run.runId+'.json'
 link.click()
 setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
import {missionController,stopped,withPhone} from './safety-stop.js'

export function localMap(target,redraw,open,decide,resolveInspector){
 let path=[],steps=[],calls=[],pending=false,error='',finished=false,controller,id,detail
 let pin,ref,report,notice=""
 const limit=20
 function reset(){
  controller?.abort()
  path=[];steps=[];calls=[];error='';finished=false;detail=null;id=null;pin=ref=report=null;notice=""
 }
 target.addEventListener('change',()=>{reset();redraw()})
 function remember(result){
  if(!result.id)throw Error('Screen '+result.screen+' · unlock the phone and retry')
  const ids=new Set(path.map(row=>row.id))
  ids.add(result.id)
  path.push({id:result.id,nodes:result.nodes,controls:result.controls,view:[...ids].indexOf(result.id)+1})
 }
 async function start(){
  const serial=target.dataset.serial,pkg=target.value
  if(pending||finished||!serial||!pkg||stopped())return
  pending=true;error='';detail=null
  id??=crypto.randomUUID()
  controller=missionController()
  const {signal}=controller
  signal.addEventListener('abort',()=>{void desktopHost.android('cancelMove').catch(()=>{})},{once:true})
  function check(){
   signal.throwIfAborted()
   if(serial!==target.dataset.serial||pkg!==target.value)throw Error('Target changed')
  }
  redraw()
  try{
   await withPhone(async()=>{
    check()
    if(!path.length){
     const first=await desktopHost.android('launch',serial,pkg)
     check();remember(first);redraw()
    }
    if(!desktopHost.connected)throw Error('Model offline · restart with npm run connected')
    const {meta,guard,execute}=await resolveInspector()
    check();guard(id)
    const key=JSON.stringify([meta.repo,meta.name,meta.revision])
    if(pin&&key!==pin)throw Error('App Inspector revision changed · reset mission')
    pin=key
    ref=meta.repo+'/'+meta.name+' v'+meta.version+' @'+meta.revision.slice(0,10)
    redraw()
    if(!confirm(ref+'\nMap '+pkg+' on '+serial+'? OpenAI will receive visible navigation labels and action history. Allow up to '+(limit-steps.length)+' automatic taps, scrolls or back actions. Use a test account.'))throw Error('Permission declined')
    let firstRead=true
    async function explore(){
    while(steps.length<limit){
     check()
     let view
     try{view=await desktopHost.android('observe',serial,pkg)}
     catch(e){
      if(!firstRead||!e.message.includes('Open the selected app on the phone and retry'))throw e
      check();guard(id)
      const restored=await desktopHost.android('launch',serial,pkg)
      check();guard(id)
      if(!restored.id)throw Error('Unlock device and resume')
      view=await desktopHost.android('observe',serial,pkg)
     }
     firstRead=false
     check()
     if(!view.token)throw Error('Unlock device and resume')
     if(path.length<=steps.length||path.at(-1).id!==view.id)remember(view)
     path.at(-1).labels=view.choices.map(c=>c.label)
     redraw();guard(id)
     const action=await decide({choices:view.choices,scroll:view.scroll,previous:structuredClone(steps)},calls,AbortSignal.any([signal,AbortSignal.timeout(70000)]),id,meta)
     check()
     guard(id)
     if(action==='stop')return
     const choice=view.choices.find(c=>action==='tap '+c.id)
     if(!choice&&!(action==='scroll'&&view.scroll)&&!(action==='back'&&steps.length))throw Error('Invalid model action')
     const result=await desktopHost.android('move',serial,pkg,{action,token:view.token})
     check()
     if(!result.ok)throw Error('Device unavailable')
     steps.push({screen:path.length,view:path.at(-1).view,action,label:choice?.label})
     await new Promise(resolve=>setTimeout(resolve,650))
    }
    check()
    const last=await desktopHost.android('capture',serial,pkg)
    check();remember(last)
    }
    let used=false,complete=false
    const output=await execute(pkg,async(op,arg)=>{
     check();guard(id)
     if(used||op!=='explore'||arg!==pkg)throw Error('Unexpected inspector request')
     used=true
     await explore()
     check();guard(id);complete=true
     return {packageName:pkg,runId:id,status:'completed',steps:structuredClone(steps),
      screens:path.map((r,i)=>({screenNumber:i+1,window:pkg,nodes:(r.labels||[]).map(text=>({text}))}))}
    },signal)
    check();guard(id)
    if(!complete||output?.packageName!==pkg||output.runId!==id||!Array.isArray(output.screens)||output.screens.length!==path.length)throw Error('Invalid inspector map')
    report={runId:id,packageName:pkg,completedAt:new Date().toISOString(),skill:ref,revision:meta.revision,
     status:steps.length===limit?'Action limit reached':'Model stopped',steps:structuredClone(steps),
     screens:path.map((r,i)=>({screenNumber:i+1,view:r.view,window:'View '+r.view,controls:r.controls,
      labels:(output.screens[i]?.labels||r.labels||[]).filter(x=>typeof x==='string')}))}
    finished=true;detail=3
   })
  }catch(e){if(id)error=signal.aborted?'Paused by operator':e.message;controller?.abort()}
  finally{controller=null;pending=false;redraw()}
 }
 function render(root){
  const selected=!!(target.value&&target.dataset.serial)
  const stage=!selected?0:!path.length?1:!finished?2:3
  const grid=make(root,'div','','wf-grid')
  const track=make(grid,'div','','wf-track')
  const panel=make(grid,'section','','panel wf-detail')
  function make(parent,tag,text,cls=''){
   const el=document.createElement(tag)
   el.textContent=text;el.className=cls;parent.append(el);return el
  }
  const titles=['Connect device','Open application','Explore application','Application map']
  const notes=[target.dataset.serial||'Choose an Android device',target.value||'Choose a package',(ref||'App Inspector')+' · '+(calls.at(-1)?.model||'Model')+' · '+steps.length+'/'+limit+' actions',new Set(path.map(r=>r.id)).size+' distinct views · '+path.length+' observations']
  titles.forEach((name,i)=>{
   const status=i<stage||finished?'Done':i>stage?'Waiting':error?'Paused':pending?'Running':selected?'Ready':'Required'
   const b=make(track,'button','','wf-card '+(status==='Done'?'done':status==='Paused'?'blocked':''))
   b.setAttribute('aria-current',String(i===(detail??stage)))
   make(b,'span',status==='Done'?'✓':'0'+(i+1),'wf-num')
   make(b,'span',name,'wf-title')
   make(b,'span',status,'wf-state')
   make(b,'span',notes[i],'wf-io')
   b.onclick=()=>{detail=i;redraw()}
  })
  const index=detail??stage
  make(panel,'h2',titles[index])
  make(panel,'p',notes[index])
  make(panel,'p',error|| (finished?steps.length===limit?'Action limit reached':'Model stopped exploration':pending?'Running · '+titles[stage]:selected?'Start opens the app. The model chooses every move.':'Select a device and app in Adapters')).setAttribute('role','status')
  const actions=make(panel,'div','','wf-actions')
  function button(label,fn,disabled=false){
   const b=make(actions,'button',label)
   b.disabled=disabled;b.onclick=fn
  }
  function review(row,container){
   const add=(name,fn)=>{const b=make(container,'button',name,'secondary');b.onclick=fn}
   add('View map',()=>showMap(row))
   add('Export PDF',e=>exportMapPDF(row,e.currentTarget))
   add('Export JSON',()=>exportJSON(row))
  }
  let saved=[]
  try{saved=savedMaps()}catch{notice='Local archive unavailable'}
  if(finished&&index===3){
   button('Save map',()=>{
    try{
     const rows=savedMaps()
     if(!rows.some(r=>r.runId===id))localStorage.setItem(archive,JSON.stringify([report,...rows]))
     notice='Map saved locally'
    }catch{notice='Cannot save locally. Export JSON to keep this map.'}
    redraw()
   },saved.some(r=>r.runId===id))
   review(report,actions)
   make(panel,'small','Local maps include navigation labels and actions. No screenshots.')
  }
  if(notice)make(panel,'p',notice).setAttribute('role','status')
  if(pending)button('Pause',()=>controller.abort())
  else{
   if(selected&&!finished)button(path.length?'Resume':'Start',start,stopped())
   button(selected?'Change target':'Open Android adapter',open)
   if(path.length||error)button('Reset',()=>{reset();redraw()})
  }
  if(!pending&&saved.length){
   const library=make(panel,'details','')
   make(library,'summary','Saved maps · '+saved.length)
   for(const row of saved){
    const box=make(library,'article','','panel')
    make(box,'strong',row.packageName)
    make(box,'p',new Date(row.completedAt).toLocaleString()+' · '+row.screens.length+' observations · '+row.status)
    const tools=make(box,'div','','wf-actions')
    review(row,tools)
    make(tools,'button','Delete','secondary').onclick=()=>{
     if(!confirm('Delete this local map for '+row.packageName+'?'))return
     try{localStorage.setItem(archive,JSON.stringify(savedMaps().filter(r=>r.runId!==row.runId)));notice='Local map deleted'}
     catch{notice='Cannot delete map'}
     redraw()
    }
   }
  }
  if(path.length){
   make(panel,'h3',notes[3])
   const list=make(panel,'ol','')
   for(const [i,r] of path.entries())make(list,'li','View '+r.view+' · '+r.nodes+' nodes · '+r.controls+' controls'+(report?.screens[i]?.labels?.length?' · '+report.screens[i].labels.join(', '):'')+(steps[i]?' → '+(steps[i].label||steps[i].action):''))
  }
 }
 render.running=()=>pending
 return render
}
