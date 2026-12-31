// Fixed first-party host operations only. The isolated skill worker never receives IPC.
const fs=require('node:fs/promises')
const {constants}=require('node:fs')
const {join}=require('node:path')
const profiles=new Set(['qa','intelligence','builder','career','security','privacy','home','evaluation','google','reviewer','document'])
const feeds=Object.freeze({
 jobs:'https://remotive.com/api/remote-jobs?search=QA&limit=50',
 news:'https://openai.com/news/rss.xml',
 papers:'https://rss.arxiv.org/rss/cs.AI',
 market:'https://fred.stlouisfed.org/graph/fredgraph.csv?id=NASDAQCOM'
})
const limit=3*1024*1024
async function snapshot(folder,id){
 if(!profiles.has(id))throw Error('Unknown source')
 try{
  const dir=await fs.lstat(folder)
  if(!dir.isDirectory()||dir.isSymbolicLink())throw Error('Invalid source directory')
  const file=join(folder,id+'.json')
  const stat=await fs.lstat(file)
  if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1||stat.size>256000)throw Error('Invalid input file')
  const handle=await fs.open(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK)
  try{
   const info=await handle.stat()
   if(!info.isFile()||info.ino!==stat.ino||info.dev!==stat.dev||info.nlink!==1)throw Error('Invalid source')
   const bytes=Buffer.alloc(256001)
   let length=0
   while(length<bytes.length){
    const {bytesRead}=await handle.read(bytes,length,bytes.length-length,null)
    if(!bytesRead)break
    length+=bytesRead
   }
   if(length>256000)throw Error('Input too large')
   const data=JSON.parse(bytes.subarray(0,length).toString('utf8'))
   if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Expected object')
   return data
  }finally{await handle.close()}
 }catch(e){if(e.code==='ENOENT')return {};throw Error('Invalid local source')}
}
function publicFeeds(get=globalThis.fetch,now=Date.now){
 const cache=new Map()
 return async function read(name,signal){
  if(!Object.hasOwn(feeds,name))throw Error('Unknown feed')
  signal.throwIfAborted()
  const prior=cache.get(name)
  if(prior&&prior.expires>now())return prior.text
  const response=await get(feeds[name],{method:'GET',redirect:'error',credentials:'omit',
   signal:AbortSignal.any([signal,AbortSignal.timeout(16000)]),headers:{Accept:'application/json, application/rss+xml, application/xml, text/csv, text/plain'}})
  if(!response.ok||!response.body||Number(response.headers.get('content-length'))>limit)throw Error('Source unavailable')
  const chunks=[]
  let size=0
  for await(const part of response.body){
   signal.throwIfAborted()
   size+=part.byteLength
   if(size>limit)throw Error('Response too large')
   chunks.push(part)
  }
  signal.throwIfAborted()
  const text=Buffer.concat(chunks).toString('utf8')
  if(!text.trim())throw Error('Empty feed')
  cache.set(name,{text,expires:now()+(name==='jobs'?21600000:1800000)})
  return text
 }
}
function installInputs({ipcMain,app,resource,connected,windowRef},{implementations,historyFile,reportFile}={}){
 const adapters=require('./adapters/registry.cjs').registry(app.getPath('userData'),connected,implementations)
 let career,session,reports
 ipcMain.handle('assistant:adapters',(event,change)=>{
  if(event.sender!==windowRef()?.webContents||!event.senderFrame||event.senderFrame!==event.sender.mainFrame||
     resource(event.senderFrame.url)!=='index.html'||process.argv.includes('--demo'))throw Error('Denied')
  if(change!==undefined){
   adapters.configure(change.id,change.enabled)
   reports?.clear()
   career=null
   session=null
  }
  return adapters.list()
 })
 const requests=new Map(),read=publicFeeds()
 ipcMain.handle('assistant:input',async(event,op,id,key)=>{
  const frame=event.senderFrame
  if(!frame||event.sender!==windowRef()?.webContents||frame!==event.sender.mainFrame||resource(frame.url)!=='index.html'
   ||process.argv.includes('--demo')||typeof key!=='string'||!/^[a-f0-9-]{36}$/.test(key))throw Error('Denied')
  if(op==='cancel'){requests.get(key)?.abort();return}
  if(requests.has(key)||requests.size>=10)throw Error('Busy')
  const controller=new AbortController()
  requests.set(key,controller)
  try{
   const dir=join(app.getPath('userData'),'approved-inputs')
   if(['career-render','career-chunk','career-drop','career-check','career-remember','career-read','career-refresh','career-save'].includes(op)){
    if(id?.profile!=='career'||id.skill!=='qa-it-report'||id.capability!=='public-job-counters')throw Error('Denied')
    const lease=adapters.acquire(id,controller.signal)
    if(['career-render','career-chunk','career-drop'].includes(op)){
     if(!reports)throw Error('Denied')
     return await reports.handle(op,id,lease.signal)
    }
    if(op==='career-check'){
     const {prepare}=await import('./career/history.mjs')
     try{
      const {data,evidence}=await prepare(historyFile,false,lease.signal)
      lease.signal.throwIfAborted()
      return {state:data.samples.length?'daily':data.archive?.length?'weekly_only':'import_only',inventory:evidence.inventory}
     }catch(e){
      lease.signal.throwIfAborted()
      return e.message==='No Just Join IT observations'?'no_history':'invalid_history'
     }
    }
    if(op!=='career-save'&&op!=='career-remember'){
     if(session)throw Error('Busy')
     const token=Symbol()
     session=token
     try{
      const {careerHost}=await import('./career/host.mjs')
      lease.signal.throwIfAborted()
      if(id.runId&&!reports)reports=(await import('./career/illustrated.mjs')).artifacts()
      const host=careerHost(historyFile,reportFile,lease.run,id.listings===true,id.runId?draft=>reports.bind(id.runId,draft.ticket,draft):null)
      const draft=await host(op,id.profile,lease.signal)
      lease.signal.throwIfAborted()
      career={host,ticket:draft.ticket}
      return draft
     }finally{if(session===token)session=null}
    }
    if(!career||career.ticket!==id.ticket)throw Error('Invalid ticket')
    const {host}=career
    career=null
    return await host(op,id,lease.signal)
   }
   if(op==='local')return await snapshot(dir,id)
   if(op==='feed'&&connected)return await read(id,controller.signal)
   if(op==='folder'&&profiles.has(id)){
    await fs.mkdir(dir,{recursive:true,mode:0o700})
    if(!(await fs.lstat(dir)).isDirectory())throw Error('Invalid directory')
    return dir
   }
   throw Error('Unsupported request')
  }finally{requests.delete(key)}
 })
}
module.exports={installInputs,publicFeeds,snapshot}
