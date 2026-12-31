import {pinFor,careerSingle} from './skill-pins.js'
import {webStatus} from './web-adapter.js'
import {readConfig,activeSource} from './source-config.js'
import {nativeState} from './source-gate.js'
import {revisionDecision,verifiedRevision} from './quarantine.js'
import {stopState} from './safety-stop.js'
import {marketInput} from './market-sources.js'
import {defensiveInput} from './defensive-sources.js'
import {localInput} from './approved-input.js'

// No feed requests, audit flushing, worker validation, Vault access or model calls.
async function inputState(item,storage){
 const {profile:id,skill}=item
 if(id==='google')return 'not_required' // Draft fields arrive with the request.
 const host=globalThis.desktopHost
 if(!host?.assistantInput)return 'unknown'
 if(skill==='qa-it-report')return 'unknown' // Refresh depends on live public counters.
 const snapshot=await host.assistantInput('local',id,crypto.randomUUID())
 const now=new Date()
 let result
 if(id==='career'||id==='intelligence')result=marketInput(skill,snapshot,{},now)
 else if(id==='privacy'||id==='security'){
  const own=snapshot[skill]??snapshot
  // The execution path may flush and open an audit database. Never do that here.
  if(skill==='audit-log-review'&&!Object.hasOwn(own,'entries')||
     skill==='security-event-monitor'&&!Object.hasOwn(own,'decisions'))return 'unknown'
  result=defensiveInput(skill,snapshot,null,now)
 }else result=localInput(id,skill,snapshot,now,storage)
 if(!result?.data||result.missing)return 'missing_or_invalid'
 return JSON.stringify(result.data).length>100000?'too_large':'available'
}

export async function inspect(item,{jobs,enabled,connected,storage}){
 const {profile:id,mode,repository,skill}=item
 const revision=id==='career'?pinFor(skill)?.revision:item.revision
 const radar=mode==='run_ai_radar'
 const checks={
  connection:connected()?'connected':'disconnected',
  profile:enabled(id,null)===null?'unknown':enabled(id)?'enabled':'disabled',
  emergencyStop:stopState(),
  sessionConsent:'not_required',
  capacity:jobs.running(id)?'busy':'idle',
  modelGate:'not_required'
 }
 if(id==='career')checks.careerRelease=revision===careerSingle?'single':'compatible'
 if(skill==='qa-it-report'){
  checks.webAdapter=checks.webInstallation=checks.lastJustJoin='unknown'
  try{
   const web=await webStatus()
   if(web)Object.assign(checks,{webAdapter:web.enabled?'enabled':'disabled',webInstallation:web.availability,
    lastJustJoin:web.jj})
  }catch{}
 }
 if(radar)checks.input='unknown'
 if(!repository)return {...checks,repository:'not_required',revision:'not_required',approval:mode==='local'?nativeState(skill):'not_required',verification:'not_required',
  input:radar||['audit','denied'].includes(skill)?'unknown':'not_required'}
 const sources=readConfig(null)?.filter(s=>s.name===repository)
 if(sources){
  const repos=sources.filter(s=>s.kind!=='knowledge')
  checks.repository=repos.length?(repos.some(activeSource)?'configured':'inactive'):sources.length?'knowledge_only':'missing'
  if(repos.length)checks.revision=repos.some(s=>s.ref===revision)?'matched':'mismatch'
 }
 checks.approval=revisionDecision(repository+'/'+skill,revision)
 checks.verification=checks.approval==='unknown'?'unknown':verifiedRevision(repository+'/'+skill,revision)?'passed':'required'
 if(checks.verification==='passed'&&checks.connection==='connected'&&checks.profile==='enabled'&&checks.emergencyStop==='clear'&&
    checks.repository==='configured'&&checks.revision==='matched'&&checks.approval==='approved'){
  try{
   const state=await inputState(item,storage)
   if(connected()&&enabled(id)&&stopState()==='clear'&&
      verifiedRevision(repository+'/'+skill,revision)&&revisionDecision(repository+'/'+skill,revision)==='approved'&&
      readConfig().some(s=>activeSource(s)&&s.name===repository&&s.kind!=='knowledge'&&s.ref===revision))checks.input=state
  }catch{checks.input='unknown'}
 }
 return checks
}
