import {retireApprovals} from './quarantine.js'
import {forgetVerification} from './skill-validator.js'
import {read,skillTree} from './runtime.js'

// Resolve once. Neither review nor execution follows the moving branch.
export async function resolveSource(source){
  // read(repo, sha) alone returns the SHA without contacting GitHub.
  const sha=source.kind==='knowledge'?await read(source.name,source.ref):(await skillTree(source,true)).sha;
  if(source.kind!=='skills'){
    const text=await read(source.name,sha,source.path);
    if(!text.trim()||text.length>262144)throw Error('Choose a nonempty knowledge document under 256 KB.');
  }
  if(source.kind==='knowledge')return source
  if(!/^[a-f0-9]{40}$/i.test(sha))throw Error('Invalid revision.')
  return {...source,requestedRef:source.ref,ref:sha.toLowerCase()}
}

export function replaceSource(sources,previous,next){
 if(!previous){
  if(next.kind!=='knowledge'&&sources.some(s=>s.kind!=='knowledge'&&s.name.toLowerCase()===next.name.toLowerCase()))
   throw Error('Use Update on the existing repository.')
  return [...sources,next]
 }
 if(!sources.includes(previous)||previous.name.toLowerCase()!==next.name.toLowerCase()||previous.kind!==next.kind)
  throw Error('Source changed. Reopen Update.')
 if(previous.ref!==next.ref){
  retireApprovals(next.name)
  forgetVerification(next.name)
 }
 return sources.map(s=>s===previous?{...s,...next,id:s.id,active:s.active}:s)
}
