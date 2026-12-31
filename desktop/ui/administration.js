import {historyDetail} from './agent-contract.js'
import {update} from './device-store.js'
const words=s=>String(s).replaceAll('_',' ').replace(/([a-z])([A-Z])/g,'$1 $2')
const flags={disabled:'disabled',missing:'missing',inactive:'inactive',blocked:'blocked',held:'quarantined',rejected:'rejected',mismatch:'revision mismatch',required:'required',missing_or_invalid:'missing or invalid',too_large:'too large',knowledge_only:'knowledge only',locked:'locked',key_unavailable:'key unavailable',playwright_missing:'Playwright missing',chromium_missing:'Chromium missing',invalid_history:'invalid history',no_history:'no saved readings',unknown:'not verified'}
function issues(checks,keys){
 return keys.filter(k=>Object.hasOwn(flags,checks[k])).map(k=>words(k)+' · '+flags[checks[k]])
}
export function readiness({profile,connection,skills,model}){
 const local=skills.map(({item,checks:c,authorized})=>{
  const reasons=issues(c,['repository','revision','approval','verification','webAdapter','webInstallation','savedInput'])
  if(item.mode==='unsupported')return [item.skill,item.skill==='document-draft'?'Local preview only · no MCP action':'Unsupported']
  if(!authorized&&!reasons.length)reasons.push('Access not confirmed')
  if(!reasons.length&&c.savedInput==='weekly_only')reasons.push('Weekly only · no daily baseline')
  if(!reasons.length&&c.savedInput==='import_only')reasons.push('Imported evidence only')
  if(!reasons.length&&!c.savedInput)reasons.push(...issues(c,['input']))
  return [item.skill,reasons.join(' · ')||'Local checks passed']
 })
 if(!skills.length)return {profile,local:[['Checks',profile+' · unavailable']],delegated:'Unavailable · '+profile,connection:connection==='listening'?'Listening locally':words(connection)}
 const eligible=skills.filter(s=>s.item.mode==='approved-input')
 const gate=eligible[0]?.checks
 const blockers=[]
 if(gate){
  if(gate.agentSession!=='granted')blockers.push(gate.agentSession==='missing'?'Session consent missing':'Session consent not verified')
  if(gate.vault!=='available')blockers.push(({missing:'Vault not configured',locked:'Vault locked',key_unavailable:'API key unavailable'})[gate.vault]||'Key access not verified')
  if(gate.agentModel!=='configured')blockers.push(gate.agentModel==='blocked'?'Model unsupported':'Model not verified')
  if(gate.budget!=='minimum_available')blockers.push(gate.budget==='blocked'?'Budget check failed':'Budget not verified')
 }
 if(gate&&(!gate.agentSession||!gate.vault||!gate.agentModel||!gate.budget))blockers.push('Checks incomplete')
 if(profile!=='Active')blockers.unshift(profile)
 if(connection!=='listening')blockers.push('MCP not confirmed')
 if(!eligible.some(s=>s.authorized))blockers.push('No approved skill')
 const delegated=!eligible.length||model==='free'?'Local only · no delegated model':
  (model||'Model not confirmed')+' · '+(blockers.join(' · ')||'Minimum budget available')+' · check individual skills below. Provider access untested. Task consent required.'
 return {profile,local,delegated,connection:({listening:'Listening locally · client not tested',offline:'Offline mode',registration:'Registration unavailable',absent:'No active listener',exited:'Process ended',invalid:'Listener metadata invalid'})[connection]||'Not verified'}
}
const node=(tag,text,cls)=>{
 const n=document.createElement(tag)
 if(text!=null)n.textContent=text
 if(cls)n.className=cls
 return n
}
export function renderReadiness(target,data){
 const {profile,local,delegated,connection}=readiness(data)
 const tiles=node('div',null,'admin-signals')
 for(const [name,value] of [['Profile activity',profile],['MCP channel',connection],['Model delegation',delegated]]){
  const box=node('div')
  box.append(node('b',name),node('span',value))
  tiles.append(box)
 }
 const list=node('dl',null,'admin-skills')
 for(const [skill,state] of local)list.append(node('dt',skill),node('dd',state))
 target.replaceChildren(tiles,node('h3','Local skill checks'),list)
}
export function billing(entries,id){
 if(!id||!Array.isArray(entries))return 'No ledger evidence'
 const rows=entries.filter(r=>r?.mission===id)
 if(!rows.length)return 'No ledger evidence'
 const sum=items=>items.reduce((a,r)=>a+r.amount,0)/1e7
 const parts=[]
 for(const [label,subset] of [['Usage-based estimate',rows.filter(r=>r.pending===false&&r.accounting==='usage_confirmed')],['Reserved · cost unknown',rows.filter(r=>r.pending===true)]]){
  if(subset.length&&subset.every(r=>Number.isSafeInteger(r.amount)&&r.amount>=0))parts.push(label+' $'+sum(subset).toFixed(7))
 }
 if(rows.some(r=>r.accounting==='not_sent'))parts.push('Unsent call · no charge')
 if(rows.some(r=>!r.pending&&!r.accounting))parts.push('Legacy cost unverified')
 return parts.join(' / ')||'Cost unknown'
}
export function reasonOf(j){
 const d=historyDetail(j)
 return d.reason==='provider_incomplete'||d.reason==='provider_denied'||d.reason==='provider_response_shape'?d.api?.code||d.reason:
  d.reason==='invalid_action'?d.decision?.rule||d.reason:d.reason||'unrecorded'
}
const explanations={max_output_tokens:'Output token limit reached',unrecorded:'No reason recorded',provider_incomplete:'Incomplete provider response',provider_denied:'Provider declined the request',provider_response_shape:'Unexpected response format',invalid_action:'Invalid model decision',vault_locked:'Vault locked',content_filter:'Content filter applied',cancelled:'Cancelled by request'}
const explain=v=>explanations[v]||words(v)
export function stateLabel(j){
 return node('span',words(j.status),'admin-state state-'+j.status)
}
export function cause(j){
 const code=reasonOf(j)
 return code==='unrecorded'&&j.status==='completed'?'':explain(code)
}
export const matches=(j,values)=>[j.profile,j.status,reasonOf(j)].every((v,i)=>!values[i]||v===values[i])
export function mountHistory(target,names,tasks,ledger=()=>update('ledger',r=>r.usage,true)){
 const controls=node('div',null,'admin-filters')
 const filters=['Profile','State','Reason'].map(name=>{
  const label=node('label',name)
  const select=node('select')
  label.append(select);controls.append(label)
  select.addEventListener('change',draw)
  return select
 })
 const count=node('div',null,'admin-count')
 count.setAttribute('role','status')
 const list=node('div',null,'admin-list')
 target.replaceChildren(node('h2','Activity history'),controls,count,list)
 let rows=[],generation=0
 function draw(){
  const selected=rows.filter(j=>matches(j,filters.map(f=>f.value)))
  count.textContent=selected.length?selected.length+' of '+rows.length+' entries':'No matching activity'
  const expanded=new Set([...list.querySelectorAll('details[open]')].map(n=>n.dataset.job))
  const focused=document.activeElement?.parentElement?.dataset?.job
  list.replaceChildren()
  for(const j of selected){
   const row=node('details'),summary=node('summary')
   row.dataset.job=j.id
   const detail=historyDetail(j),api=detail.api,d=detail.decision
   summary.append(node('span',new Date(j.createdAt).toLocaleString('en-GB')),node('strong',names[j.profile]+' · '+(tasks[j.task]||j.task)),stateLabel(j),node('span',cause(j)))
   row.append(summary)
   const lines=['Entry '+j.id,detail.runId&&'Run '+detail.runId,detail.reason&&'Reason · '+detail.reason,
    api&&[api.operation,'call '+api.call,api.stage,api.code,api.http,api.accounting,'paid attempt '+api.paidAttempt].filter(Boolean).join(' · '),
    d&&['Decision '+d.call,d.stage,d.rule,d.message].join(' · '),
    j.task==='agent'?j.cost:'No delegated billing record',j.finishedAt&&'Finished '+new Date(j.finishedAt).toLocaleString('en-GB')]
   for(const line of lines.filter(Boolean))row.append(node('div',line))
   row.open=expanded.has(j.id)
   list.append(row)
   if(focused===j.id)summary.focus()
  }
 }
 return async items=>{
  const seq=++generation
  let usage
  try{if(items.some(j=>j.runId))usage=await ledger()}catch{}
  if(seq!==generation)return
  rows=items.map(j=>({...j,cost:billing(usage,j.runId)}))
  const groups=[Object.keys(names),rows.map(j=>j.status),rows.map(reasonOf)]
  filters.forEach((f,i)=>{
   const previous=f.value
   const values=[...new Set([...groups[i],previous].filter(Boolean))].sort()
   f.replaceChildren(...['',...values].map(v=>{
    const option=node('option',v?(i===0?names[v]:i===2?explain(v):words(v)):'All')
    option.value=v;return option
   }))
   f.value=previous||''
  })
  draw()
 }
}
