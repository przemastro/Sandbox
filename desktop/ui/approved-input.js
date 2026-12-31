import {googleInput} from './google.js'
import {reviewerInput} from './reviewer-input.js'
import {marketInput} from './market-sources.js'
import {defensiveInput} from './defensive-sources.js'
import {readAuditEntries} from './device-store.js'
import {flushAudit,retained} from './security-audit.js'
import {requireRunning} from './safety-stop.js'
import {roadmap} from './assistant-plan.js'
import {reviewedOutputs} from './skill-checks.js'

export const feedsFor=(id,name)=>{
 if(id==='career'&&name==='qa-it-report')return ['Just Join IT']
 if(id==='career')return ['jobs']
 if(id!=='intelligence')return []
 return ['market-brief','market-monitor'].includes(name)?['market']:name==='research-monitor'?['papers']:['news','papers']
}
export async function hostInput(op,id,signal){
 const host=globalThis.desktopHost
 requireRunning()
 signal.throwIfAborted()
 if(!host?.assistantInput)throw Error('Desktop input adapter unavailable')
 const key=crypto.randomUUID()
 const cancel=()=>{void host.assistantInput('cancel','',key).catch(()=>{})}
 signal.addEventListener('abort',cancel,{once:true})
 try{
  const data=await host.assistantInput(op,id,key)
  signal.throwIfAborted()
  requireRunning()
  return data
 }finally{signal.removeEventListener('abort',cancel)}
}
const jobCache='asqo.public-remotive-sample.v1'
export function jobHistory(storage,raw,now){
 // Only public job listings. Never write keywords, CV text or the local input file.
 const today=now.toISOString().slice(0,10)
 const cache=JSON.parse(storage.getItem(jobCache)||'[]')
 const previous=cache.findLast(x=>x.date<today)
 if(previous){raw.previousDate=previous.date;raw.previousJobs=JSON.stringify({jobs:previous.jobs})}
 const jobs=JSON.parse(raw.jobs)?.jobs
 if(!Array.isArray(jobs)||!jobs.length||jobs.length>50||!jobs.every(j=>typeof j?.title==='string'&&/^https:\/\/(www\.)?remotive\.com\/remote-jobs\//.test(j.url)))return
 const sample=jobs.map(({title,id,url,tags,category,company_name,publication_date})=>({title,id,url:url.split(/[?#]/)[0],tags,category,company_name,publication_date}))
 if(JSON.stringify(sample).length>85000)return
 storage.setItem(jobCache,JSON.stringify([previous,{date:today,jobs:sample}].filter(Boolean)))
}
function fromHistory(storage){
 const runs=[]
 for(const key of Object.keys(storage)){
  if(!key.startsWith('qa-run-history:'))continue
  try{
   const {context:c,status,name}=JSON.parse(storage.getItem(key))
   const result={pass:'Pass',passed:'Pass',fail:'Fail',failed:'Fail',inconclusive:'Inconclusive',skipped:'Skipped'}[String(status).toLowerCase()]
   if(result&&c?.build&&name&&c?.target)runs.push({id:name,result,build:c.build,environment:c.target})
  }catch{}
 }
 return runs.slice(-400)
}
export function localInput(id,name,source,now,storage){
 const input=source[name]
 if(id==='evaluation'){
  const {cases} = input ?? source
  const fields = {
   'agent-evaluation':['expected','actual'],
   'agent-workflow':['expectedTools','tools'],
   'agent-regression':['expected','actual','baseline','ms','baselineMs']
  }
  const missing={missing:'Check the cases in approved-inputs/evaluation.json against the skill example.'}
  if(!Object.hasOwn(fields,name)||!Array.isArray(cases)||!cases.length||cases.length>100)return missing
  const valid=(key,v)=>{
   if(key.endsWith('Tools')||key==='tools')return Array.isArray(v)&&v.length<=64&&v.every(s=>typeof s==='string'&&s.trim()&&s.length<=100)
   if(key==='ms'||key==='baselineMs')return Number.isInteger(v)&&v>=0&&v<=86400000
   return typeof v==='string'&&v.length<=4000&&(key!=='expected'||v.trim())
  }
  if(!cases.every(row=>fields[name].every(key=>valid(key,row?.[key]))))return missing
  return {data:{cases:cases.map(row=>Object.fromEntries(fields[name].map(key=>[key,row[key]])))}}
 }
 if(id==='google')return googleInput(name,input)
 if(id==='document'){
  const item=input??source
  const missing={missing:'Provide a template and optional named values in approved-inputs/document.json.'}
  if(!['document-draft','document-fields'].includes(name)||typeof item?.template!=='string'||!item.template.trim()||item.template.length>50000)return missing
  const data={template:item.template}
  if(name==='document-draft'){
   const values=item.values??{}
   if(typeof values!=='object'||Array.isArray(values)||Object.keys(values).length>100||Object.values(values).some(v=>typeof v!=='string'||v.length>1000))return missing
   data.values=values
  }
  return {data}
 }
 if(id==='reviewer')return reviewerInput(name,input)
 const today=now.toISOString().slice(0,10)
 const missing={missing:'The approved source is missing required data.'}
 if(id==='home'){
  const model=input??source
  if(name==='cabin-readings'&&Array.isArray(model.readings))return {data:{...model,asOf:now.toISOString()}}
  if(name==='seasonal-check'&&Array.isArray(model.tasks))return {data:{tasks:model.tasks,today}}
  if(name==='energy-balance'&&Array.isArray(model.days))return {data:{days:model.days}}
  if(name==='offgrid-planner'&&Array.isArray(model.variants)){
   const records=(source['cabin-readings']?.readings??source.readings??[]).filter(r=>r?.metric==='soc')
   const current=records.sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))[0]
   const age=now.getTime()-Date.parse(current?.at??model.measuredAt)
   const fresh=age>=0&&age<=86400000
   return {data:{...model,socPct:current?.value??model.socPct,fresh},warning:fresh?undefined:'No recent battery reading. The remaining charge is unknown.'}
  }
  if(name==='cabin-trip-brief'&&Array.isArray(model.tasks)&&model.date)return {data:model}
  return missing
 }
 if(input&&typeof input==='object'&&!Array.isArray(input))return {data:input}
 if(id==='qa'&&name==='flaky-test-analyzer'){
  const runs=fromHistory(storage)
  if(runs.length)return {data:{runs},warning:'Local history only includes runs with a recognised status and a build ID.'}
 }
 if(id==='builder'&&name==='skill-duplicate-detector'){
  const skills=Object.entries(reviewedOutputs).map(([id,{input,output}])=>({id,input,output,capabilities:[]}))
  return {data:{skills},warning:'Matching contracts warrant review. They do not prove that the skills are duplicates.'}
 }
 if(id==='builder'&&name==='skill-gap-detector'&&Array.isArray(source.required)){
  return {data:{required:source.required,skills:roadmap.flatMap(a=>a.skills.map(n=>({id:n,provides:[n],allowed:source.allowed?.includes(n)===true})))}}
 }
 return missing
}
export async function approvedInput(id,name,online,signal,now=new Date(),storage=localStorage,read=hostInput){
 if(id==='career'&&name==='qa-it-report'){
  try{return await read(online?'career-refresh':'career-read',{profile:id,skill:name,capability:'public-job-counters'},signal)}
  finally{globalThis.window?.dispatchEvent(new Event('web-activity'))}
 }
 const snapshot=await read('local',id,signal)
 signal.throwIfAborted()
 if(id==='intelligence'||id==='career'){
  const raw={},lost=[]
  if(online){
   for(const feed of feedsFor(id,name)){
    try{raw[feed]=await read('feed',feed,signal)}
    catch{signal.throwIfAborted();lost.push(feed)}
   }
   if(raw.jobs)try{jobHistory(storage,raw,now)}catch{lost.push('job history')}
  }
  const out=marketInput(name,snapshot,raw,now)
  if(lost.length){
   const note='Unavailable sources · '+lost.join(', ')
   if(out.missing)out.missing=note+' · '+out.missing
   else out.warning=[note,out.warning].filter(Boolean).join(' · ')
  }
  return out
 }
 if(id==='security'||id==='privacy'){
  let audit=null
  const own=snapshot[name]??snapshot
  const needsLog=(name==='audit-log-review'&&!Object.hasOwn(own,'entries'))||(name==='security-event-monitor'&&!Object.hasOwn(own,'decisions'))
  if(id==='security'&&needsLog){
   await flushAudit()
   signal.throwIfAborted()
   audit=retained(await readAuditEntries())
  }
  return defensiveInput(name,snapshot,audit,now)
 }
 return localInput(id,name,snapshot,now,storage)
}
