import {validProbe,matchesSample} from './evaluation.js'
import {googleInput} from './google.js'
import {delegation} from './delegation.js'
import {webReady} from './web-adapter.js'
import {selected} from './models.js'
import {inspect} from './assistant-diagnostics.js'
import {roadmap,skillSource} from './assistant-plan.js'
import {pins,careerRevisions} from './skill-pins.js'
import {titles,prepareSkill} from './profile-skills.js'
import {binding,sourceAllowed} from './source-gate.js'
import {collectTask} from './routines.js'
import {stopped,stopState} from './safety-stop.js'
import {qaSummary,auditSummary} from './assistant-core.js'
import {readAuditEntries} from './device-store.js'
import {flushAudit,retained} from './security-audit.js'

const local={summary:'Summarize QA runs',audit:'Summarize security audit',denied:'Count denied actions','activity-reminder':'One local break reminder in 15, 30, 45, 60 or 90 minutes'}
export const catalog=roadmap.flatMap(({id,skills})=>[
 ...skills,...(id==='qa'?['summary']:id==='security'?['audit','denied']:[])
].map(skill=>{
 const base={profile:id,skill,description:local[skill]||titles[skill]||skill}
 if(Object.hasOwn(local,skill))return {...base,mode:'local'}
 if(skill==='ai-research-radar')return {...base,mode:'run_ai_radar',repository:binding(id,skill).repository,revision:binding(id,skill).revision}
 if(!Object.hasOwn(pins,skill))return {...base,mode:'unsupported'}
 return {...base,mode:'approved-input',repository:skillSource(id,skill).repository,revision:pins[skill].revision,...(id==='career'?{supportedRevisions:careerRevisions}:{})}
}))
const intents={
 'agent-evaluation':/^(?:misiek[, ]+)?(?:ocen agenta|uruchom (?:ewaluacje agenta|agent evaluation assistant)|evaluate agent)[.!?]?$/i,
 'agent-workflow':/^(?:misiek[, ]+)?(?:sprawdz kroki agenta|check agent workflow)[.!?]?$/i,
 'agent-regression':/^(?:misiek[, ]+)?(?:sprawdz regresje agenta|check agent regression)[.!?]?$/i,
 'document-fields':/^(?:misiek[, ]+)?(?:pokaz pola dokumentu|list document fields)[.!?]?$/i,
 'document-draft':/^(?:misiek[, ]+)?(?:wypelnij dokument|przygotuj szkic dokumentu|draft document)[.!?]?$/i,
 'qa-it-report':/^(?:misiek[, ]+)?(?:uruchom|odpal|wywolaj)(?: mi)? (?:ai )?career (?:asystent|assistant|assystent)a?[.!?]?$/i,
 'article-review':/^(?:misiek[, ]+)?(?:uruchom recenzenta|(?:sprawdz|zweryfikuj|przeanalizuj|zrecenzuj|stresc) (?:ten )?artykul(?: naukowy)?|run reviewer|review (?:this |the |an )?article)[.!?]?$/i,
 'critical-briefing':/^(?:misiek[, ]+)?(?:(?:(?:przygotuj|zrob) )?krytyczna prasowke|krytyczna prasowka|porownaj artykuly|critical briefing|compare articles)[.!?]?$/i,
 summary:/wynik\w* test|histor\w* test|przebieg\w* test|test results/,
 denied:/odrzucon|zablokowan|odmow/,
 audit:/audyt|dziennik bezpieczen/,
 'activity-reminder':/przerw|odpocz/,
 'energy-balance':/bilans energi|bilans pradu/,
 'cabin-readings':/odczyt\w* .*domk/,
 'cabin-trip-brief':/wyjazd.*domk/,
 'qa-job-monitor':/ofert\w* pracy|ogloszen\w* .*qa/,
 'qa-market-trends':/trend\w* .*rynku pracy|trend\w* (?:na )?rynku qa/,
 'skill-gap-review':/luk\w* (?:w )?(?:kompetenc|umiejetnosc)/,
 'qa-job-fetcher':/(?:filtruj|przefiltruj|wybierz) oferty qa/,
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
for(const entry of catalog)Object.freeze(entry)
Object.freeze(catalog)
export function resolveRequest(request,minutes){
 if(typeof request!=='string'||!request.trim()||request.length>300)return null
 const text=request.trim().replace(/\s+/g,' ').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replaceAll('ł','l')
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

export function profileStatus(id,enabled,jobs,connected=true){
 const stop=stopState()
 return !connected||stop==='unknown'||enabled(id,null)===null?'Unknown':stop==='active'?'STOP':!enabled(id)?'Disabled':jobs.running(id)?'Running':'Ready'
}

export function assistantHandler({jobs,enabled,connected,storage=localStorage,prepare=prepareSkill,collect=collectTask,remind,agentRuntime,stageGoogle}){
 const latest=new Map()
 function allowed(item,meta){
  if(!connected()||stopped()||!enabled(item.profile))return false
  return sourceAllowed(item.profile,item.skill,meta)
 }
 const evaluating=()=>connected()&&!stopped()&&enabled('evaluation')
 async function smoke(profile,skill,abort){
  const item=catalog.find(c=>c.profile===profile&&c.skill===skill)
  if(!item||!validProbe(profile,skill,{revision:item.revision,input:{}})||!evaluating()||!allowed(item)||jobs.running(profile))return 'BLOCKED'
  let verdict='BLOCKED'
  const stop=()=>jobs.stop(profile)
  try{
   abort.throwIfAborted()
   abort.addEventListener('abort',stop,{once:true})
   const result=await jobs.routine(profile,skill,true,async signal=>{
    const guard=()=>!abort.aborted&&!signal.aborted&&evaluating()&&allowed(item)
    const record=await prepare(profile,skill,null,signal,guard)
    if(!guard())throw Error()
    const output=await record.run(record.example,signal)
    if(!guard())throw Error()
    const text=record.skill.output==='text'?output:JSON.stringify(JSON.parse(output))
    verdict=await matchesSample(skill,text)?'PASS':'FAIL'
    return {state:verdict==='PASS'?'completed':'blocked'}
   })
   return verdict==='FAIL'?'FAIL':result.status==='completed'?verdict:result.status.toUpperCase()
  }catch{return 'BLOCKED'}finally{abort.removeEventListener('abort',stop)}
 }
 function permitted(job){
  return (!job.probe||evaluating())&&catalog.includes(job.item)&&latest.get(job.item.profile)===job&&allowed(job.item,job.meta)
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
  if(!record?.skill)throw Error()
  job.meta=record.skill
  if(!guard())throw Error()
  if(job.probe){
   if(job.probe.revision!==record.skill.revision)throw Error('Target revision changed')
   const text=await record.run(job.probe.input,signal)
   if(!guard())throw Error()
   return text
  }
  if(id==='google'&&job.googleDraft){
   const data=googleInput(name,job.googleDraft).data
   delete job.googleDraft
   if(!data)throw Error()
   const draft=JSON.parse(await record.run(data,signal))
   if(!guard()||!stageGoogle)throw Error()
   stageGoogle(name,draft)
   return 'Draft staged in Google Assistant. Review locally. Nothing sent.'
  }
  const result=await collect({id,name,online:name==='qa-it-report',signal,enabled:guard,skill:record})
  if(!guard()||result.state!=='completed')throw Error()
  return result.text
 }
 const readers=Object.fromEntries(roadmap.map(({id})=>[id,async(name,signal)=>{
  const job=latest.get(id)
  if(!job||job.item.profile!==id||job.item.skill!==name||job.status!=='running'||job.claimed)throw Error()
  job.claimed=true
  const text=await execute(job,signal)
  if(!permitted(job)||signal.aborted||typeof text!=='string'||!text.trim())throw Error()
  job.report=text
  return text
 }]))
 const agents=delegation({catalog,jobs,enabled,connected,allowed,prepare,collect,rt:agentRuntime})
 function revoke(skill){
  agents.revoke(skill)
  for(const [id,job] of latest)if(job.item.skill===skill||!permitted(job)){
   latest.delete(id)
   if(job.status==='running')jobs.stop(id)
  }
 }
 async function handle({runId,assistant},reply){
  const deny=()=>reply(runId,'unavailable')
  try{
   if(!assistant||typeof assistant!=='object')return deny()
   if(assistant.agent&&Object.keys(assistant).length===1)return await agents.handle(runId,assistant.agent,reply)
   if(assistant.profiles===true&&Object.keys(assistant).length===1){
    const states=Object.fromEntries(roadmap.map(({id})=>[id,profileStatus(id,enabled,jobs,connected())]))
    states.modelPreferences=Object.fromEntries(roadmap.map(({id})=>[id,selected(id)]))
    return reply(runId,'profiles',states)
   }
   if(Object.hasOwn(assistant,'diagnose')){
    const item=catalog.find(c=>c.skill===assistant.diagnose)
    if(!item||Object.keys(assistant).length!==(assistant.delegation===true?2:1))return deny()
    const checks=await inspect(item,{jobs,enabled,connected,storage})
    if(assistant.delegation===true)Object.assign(checks,await agents.preflight(item))
    return reply(runId,'diagnostic',checks)
   }
   if(assistant.lookup){
    if(Object.keys(assistant).length!==1)return deny()
    const job=[...latest.values()].find(j=>j.id===assistant.lookup)
    if(!job||job.item.skill==='qa-it-report'&&!await webReady()||!permitted(job))return deny()
    return reply(runId,job.status,job.status==='completed'?job.report:undefined)
   }
   if(assistant.shareResult!==true||Object.keys(assistant).some(k=>!['shareResult','skill','minutes','profile','googleDraft','probe'].includes(k)))return deny()
   const command=resolveRequest(assistant.skill,assistant.minutes)
   const item=command&&catalog.find(c=>c.skill===command.skill)
   if(!item||assistant.skill!==item.skill||assistant.profile!==undefined&&assistant.profile!==item.profile||!allowed(item))return deny()
   if(Object.hasOwn(assistant,'probe')&&(!evaluating()||assistant.googleDraft!==undefined||
      !validProbe(item.profile,item.skill,assistant.probe)||assistant.probe.revision!==binding(item.profile,item.skill)?.revision))return deny()
   if(item.skill==='qa-it-report'&&(!await webReady()||!allowed(item)))return deny()
   const id=item.profile
   if(jobs.running(id))return reply(runId,'busy')
   if(assistant.googleDraft!==undefined&&(id!=='google'||!googleInput(item.skill,assistant.googleDraft).data))return deny()
   const job={id:runId,item,probe:assistant.probe,status:'running',minutes:command.minutes,googleDraft:assistant.googleDraft}
   if(await reply(runId,'running')!==true)return
   if(!allowed(item)||jobs.running(id))return
   latest.set(id,job)
   const result=await jobs.start(id,item.skill,true)
   job.status=result.status
   if(job.status!=='completed')delete job.report
  }catch{return deny()}
 }
 async function readiness(id){
  const skills=[]
  for(const item of catalog.filter(i=>i.profile===id)){
   let checks={},authorized=false
   try{
    checks=await inspect(item,{jobs,enabled,connected,storage})
    authorized=allowed(item)
    if(item.mode==='approved-input')Object.assign(checks,await agents.preflight(item))
   }catch{checks={input:'unknown'}}
   skills.push({item,checks,authorized})
  }
  return skills
 }
 return {readers,handle,revoke,readiness,smoke}
}
