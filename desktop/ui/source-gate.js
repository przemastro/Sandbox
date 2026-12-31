import {profiles} from './assistant-core.js'
import {skillSource} from './assistant-plan.js'
import {pinFor} from './skill-pins.js'
import {revision as radarRevision} from './radar-bundle.js'
import {readConfig,activeSource} from './source-config.js'
import {revisionDecision,verifiedRevision} from './quarantine.js'

// Fixed native handlers have no repository code, editable inputs or dynamic dispatch.
export const native=Object.freeze({summary:'qa',audit:'security',denied:'security','activity-reminder':'health'})
export function nativeState(name){
 try{
  const state=localStorage.getItem('asqo.native.v1.'+name)
  return state===null||state==='approved'?'approved':['inactive','held'].includes(state)?state:'unknown'
 }catch{return 'unknown'}
}
export function binding(id,name){
 if(!Object.hasOwn(profiles,id)||!profiles[id].includes(name))return null
 if(Object.hasOwn(native,name))return native[name]===id?{native:true}:null
 const ref=skillSource(id,name)
 const revision=name==='ai-research-radar'?radarRevision:pinFor(name)?.revision
 if(!ref||!revision)return null
 return {repository:ref.repository,revision,key:ref.repository+'/'+name}
}
// Only known pilot sources default to a reviewed revision. Respect explicit refs.
export function sourceSelection(name,ref,kind){
 if(kind!=='knowledge'){
  const career=binding('career','qa-it-report')
  if(name.toLowerCase()===career.repository.toLowerCase())name=career.repository
  const known=[binding('intelligence','ai-research-radar'),binding('reviewer','article-review'),binding('google','gmail-draft'),binding('evaluation','agent-evaluation')]
  const match=known.find(b=>b&&name.toLowerCase()===b.repository.toLowerCase())
  if(match)return {name:match.repository,ref:ref.trim()||match.revision}
 }
 return {name,ref:ref.trim()||'HEAD'}
}
export function sourceAllowed(id,name,meta){
 const b=binding(id,name)
 if(!b)return false
 if(b.native)return !meta&&nativeState(name)==='approved'
 if(meta&&(meta.id!==b.key||meta.revision!==b.revision||meta.isolated!==true))return false
 return readConfig().some(s=>activeSource(s)&&s.kind!=='knowledge'&&s.name===b.repository&&s.ref===b.revision)&&
  revisionDecision(b.key,b.revision)==='approved'&&verifiedRevision(b.key,b.revision,meta)
}
