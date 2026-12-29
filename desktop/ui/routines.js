import {pins} from './skill-pins.js'
import {titles,prepareSkill} from './profile-skills.js'
import {roadmap,skillSource} from './assistant-plan.js'
import {authorize} from './assistant-core.js'
import {requireRunning,missionController,stopped} from './safety-stop.js'
import {decideMany,savedApprovals,check} from './quarantine.js'
import {approvedInput,feedsFor,hostInput} from './approved-input.js'

const token=(name)=>pins[name].revision+'/'+pins[name].digest
const key=(id,name)=>'asqo.routine.v1.'+id+'.'+name
const day=86400000
const tasks=roadmap.flatMap(({id,skills})=>skills.filter(n=>id!=='health'&&Object.hasOwn(pins,n)).map(name=>({id,name})))
function read(storage,id,name){
 try{
  const x=JSON.parse(storage.getItem(key(id,name)))
  return x&&x.token===token(name)&&typeof x.online==='boolean'&&Number.isFinite(x.next)?x:null
 }catch{return null}
}
function valid(id,name){
 if(!tasks.some(t=>t.id===id&&t.name===name))throw Error('Unsupported task')
}
export function schedule(storage,id,name,online){
 valid(id,name)
 if(online&&!feedsFor(id,name).length)throw Error('No online source available')
 const item={token:token(name),online,next:0}
 storage.setItem(key(id,name),JSON.stringify(item))
 return item
}
export function due(storage,now,enabled,busy,halted){
 if(halted())return []
 const selected=new Set()
 const result=[]
 for(const {id,name} of tasks){
  const row=read(storage,id,name)
  if(row&&row.next<=now&&!selected.has(id)&&enabled(id)&&!busy(id)){
   result.push({id,name,...row})
   selected.add(id)
  }
 }
 return result
}
export async function collectTask({id,name,online,signal,enabled,skill,readInput=approvedInput,verify=check}){
 valid(id,name)
 const guard=()=>{
  signal.throwIfAborted()
  requireRunning()
  authorize(id,name,enabled(),false)
  if(skill.skill.id!==skillSource(id,name).repository+'/'+name||skill.skill.revision!==pins[name].revision)throw Error('The skill version has changed')
  verify([skill.skill])
 }
 guard()
 const result=await readInput(id,name,online,signal)
 guard()
 if(result.missing)return {state:'blocked',text:result.missing}
 if(!result.data||JSON.stringify(result.data).length>100000)throw Error('No valid data')
 const output=await skill.run(result.data,signal)
 guard()
 return {state:'completed',text:[result.warning,output].filter(Boolean).join('\n')}
}

// Previously saved schedules can contain localised status labels.
function routineStatus(status){
 if(!status)return ''
 return (status==='Ready'||status==='Gotowe'?'Ready':'Missing data or access')+' · '
}

function add(root,tag,text='',cls=''){
 const e=document.createElement(tag);e.textContent=text
 if(cls)e.className=cls
 if(tag==='button')e.type='button'
 root.append(e);return e
}
const sourceLabels={jobs:'Remotive · QA (up to 50 jobs)',news:'OpenAI RSS',papers:'arXiv cs.AI',market:'FRED NASDAQCOM'}
export function installRoutines(root,{enabled,jobs,qaBusy,storage=localStorage}){
 const box=document.createElement('details')
 box.className='am-routines'
 root.querySelector('.am-overview').after(box)
 const title=add(box,'summary')
 add(box,'div','Once approved, the Hub checks sources daily while the app is open. It retries after an hour if a check fails or data is missing. Disabling a profile pauses its tasks. Results are available only in this session.','am-hint')
 const records=add(box,'div'),hint=add(box,'div')
 hint.setAttribute('role','status')
 const cache=new Map(),reports=new Map(),loading=new Map()
 const cards={}
 let active=0,unread=0
 function count(){
  title.textContent='Automations · '+active+' active'+(unread?' · '+unread+(unread===1?' new report':' new reports'):'')
 }
 box.ontoggle=()=>{if(box.open){unread=0;count()}}
 function list(){
  records.replaceChildren()
  active=0
  for(const {id,name} of tasks){
   const row=read(storage,id,name)
   if(!row)continue
   active++
   const line=add(records,'div','','am-routine')
   add(line,'strong',titles[name])
   add(line,'small',(!enabled(id)?'Paused':!row.next?'Queued':routineStatus(row.status)+'Next check · '+new Date(row.next).toLocaleString('en-GB')))
   const again=add(line,'button','Check now','secondary')
   const stop=add(line,'button','Revoke approval','secondary')
   again.onclick=()=>{
    if(stopped()||!enabled(id)||jobs.running(id))return
    const item=read(storage,id,name)
    if(item){schedule(storage,id,name,item.online);tick()}
   }
   stop.onclick=()=>{
    storage.removeItem(key(id,name))
    if(loading.get(id)===name)jobs.stop(id)
    cache.delete(name);reports.delete(name);list()
   }
   if(reports.has(name)){
    const d=add(line,'details')
    const result=reports.get(name)
    add(d,'summary',(result.text.includes('URGENT')?'Urgent · ':'')+'Show results')
    add(d,'pre',result.text)
    if(name==='cabin-trip-brief'&&result.state==='completed'){
     const dl=add(d,'button','Save offline report','secondary')
     dl.onclick=()=>{
      const a=document.createElement('a')
      a.href=URL.createObjectURL(new Blob([result.text],{type:'text/plain;charset=utf-8'}))
      a.download='trip-brief.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
     }
    }
   }
  }
  count()
 }
 function still(id,name,item){
  const row=read(storage,id,name)
  return enabled(id)&&!stopped()&&row?.token===item.token&&row.online===item.online
 }
 async function start(item){
  const {id,name,online}=item
  loading.set(id,name)
  let result
  try{
   const job=await jobs.routine(id,name,enabled(id),async signal=>{
    const allowed=()=>still(id,name,item)
    try{
     if(!allowed())throw Error()
     const record=cache.get(name)??await prepareSkill(id,name,null,signal,()=>enabled(id))
     if(!savedApprovals([record.skill]).length||!allowed())throw Error()
     cache.set(name,record)
     result=await collectTask({id,name,online,signal,enabled:allowed,skill:record})
     return result
    }catch{
     result={state:'blocked',text:'The analysis did not run. Check Vault access, approval for this version and the source format.'}
     return result
    }
   })
   if(!still(id,name,item))return
   if(job.status==='cancelled')return storage.removeItem(key(id,name))
   if(result){
    if(reports.get(name)?.text!==result.text&&!box.open)unread++
    reports.set(name,result)
    storage.setItem(key(id,name),JSON.stringify({token:item.token,online,next:Date.now()+(result.state==='completed'?day:3600000),status:result.state==='completed'?'Ready':'Missing data or access'}))
    if(result.text.includes('URGENT'))hint.textContent='Urgent report · '+titles[name]
   }
  }catch{hint.textContent='Task temporarily unavailable.'}
  finally{loading.delete(id);list()}
 }
 let lastState=''
 const tick=()=>{
  const state=[stopped(),...roadmap.map(x=>enabled(x.id))].join()
  if(lastState!==state){lastState=state;list()}
  for(const item of due(storage,Date.now(),enabled,id=>loading.has(id)||jobs.running(id)||(id==='qa'&&qaBusy()),stopped)){
   if(!globalThis.desktopHost?.connected&&!cache.has(item.name))continue
   void start(item)
  }
 }
 for(const {id,skills} of roadmap){
  if(id==='health')continue
  const card=document.getElementById(id+'-card')
  const panel=document.createElement('details')
  panel.className='am-routines'
  card.querySelector('.am-top').after(panel)
  add(panel,'summary','Automate analysis')
  const selectable=skills.filter(name=>Object.hasOwn(pins,name))
  const options=add(panel,'select')
  options.setAttribute('aria-label','Automated analysis')
  for(const name of selectable)add(options,'option',titles[name]).value=name
  const note=add(panel,'div')
  const remote=add(panel,'label')
  const useOnline=add(remote,'input');useOnline.type='checkbox'
  const source=add(remote,'span')
  const row=add(panel,'div','','am-actions')
  const propose=add(row,'button','Prepare for approval','secondary')
  const show=add(row,'button','Show source location','secondary')
  const msg=add(panel,'div')
  msg.setAttribute('role','status')
  const preview=add(panel,'details')
  add(preview,'summary','Review version and code')
  const code=add(preview,'pre')
  const actions=add(panel,'div','','am-actions')
  const yes=add(actions,'button','Approve','primary')
  const no=add(actions,'button','Reject','secondary')
  let controller,record
  const reset=()=>{
   controller?.abort();controller=record=null
   actions.hidden=preview.hidden=true;msg.textContent=code.textContent=''
   propose.disabled=false
   const feeds=feedsFor(id,options.value)
   remote.hidden=!feeds.length
   source.textContent=' Also fetch data from '+feeds.map(x=>sourceLabels[x]).join(', ')
   note.textContent='Local source · approved-inputs/'+id+'.json. '+(id==='security'?'Reviews may use the ASQO log. ':id==='qa'?'Stability analysis may read the QA history. ':'')+'Nothing is published or changed externally. In Connected mode, the Hub uses Vault to fetch reviewed code from GitHub.'
  }
  show.onclick=async()=>{try{msg.textContent=await hostInput('folder',id,missionController().signal)}catch{msg.textContent='The desktop app is required.'}}
  options.onchange=()=>{useOnline.checked=false;reset()}
  useOnline.onchange=reset
  no.onclick=()=>{reset();msg.textContent='Proposal rejected. Existing approvals are unchanged.'}
  propose.onclick=async()=>{
   reset()
   const name=options.value
   if(!enabled(id)||stopped()){msg.textContent='Enable the profile and check the Hub status.';return}
   const c=controller=missionController()
   propose.disabled=true
   msg.textContent='Checking the code and running a test with synthetic data…'
   try{
    const loaded=await prepareSkill(id,name,null,AbortSignal.any([c.signal,AbortSignal.timeout(35000)]),()=>enabled(id))
    if(controller!==c||c.signal.aborted)return
    record=loaded;code.textContent=record.review
    preview.hidden=actions.hidden=false
    msg.textContent='Test passed · '+name+' @ '+record.skill.revision.slice(0,8)+' · Approval starts daily checks for these sources.'
   }catch{if(controller===c)msg.textContent='Could not verify the skill. Check Connected mode, the skill version and Vault access.'}
   finally{if(controller===c)propose.disabled=false}
  }
  yes.onclick=()=>{
   const name=options.value
   try{
    requireRunning()
    if(!record||!enabled(id)||record.skill.revision!==pins[name].revision||record.skill.id!==skillSource(id,name).repository+'/'+name||jobs.running(id))throw Error()
    decideMany([record.skill],'approved')
    schedule(storage,id,name,useOnline.checked)
    cache.set(name,record)
    reset();msg.textContent='Approved. Find your reports under Automations.'
    list();tick()
   }catch{msg.textContent='Approval unavailable. Check the profile, active tasks and Hub status.'}
  }
  reset()
  cards[id]=()=>{if(!enabled(id)||stopped())reset()}
 }
 window.addEventListener('skill-decisions-changed',()=>{
  for(const [name,rec] of cache)if(!savedApprovals([rec.skill]).length){
   const id=tasks.find(t=>t.name===name).id
   storage.removeItem(key(id,name));cache.delete(name);reports.delete(name)
   if(loading.get(id)===name)jobs.stop(id)
  }
  list()
 })
 list()
 const sync=()=>{for(const guard of Object.values(cards))guard();tick()}
 setInterval(sync,15000)
 sync()
 return sync
}
