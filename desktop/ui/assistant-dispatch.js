import {roadmap,skillSource} from './assistant-plan.js'
import {pins} from './skill-pins.js'
import {titles,prepareSkill} from './profile-skills.js'
import {readConfig} from './source-config.js'
import {collectTask} from './routines.js'
import {approvedRevision,savedApprovals} from './quarantine.js'
import {stopped} from './safety-stop.js'
import {qaSummary,auditSummary} from './assistant-core.js'
import {readAuditEntries} from './device-store.js'
import {flushAudit,retained} from './security-audit.js'

const local={summary:'Summarize QA runs',audit:'Summarize security audit',denied:'Count denied actions','activity-reminder':'One local break reminder in 15, 30, 45, 60 or 90 minutes'}
export const catalog=roadmap.flatMap(({id,skills})=>[
 ...skills,...(id==='qa'?['summary']:id==='security'?['audit','denied']:[])
].map(skill=>{
 const base={profile:id,skill,description:local[skill]||titles[skill]||skill}
 if(Object.hasOwn(local,skill))return {...base,mode:'local'}
 if(skill==='ai-research-radar')return {...base,mode:'run_ai_radar'}
 if(!Object.hasOwn(pins,skill))return {...base,mode:'unsupported'}
 return {...base,mode:'approved-input',repository:skillSource(id,skill).repository,revision:pins[skill].revision}
}))
const intents={
 summary:/wynik\w* test|histor\w* test|przebieg\w* test|test results/,
 denied:/odrzucon|zablokowan|odmow/,
 audit:/audyt|dziennik bezpieczen/,
 'activity-reminder':/przerw|odpocz/,
 'energy-balance':/bilans energi|bilans pradu/,
 'cabin-readings':/odczyt\w* .*domk/,
 'cabin-trip-brief':/wyjazd.*domk/,
 'qa-job-monitor':/ofert\w* pracy|ogloszen\w* .*qa/,
 'cv-job-match':/\bcv\b/,
 'skill-duplicate-detector':/duplikat|powtarzajac.*skill/,
 'project-review':/kryteri\w* akceptacji/,
 'permission-review':/uprawnien\w* aplikac/,
 'footprint-review':/slad cyfrow|cyfrow\w* slad/,
 'flaky-test-analyzer':/niestabiln\w* test|flaky/,
 'market-brief':/kurs\w* zamkniecia|notowan\w* nasdaq/,
 'research-monitor':/przeglad badan/,
 'ai-news-collector':/wiadomosci .*ai|nowosci .*ai/
}
export function resolveRequest(request,minutes){
 if(typeof request!=='string'||!request.trim()||request.length>300)return null
 const text=request.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replaceAll('ł','l')
 if(/\b(nie|not|cancel|anuluj|usun|wykonaj kod|radar|stop)\b/.test(text))return null
 const exact=catalog.find(c=>c.skill===request)
 const matches=exact?[exact]:catalog.filter(c=>intents[c.skill]?.test(text))
 if(matches.length!==1)return null
 const {skill,mode}=matches[0]
 if(!['local','approved-input'].includes(mode))return null
 if(skill!=='activity-reminder')return minutes===undefined?{skill}:null
 if(!exact){
  const time=text.match(/\bza (\d+) min/)
  if(!time||minutes!==undefined||text.match(/\d+/g)?.length!==1)return null
  minutes=Number(time[1])
 }
 return [15,30,45,60,90].includes(minutes)?{skill,minutes}:null
}

export function assistantHandler({jobs,enabled,shared,connected,storage=localStorage,prepare=prepareSkill,collect=collectTask,remind}){
 const latest=new Map()
 function allowed(item){
  if(!connected()||stopped()||!enabled(item.profile)||!shared(item.profile))return false
  if(!item.repository)return true
  return approvedRevision(item.repository+'/'+item.skill,item.revision)&&readConfig().some(s=>s.kind!=='knowledge'&&s.name===item.repository&&s.ref===item.revision)
 }
 function permitted(job){
  return latest.get(job.item.profile)===job&&allowed(job.item)&&(!job.meta||savedApprovals([job.meta]).length===1)
 }
 async function execute(job,signal){
  const {item,minutes}=job,{profile:id,skill:name}=item
  const guard=()=>!signal.aborted&&permitted(job)
  if(!guard())throw Error()
  if(name==='summary')return qaSummary(storage)
  if(name==='audit'||name==='denied'){
   await flushAudit()
   const rows=retained(await readAuditEntries())
   if(!guard())throw Error()
   return auditSummary(rows,name)
  }
  if(name==='activity-reminder')return remind(minutes,signal,guard)
  const record=await prepare(id,name,null,signal,guard)
  job.meta=record.skill
  if(!guard())throw Error()
  const result=await collect({id,name,online:false,signal,enabled:guard,skill:record})
  if(!guard()||result.state!=='completed')throw Error()
  return result.text
 }
 const readers=Object.fromEntries(roadmap.map(({id})=>[id,async(name,signal)=>{
  const job=latest.get(id)
  if(!job||job.item.skill!==name)throw Error()
  const text=await execute(job,signal)
  if(!permitted(job)||signal.aborted||typeof text!=='string'||!text.trim())throw Error()
  job.report=text
  return text
 }]))
 function revoke(){
  for(const [id,job] of latest)if(!permitted(job)){
   latest.delete(id)
   if(job.status==='running')jobs.stop(id)
  }
 }
 async function handle({runId,assistant},reply){
  const deny=()=>reply(runId,'unavailable')
  try{
   if(assistant.lookup){
    const job=[...latest.values()].find(j=>j.id===assistant.lookup)
    if(!job||!permitted(job))return deny()
    return reply(runId,job.status,job.status==='completed'?job.report:undefined)
   }
   const command=resolveRequest(assistant.skill,assistant.minutes)
   const item=command&&catalog.find(c=>c.skill===command.skill)
   if(!item||assistant.skill!==item.skill||!allowed(item))return deny()
   const id=item.profile
   if(jobs.running(id))return reply(runId,'busy')
   const job={id:runId,item,status:'running',minutes:command.minutes}
   if(await reply(runId,'running')!==true)return
   if(!allowed(item)||jobs.running(id))return
   latest.set(id,job)
   const result=await jobs.start(id,item.skill,true)
   job.status=result.status
   if(job.status!=='completed')delete job.report
  }catch{return deny()}
 }
 return {readers,handle,revoke}
}
