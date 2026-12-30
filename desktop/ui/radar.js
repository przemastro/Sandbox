import {sourceAllowed} from './source-gate.js'
import {bundle,revision} from './radar-bundle.js'
import {validate} from './skill-validator.js'
import {invoke} from './runtime.js'
import {missionController,requireRunning,stopped} from './safety-stop.js'
import {skillSource} from './assistant-plan.js'
import {supported,label} from './models.js'
import {radarCap} from './radar-astra.js'

const name='ai-research-radar'
const repo=skillSource('intelligence',name).repository

// Only the desktop bridge can request a public run. A command never provides
// a task, a model, a credential or source text.
export function listenForRadar(host,radar,{enabled,busy,start,assistant}){
 if(typeof host?.onRadarCommand!=='function'||typeof host.radarReply!=='function')return
 let active=null
 const unavailable=()=>!host.connected||!enabled()||stopped()
 host.onRadarCommand(async command=>{
  const runId=command?.runId
  if(typeof runId!=='string'||!/^([a-f0-9]{8}-)([a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(runId)||active===runId)return
  if(command.assistant!==undefined)return assistant?.(command,(...args)=>host.radarReply(...args))
  const reply=async(...args)=>{
   try{return await host.radarReply(runId,...args)}catch{return false}
  }
  if(unavailable())return reply('unavailable')
  if(active||busy())return reply('busy')
  const model=radar.voiceModel
  if(!model)return reply('unavailable')
  active=runId
  try{
   if(await reply('running')!==true)return
   // A local job or a change in permissions may have won the race with IPC.
   if(unavailable())return reply('unavailable')
   if(busy())return reply('busy')
   if(model!==radar.voiceModel)return reply('unavailable')
   const read=radar.capture(model)
   let report
   const job=await start(async signal=>{
    report=await read(signal)
    return report
   })
   if(job.status==='cancelled'||stopped())return reply('cancelled')
   if(job.status==='completed'&&typeof report==='string'&&report.trim())return reply('completed',report)
   return reply('failed')
  }catch{return reply('failed')}
  finally{active=null}
 })
}

export async function makeDraft(rows,signal,execute=invoke){
 if(globalThis.desktopHost&&!sourceAllowed('intelligence',name))throw Error('Radar unavailable in Sources')
 requireRunning()
 signal.throwIfAborted()
 const contract={id:repo+'/'+name,revision,isolated:true,input:'radar-sources',output:'text',version:'0.2.0'}
 const read=async(r,v,path)=>{
  if(r!==repo||v!==revision||!Object.hasOwn(bundle,path))throw Error('Unknown revision')
  return bundle[path]
 }
 const check=await validate(contract,read,(code,data,device,timeout)=>execute(code,data,undefined,AbortSignal.any([signal,timeout])))
 if(check.status!=='PASS')throw Error('Skill validation: '+check.reason)
 signal.throwIfAborted()
 requireRunning()
 const draft=await execute(bundle['skills/'+name+'/run.js'],rows,undefined,signal)
 signal.throwIfAborted()
 requireRunning()
 if(typeof draft!=='string'||!draft.startsWith('AI Radar ·')||draft.length>100000)throw Error('Invalid result.')
 return draft
}

export function mountRadar(card,runRadar){
 const options=document.createElement('div')
 options.className='radar-options'
 options.innerHTML='<span role="status"></span> <a href="#models">Change in Models</a>'
 card.querySelector('output').before(options)
 const current=options.querySelector('span')
 const model=document.getElementById('radar-model'),note=document.getElementById('radar-model-note')
 const cap=radarCap.toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:8})
 function describeModel(){
  note.hidden=model.value==='free'
  if(note.hidden){note.textContent='';current.textContent='Free · No OpenAI API';return}
  const unlocked=document.getElementById('vault-lock')?.hidden===false
  const state=unlocked?'Vault unlocked.':'Unlock Vault to use your saved project key.'
  const cost='OpenAI API billed separately · Local cap $'+cap+' per run'
  current.textContent=label(model.value==='astra'?'gpt-6.3-astra':model.value)+' · '+cost+' · '+(unlocked?'Vault unlocked':'Vault locked')
  note.textContent=cost+'. '+state+
   ' The Hub checks your limits in Models. Only public excerpts and market context go to OpenAI. Selection applies to Codex requests for this session.'
 }
 model.value='free'
 describeModel()
 model.onchange=describeModel
 document.getElementById('app-key')?.addEventListener('vaultchange',describeModel)
 let mode='free'
 return {
  get mode(){return mode},
  get voiceModel(){
   if(model.disabled)return null
   if(model.value==='free')return 'free'
   if((model.value==='astra'||supported(model.value))&&document.getElementById('vault-lock')?.hidden===false&&document.getElementById('budget-form')?.dataset.dirty!=='yes')return model.value
   return null
  },
  update(disabled){
   model.disabled=disabled||!globalThis.desktopHost?.connected
   describeModel()
  },
  capture(selected){
   if(!selected||selected!==this.voiceModel)throw Error('Radar unavailable')
   mode=selected
   return publicRadar(runRadar,selected)
  }
 }
}

// No form or command payload can supply report inputs.
export function publicRadar(runRadar,model){
 if(!['free','astra'].includes(model)&&!supported(model))throw Error('Unknown Radar model')
 return async signal=>{
  const combined=AbortSignal.any([signal,missionController().signal])
  combined.throwIfAborted()
  requireRunning()
  if(!globalThis.desktopHost?.connected)throw Error('Connected mode required')
  const report=model==='astra'?await runRadar(combined,{astra:true}):model==='free'?await runRadar(combined):await runRadar(combined,{paidModel:model})
  combined.throwIfAborted()
  requireRunning()
  if(typeof report!=='string'||!report.trim())throw Error('No usable sources returned.')
  return report
 }
}
