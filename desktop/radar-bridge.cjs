'use strict'
const {listen}=require('./radar-channel.cjs')
const {randomUUID}=require('node:crypto')
const {defaultDirectory,createRadarStore}=require('./radar-store.cjs')
const {registered}=require('./radar-client.cjs')
const unavailable={status:'unavailable'}

function createBridge({send,directory=defaultDirectory(),ackMs=5000,runMs=300000}){
 const store=createRadarStore(directory)
 let current=null,server=null,closing=false
 function clear(job){
  clearTimeout(job.timer)
  if(current===job)current=null
 }
 async function end(job,outcome,text){
  if(current!==job||job.ending)return false
  job.ending=true
  clearTimeout(job.timer)
  try{
   if(job.state||job.starting){
    await job.starting
    if(!await registered(directory)){outcome='cancelled';text=undefined}
    await store.finish(job.id,outcome,text)
   }
   return true
  }catch{
   try{await store.finish(job.id,'failed')}catch{}
   return false
  }finally{clear(job);job.resolve(unavailable)}
 }
 async function reply(id,next,text){
  const job=current
  if(!job||id!==job.id||job.ending||typeof next!=='string')return false
  if(next==='running'){
   if(job.starting||job.state||text!==undefined||closing)return false
   job.starting=(async()=>{
    if(!await registered(directory))throw Error('Bridge disabled')
    return store.begin(id)
   })()
   try{
    const state=await job.starting
    if(job!==current||job.ending||closing)return false
    clearTimeout(job.timer)
    job.state=state
    job.timer=setTimeout(()=>void end(job,'failed'),runMs)
    job.timer.unref()
    job.resolve(state)
    return true
   }catch{await end(job,'failed');return false}
  }
  if(next==='busy'||next==='unavailable'){
   if(!job.state&&!job.starting){job.resolve({status:next});clear(job);return true}
   return end(job,'cancelled')
  }
  if(!job.state||!['completed','failed','cancelled'].includes(next))return false
  return end(job,next,next==='completed'?text:undefined)
 }
 async function dispatch(action){
  if(closing||!await registered(directory)||closing)return unavailable
  if(action!=='run')return unavailable
  if(current)return current.state||current.accepted
  const job={id:randomUUID()}
  job.accepted=new Promise(resolve=>{job.resolve=resolve})
  current=job
  job.timer=setTimeout(()=>void end(job,'failed'),ackMs)
  job.timer.unref()
  try{send({runId:job.id})}catch{await end(job,'failed')}
  return job.accepted
 }
 async function start(){
  if(!await registered(directory)||server||closing)return false
  server=await listen(directory,dispatch)
  if(closing&&server){await server();server=null}
  return !!server
 }
 async function close(){
  closing=true
  if(server){const stop=server;server=null;await stop()}
  if(current)await end(current,'cancelled')
 }
 return {start,reply,close}
}

function installRadar({app,ipcMain,resource,connected,windowRef}){
 if(!connected||process.platform==='win32')return
 let bridge,owner
 const authorized=(event)=>{
  const frame=event.senderFrame
  return !!frame&&event.sender===windowRef()?.webContents&&frame===event.sender.mainFrame&&resource(frame.url)==='index.html'
 }
 ipcMain.handle('radar:ready',async event=>{
  if(!authorized(event)||bridge)return false
  const target=event.sender
  owner=target
  const instance=createBridge({send:command=>{
   if(target!==windowRef()?.webContents||target.isDestroyed()||resource(target.getURL())!=='index.html')throw Error('Unavailable')
   target.send('radar:command',command)
  }})
  bridge=instance
  const navigate=(_event,info,inPlace,mainFrame)=>{
   const details=typeof _event?.isMainFrame==='boolean'?_event:info
   const main=typeof details==='object'?details?.isMainFrame:mainFrame
   const same=typeof details==='object'?(details?.isSameDocument??details?.isInPlace):inPlace
   if(main&&!same)close()
  }
  const close=()=>{
   target.off('did-start-navigation',navigate)
   target.off('destroyed',close)
   target.off('render-process-gone',close)
   if(bridge===instance){bridge=undefined;owner=undefined}
   void instance.close()
  }
  target.once('destroyed',close)
  target.once('render-process-gone',close)
  target.on('did-start-navigation',navigate)
  const ready=await instance.start().catch(()=>false)
  if(!ready)close()
  return ready
 })
 ipcMain.handle('radar:reply',(event,id,status,text)=>
  authorized(event)&&event.sender===owner&&bridge?bridge.reply(id,status,text):false)
 app.once('before-quit',()=>{void bridge?.close()})
}
module.exports={createBridge,installRadar}
