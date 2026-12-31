'use strict'
// Project onto a fixed vocabulary before writing to the mailbox and again at MCP.
const states={
 connection:['connected','disconnected','unreachable'],
 profile:['enabled','disabled'],
 emergencyStop:['active','clear'],
 sessionConsent:['granted','missing','not_required'],
 capacity:['busy','idle'],
 repository:['inactive','configured','missing','knowledge_only','not_required'],
 revision:['matched','mismatch','not_required'],
 approval:['approved','missing','inactive','held','rejected','mismatch','not_required'],
 input:['available','missing_or_invalid','too_large','not_required'],
 verification:['passed','required','not_required'],
 modelGate:['available','blocked','not_required']
}
const site=['ok','http_401','http_403','http_429','http_error','unexpected_url','timeout','network_error','invalid_counters']
const web={webAdapter:['enabled','disabled'],webInstallation:['ready','playwright_missing','chromium_missing'],lastJustJoin:site}
function sanitize(value){
 const checks={}
 for(const [key,allowed] of Object.entries(states)){
  const state=value?.[key]
  checks[key]=allowed.includes(state)?state:'unknown'
 }
 if(value&&Object.hasOwn(value,'delegation')){
  if(Object.hasOwn(value,'savedInput'))checks.savedInput=['daily','weekly_only','import_only','no_history','invalid_history'].includes(value.savedInput)?value.savedInput:'unknown'
  if(value.inventory){
   const inv=value.inventory,clean={}
   const number=n=>Number.isSafeInteger(n)&&n>=0&&n<=100000?n:null
   for(const name of ['daily','weekly','qa','unique','scans','publications','scheduled']){
    const row=inv[name]
    const pattern=name==='weekly'?/^\d{4}-(0[1-9]|1[012])-[1-5]$/:/^\d{4}-\d\d-\d\d$/
    const label=s=>typeof s==='string'&&pattern.test(s)?s:null
    clean[name]={first:label(row?.first),last:label(row?.last),count:number(row?.count),gaps:number(row?.gaps)}
   }
   for(const k of ['complete','partial','estimates','lessons','forecasts','matched','weeklyForecasts','weeklyMatched'])clean[k]=number(inv[k])
   checks.inventory=clean
  }
  const gates={delegation:['supported','blocked'],agentSession:['granted','missing'],vault:['available','locked','missing','key_unavailable'],agentModel:['configured','blocked'],budget:['minimum_available','blocked'],providerAccess:[],taskConsent:['required']}
  for(const [key,allowed] of Object.entries(gates))checks[key]=allowed.includes(value[key])?value[key]:'unknown'
 }
 if(value&&Object.hasOwn(value,'webAdapter')){
  for(const [key,allowed] of Object.entries(web))checks[key]=allowed.includes(value[key])?value[key]:'unknown'
 }
 if(['single','compatible'].includes(value?.careerRelease))checks.careerRelease=value.careerRelease
 return checks
}
module.exports={sanitize}

function profiles(value){
 return Object.fromEntries(['qa','security','intelligence','builder','career','privacy','home','health','evaluation','google','reviewer','document'].map(id=>{
  const state=value?.[id]
  return [id,['Ready','Running','Disabled','STOP'].includes(state)?state:'Unknown']
 }))
}
module.exports.profiles=profiles

const modelIds=['gpt-4.1-mini','gpt-4.1','gpt-5.4-mini','gpt-6.3-astra']
module.exports.modelPreferences=value=>Object.fromEntries(Object.keys(profiles(null)).map(id=>{
 const model=value?.[id]
 return [id,modelIds.includes(model)||(id==='intelligence'&&model==='free')?model:null]
}))
