import {savedModelKey,modelVaultState} from './credential-vault.js'
import {selected,supported} from './models.js'
import {update} from './device-store.js'
import {reserve,balance,settleBudget} from './device-ai.js'
import {refreshMissionBudget} from './budget.js'
import {payload} from './agent-contract.js'
import {webReady} from './web-adapter.js'
import {hostInput} from './approved-input.js'
// A stale, unrecognised stored override must not silently become a paid default.
export function configuredModel(profile,storage,choice){
 try{
  const saved=JSON.parse(storage.getItem('asqo.models.v1')||'null')
  if(!saved||profile==='intelligence')return choice
  const pin=saved.choices?.[profile]
  const requested=pin===undefined||pin==='inherit'?saved.base:pin
  return supported(requested)&&requested===choice?choice:null
 }catch{return null}
}
export const runtime={
 key:savedModelKey,model:id=>configuredModel(id,localStorage,selected(id)),session:()=>globalThis.document?.getElementById('agent-session')?.checked===true,
 webReady,hostInput,vault:modelVaultState,
 inventory:signal=>hostInput('career-check',{profile:'career',skill:'qa-it-report',capability:'public-job-counters'},signal),
 async budget(model,skill){
  const body=payload(model,{tools:[{id:skill}],events:[],callsRemaining:2})
  return update('ledger',row=>{
   if(balance(row,'preflight').scopes.some(s=>!(s.limit>0)))return 'blocked'
   try{
    reserve(structuredClone(row),'preflight',{...body,max_completion_tokens:body.max_output_tokens})
    return 'minimum_available'
   }catch{return 'blocked'}
  },true)
 },
 async invoke(params,signal){
  const id=crypto.randomUUID()
  const cancel=()=>{void desktopHost.provider(id,null).catch(()=>{})}
  signal.throwIfAborted()
  signal.addEventListener('abort',cancel,{once:true})
  try{return await desktopHost.provider(id,params)}finally{signal.removeEventListener('abort',cancel)}
 },
 async reserve(id,model,input){
  const body=payload(model,input)
  return update('ledger',row=>{
   if(balance(row,id).scopes.some(s=>!(s.limit>0)))throw Error('budget')
   return reserve(row,id,{...body,max_completion_tokens:body.max_output_tokens})
  })
 },
 async settle(hold,usage,unsent){await settleBudget(hold,usage,unsent);try{refreshMissionBudget(hold.mission)}catch{}}
}
