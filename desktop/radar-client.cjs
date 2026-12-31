'use strict'
// The local tool starts only this installation of the Hub. Report reads never
// launch the app, connect to a model or reach a user's Vault.
const fs=require('node:fs/promises')
const {constants}=require('node:fs')
const {join}=require('node:path')
const {live,sendRun}=require('./radar-channel.cjs')
const {spawn}=require('node:child_process')
const {setTimeout:delay}=require('node:timers/promises')
const {createRadarStore,defaultDirectory}=require('./radar-store.cjs')
const unavailable=()=>({status:'unavailable'})
const validId=id=>typeof id==='string'&&/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)

async function registered(root){
 let file
 try{
  if(typeof process.getuid!=='function')return false
  const dir=await fs.lstat(root)
  if(!dir.isDirectory()||dir.uid!==process.getuid()||(dir.mode&0o777)!==0o700)return false
  file=await fs.open(join(root,'bridge.json'),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK)
  const s=await file.stat()
  if(!s.isFile()||s.nlink!==1||s.uid!==process.getuid()||(s.mode&0o777)!==0o600||s.size>4096)return false
  return JSON.parse(await file.readFile('utf8')).directory===__dirname
 }catch{return false}finally{await file?.close().catch(()=>{})}
}

async function launch(){
 if(process.platform!=='darwin')return false
 const options=[join(__dirname,'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'),
                '/Applications/Electron.app/Contents/MacOS/Electron']
 for(const exe of options){
  try{await fs.access(exe,constants.X_OK)}catch{continue}
  const env={}
  for(const name of ['HOME','PATH','USER','LANG','TMPDIR','LOGNAME','SHELL','LC_ALL'])
   if(process.env[name])env[name]=process.env[name]
  return new Promise(resolve=>{
   const proc=spawn(exe,[__dirname,'--connected','--radar-launch'],{cwd:__dirname,env,detached:true,stdio:'ignore',shell:false})
   proc.once('error',()=>resolve(false))
   proc.once('spawn',()=>{proc.unref();resolve(true)})
  })
 }
 return false
}

function createClient({directory=defaultDirectory(),open=launch}={}){
 const store=createRadarStore(directory)
 let opening
 return async function callRadar(op,runId,signal){
  try{
   if(signal?.aborted)return unavailable()
   if(!await registered(directory))return op==='assistant'&&runId?.diagnose?{status:'unreachable',issue:'registration_unavailable'}:unavailable()
   if(op==='assistant'&&runId&&typeof runId==='object')return await sendRun(directory,signal,runId)||(runId.diagnose?{status:'unreachable'}:unavailable())
   if(op==='result'){
    // A cached public report must not bypass a live profile or source revocation.
    async function authorized(state){
     if(state.status!=='completed')return state
     const response=await sendRun(directory,signal,{diagnose:'ai-research-radar'})
     const c=response?.checks
     if(response?.status!=='diagnostic'||c?.connection!=='connected'||c.profile!=='enabled'||
        c.emergencyStop!=='clear'||c.repository!=='configured'||c.revision!=='matched'||
        c.approval!=='approved'||c.verification!=='passed'||!await registered(directory))return unavailable()
     const latest=await store.read()
     return latest.runId===state.runId&&latest.status==='completed'?latest:{status:'superseded'}
    }
    if(runId!==undefined&&!validId(runId))return unavailable()
    const state=await store.read()
    if(runId&&runId!==state.runId)return {status:'superseded'}
    if(state.status!=='running')return await authorized(state)
    const instance=await live(directory)
    if(instance&&Date.now()-Date.parse(state.startedAt)<300000)return state
    // A report may have completed while the app was closing.
    const final=await store.read()
    if(final.runId!==state.runId)return {status:'superseded'}
    return final.status==='running'?unavailable():await authorized(final)
   }
   if(op!=='run'||runId!==undefined)return unavailable()
   let result=await sendRun(directory,signal)
   if(result!==null)return result
   // Retry only discovery while the Mac app starts. A dispatched command
   // must never be resubmitted after timeout, disconnect or an ambiguous reply.
   if(signal?.aborted)return unavailable()
   if(!opening)opening=(async()=>{
    if(!await open())return false
    for(let i=0;i<60;i++){
     await delay(200)
     if(await live(directory))return true
    }
    return false
   })().finally(()=>{opening=null})
   if(!await opening||signal?.aborted||!await registered(directory))return unavailable()
   return await sendRun(directory,signal)||unavailable()
  }catch{return unavailable()}
 }
}
module.exports={registered,createClient,callRadar:createClient()}
