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
function sanitize(value){
 const checks={}
 for(const [key,allowed] of Object.entries(states)){
  const state=value?.[key]
  checks[key]=allowed.includes(state)?state:'unknown'
 }
 return checks
}
module.exports={sanitize}

function profiles(value){
 return Object.fromEntries(['qa','security','intelligence','builder','career','privacy','home','health','reviewer'].map(id=>{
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
