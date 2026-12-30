// Run each synchronous mutation in update('ledger', …). One unit is USD 0.0000001.
import {balance} from './device-ai.js'

const moneyScale=10_000_000
import {astra,supported} from './models.js'
const validId=value=>typeof value==='string' && /^[a-zA-Z0-9._:-]{1,160}$/.test(value)
const units=value=>Number.isSafeInteger(value)&&value>=0
const record=value=>value!==null&&typeof value==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(value))

function stop(message){
  throw Object.assign(new Error(message),{budget:true})
}

function validDay(value){
  return typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value
}

function checkedUsage(row){
  const invalid='The device budget ledger is invalid. Check the saved usage before running AI Radar.'
  if(!record(row)||(Object.hasOwn(row,'usage')&&!Array.isArray(row.usage)))stop(invalid)
  const usage=row.usage??[]
  const ids=new Set()
  let total=0
  for(const entry of usage){
    if(!record(entry)||!validId(entry.id)||ids.has(entry.id)||!validId(entry.mission)||
       !validId(entry.model)||!validDay(entry.day)||!units(entry.amount)||
       typeof entry.pending!=='boolean'||(entry.pending&&entry.amount===0))stop(invalid)
    ids.add(entry.id)
    total+=entry.amount
    if(!units(total))stop(invalid)
  }
  return {usage,total}
}

function available(row,mission){
  if(!validId(mission))stop('Invalid AI Radar mission.')
  const {usage,total}=checkedUsage(row)
  // The device form accepts six whole USD digits. Check each index, including holes.
  if(!Array.isArray(row.limits)||row.limits.length!==3||[0,1,2].some(i=>{
    const limit=row.limits[i]
    return !units(limit)||limit===0||limit>=1_000_000*moneyScale
  }))stop('Save positive mission, daily and monthly limits in Models → AI budget before using AI Radar.')

  // balance includes unsettled reservations across models and uses the Warsaw calendar.
  const state=balance(row,mission)
  if(usage.some(entry=>entry.day>state.day))stop('The budget ledger contains future dates. Check the device clock.')
  const remaining=state.scopes.map(({name,spent},i)=>{
    const used=Math.round(spent*moneyScale)
    if(!units(used)||used>row.limits[i])stop('The '+name+' budget is already exceeded, including pending reservations.')
    return {name,left:row.limits[i]-used}
  })
  return {usage,total,day:state.day,remaining}
}

export function reserveRadar(row,mission,amount,model=astra){
  if(!supported(model))stop('Unknown model')
  if(!units(amount)||amount===0)stop('Invalid AI Radar reservation amount.')
  const {usage,total,day,remaining}=available(row,mission)
  const blocked=remaining.find(scope=>scope.left<amount)
  if(blocked)stop('AI Radar would exceed the '+blocked.name+' budget, including pending reservations.')
  if(!units(total+amount))stop('The device budget ledger cannot record this reservation safely.')
  const hold={id:crypto.randomUUID(),day,mission,amount,model,pending:true}
  if(usage.some(entry=>entry.id===hold.id))stop('Duplicate AI Radar reservation ID.')
  row.usage??=[]
  row.usage.push({...hold})
  return hold
}

// The token-count request and the paid call share a single reservation.
export function holdRadar(row,mission,cap,minimum,model=astra){
  if(!units(cap)||!units(minimum)||!minimum||minimum>cap)
    stop('Invalid AI Radar reservation cap or minimum.')
  const {remaining}=available(row,mission)
  const amount=Math.min(cap,...remaining.map(scope=>scope.left))
  if(amount<minimum)stop('The remaining AI budget is below the minimum required for AI Radar.')
  return reserveRadar(row,mission,amount,model)
}

function validateHold(hold){
  if(!record(hold)||!supported(hold.model)||hold.pending!==true||!validId(hold.id)||
     !validId(hold.mission)||!validDay(hold.day)||!units(hold.amount)||!hold.amount)
    stop('Invalid AI Radar reservation. Check the device budget ledger.')
}

function matchingEntry(usage,hold){
  const entry=usage.find(item=>item.id===hold.id)
  if(!entry||entry.model!==hold.model||entry.day!==hold.day||entry.mission!==hold.mission)
    stop('No matching AI Radar reservation was found.')
  return entry
}

export function verifyRadar(row,hold){
  validateHold(hold)
  const {usage,day}=available(row,hold.mission)
  if(day!==hold.day)stop('The Warsaw budget day changed. Start AI Radar again.')
  const entry=matchingEntry(usage,hold)
  if(!entry.pending||entry.amount!==hold.amount)
    stop('The AI Radar reservation was changed or closed. Start AI Radar again.')
  return true
}

// Pass zero only for a confirmed unbilled request. Leave uncertain requests pending.
// Settle actual usage even if the user reduced the limits after the request started.
export function settleRadar(row,hold,charge){
  validateHold(hold)
  if(!units(charge))stop('Invalid AI Radar charge. Check the device budget ledger.')
  const {usage,total}=checkedUsage(row)
  const entry=matchingEntry(usage,hold)
  if(!entry.pending)return false
  if(entry.amount!==hold.amount||!units(total-entry.amount+charge))
    stop('The AI Radar reservation changed or the charge is too large to record safely.')
  entry.amount=charge
  entry.pending=false
  return true
}
