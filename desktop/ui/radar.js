import {sourceAllowed} from './source-gate.js'
import {bundle,revision} from './radar-bundle.js'
import {validate} from './skill-validator.js'
import {invoke} from './runtime.js'
import {missionController,requireRunning,stopped} from './safety-stop.js'
import {skillSource} from './assistant-plan.js'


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

export function mountRadar(runRadar){
 let disabled=true
 return {
  get voiceModel(){return disabled||!globalThis.desktopHost?.connected?null:'free'},
  update(value){disabled=value},
  capture(mode){
   if(mode!=='free'||this.voiceModel!==mode)throw Error('Radar unavailable')
   return publicRadar(runRadar,mode)
  }
 }
}

export function publicRadar(runRadar,mode){
 if(mode!=='free')throw Error('Only local source collection is supported')
 return async signal=>{
  const combined=AbortSignal.any([signal,missionController().signal])
  combined.throwIfAborted()
  requireRunning()
  if(!globalThis.desktopHost?.connected)throw Error('Connected mode required')
  const report=await runRadar(combined)
  combined.throwIfAborted()
  requireRunning()
  if(typeof report!=='string'||!report.trim())throw Error('No usable sources returned.')
  return report
 }
}
