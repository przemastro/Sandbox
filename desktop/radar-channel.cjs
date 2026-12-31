'use strict'
// Private local mailbox. No TCP, shell, user-supplied paths or arbitrary tasks.
const fs=require('node:fs/promises')
const {constants,watch}=require('node:fs')
const {join}=require('node:path')
const {randomUUID}=require('node:crypto')
const {setTimeout:delay}=require('node:timers/promises')
const instancePath=root=>join(root,'instance.json')
const id=x=>typeof x==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(x)
const no={status:'unavailable'}

async function metadata(path,limit=1024){
 let h
 try{
  h=await fs.open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK)
  const s=await h.stat()
  if(!s.isFile()||s.nlink!==1||s.uid!==process.getuid()||(s.mode&0o777)!==0o600||s.size>limit)throw Error('Invalid local metadata')
  return JSON.parse(await h.readFile('utf8'))
 }catch(e){if(e.code==='ENOENT')return null;throw e}
 finally{await h?.close()}
}

async function publish(path,data){
 const temp=path+'.'+randomUUID()+'.tmp'
 await fs.writeFile(temp,JSON.stringify(data),{flag:'wx',mode:0o600})
 try{await fs.rename(temp,path)}finally{await fs.unlink(temp).catch(()=>{})}
}

async function live(root,diagnostic=false){
 const info=await metadata(instancePath(root))
 if(!info)return null
 if(!id(info.session)||!Number.isSafeInteger(info.pid)||info.pid<=0)throw Error('Invalid local instance')
 try{process.kill(info.pid,0)}catch(e){if(e.code==='ESRCH')return diagnostic?{issue:'process_exited'}:null;throw e}
 return info
}

async function sendRun(root,signal,assistant){
 let hub
 const probe=!!assistant?.diagnose
 const unavailable=issue=>probe?{status:'unreachable',issue}:no
 try{hub=await live(root,probe)}catch{return unavailable('instance_invalid')}
 if(probe&&(!hub||hub.issue))return unavailable(hub?.issue||'no_instance')
 if(!hub)return null
 if(signal?.aborted)return no
 const nonce=randomUUID(),request=join(root,(assistant?'assistant-':'request-')+nonce),answer=join(root,'answer-'+nonce)
 const deadline=Date.now()+8000
 try{
  await publish(request,{session:hub.session,expires:deadline,assistant})
  while(Date.now()<deadline&&!signal?.aborted){
   const result=await metadata(answer,assistant?65536:1024)
   if(result){
    if(result.session!==hub.session)return no
    if(assistant)return result
    if(result.status==='busy')return {status:'busy'}
    if(result.status==='running'&&id(result.runId))
     return {status:'running',runId:result.runId,startedAt:result.startedAt}
    return no
   }
   await delay(50)
  }
  return unavailable(signal?.aborted?'cancelled':'response_timeout')
 }finally{await Promise.all([request,answer].map(file=>fs.unlink(file).catch(()=>{})))}
}

async function listen(root,dispatch){
 const path=instancePath(root),session=randomUUID()
 if(await live(root))return null
 const previous=await metadata(path)
 if(previous)await fs.unlink(path)
 // A single Hub owns the mailbox. Never replace a concurrent instance.
 await fs.writeFile(path,JSON.stringify({session,pid:process.pid}),{flag:'wx',mode:0o600})
 let closed=false,scanning=false
 const handling=new Set()
 async function accept(name){
  const request=join(root,name),answer=join(root,name.replace(/^(request|assistant)-/,'answer-'))
  const data=await metadata(request,name.startsWith('assistant-')?32768:1024)
  if(!data)return
  if(!Number.isSafeInteger(data.expires)||data.expires<=Date.now()||data.expires>Date.now()+8500||data.session!==session){
   await fs.unlink(request).catch(()=>{})
   return
  }
  // Claim exactly once. A cancelled client can withdraw before this point.
  await fs.unlink(request)
  if(closed||Date.now()>=data.expires)return
  const result=name.startsWith('assistant-')?await dispatch('assistant',data.assistant):await dispatch('run')
  if(closed||Date.now()>=data.expires)return
  await publish(answer,{session,...result})
  setTimeout(()=>fs.unlink(answer).catch(()=>{}),10000).unref()
 }
 async function scan(){
  if(scanning||closed)return
  scanning=true
  try{
   if((await metadata(path))?.session!==session)return
   for(const name of await fs.readdir(root)){
    if(closed||handling.size>=12)break
    if(!/^(request|assistant)-/.test(name)||!id(name.slice(name.indexOf('-')+1))||handling.has(name))continue
    handling.add(name)
    void accept(name).catch(()=>{}).finally(()=>handling.delete(name))
   }
  }catch{}finally{scanning=false}
 }
 let watcher
 try{
  watcher=watch(root,{persistent:false},(_event,name)=>{if(!name||/^(request|assistant)-/.test(name))void scan()})
  watcher.on('error',()=>watcher.close())
 }catch{}
 const interval=setInterval(scan,500)
 interval.unref()
 void scan()
 return async()=>{
  closed=true
  clearInterval(interval)
  watcher?.close()
  try{if((await metadata(path))?.session===session)await fs.unlink(path)}catch{}
 }
}
module.exports={instancePath,sendRun,live,listen}
