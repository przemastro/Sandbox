// Fixed local path shared by the desktop writer and the read-only stdio adapter.
const fs=require('node:fs/promises')
const {constants}=require('node:fs')
const {homedir}=require('node:os')
const {join,resolve}=require('node:path')
const {setTimeout:delay}=require('node:timers/promises')

const defaultDirectory=()=>join(homedir(),'.asqo-radar')
const maxBytes=400_000
const validId=id=>typeof id==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(id)
const validDate=date=>typeof date==='string'&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString()===date
const terminal=new Set(['completed','failed','cancelled'])
const invalid=()=>{throw Error('Invalid local AI Radar state.')}
const unsafe=()=>{throw Error('AI Radar storage must be private, owned by this user and free of links.')}

function validReport(text){
  // Both paid and free public runs end in the automatic feed digest.
  // Manual drafts do not have these sections and must not reach the bridge.
  const prefix='AI Radar · '
  if(typeof text!=='string'||text.length>100000||!text.startsWith(prefix))return false
  text=text.replaceAll('\r\n','\n')
  const end=text.indexOf('\n')
  if(end<0||!text.slice(prefix.length,end).trim())return false
  if(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(text))return false
  if(/\b(?:sk-[a-z0-9_-]{16,}|gh[pousr]_[a-z0-9]{16,}|github_pat_[a-z0-9_]{16,}|bearer\s+\S+|authorization\s*:|(?:api[_ -]?key|password)\s*[:=]\s*\S+)/i.test(text))return false
  const market='\nMarket context\n',coverage='\nCoverage and limits\n'
  const first=text.lastIndexOf(market),last=text.lastIndexOf(coverage)
  return first>0&&last>first&&!!text.slice(first+market.length,last).trim()&&!!text.slice(last+coverage.length).trim()
}

function validate(state){
  if(!state||!validId(state.runId)||!validDate(state.startedAt))invalid()
  const {status,finishedAt}=state
  if(status==='running'){
    if(finishedAt!==null)invalid()
  }else if(!terminal.has(status)||!validDate(finishedAt)||finishedAt<state.startedAt)invalid()
  const expected=['runId','startedAt','finishedAt','status']
  if(status==='completed'){
    if(!validReport(state.report))invalid()
    expected.push('report')
  }
  if(Object.keys(state).some(k=>!expected.includes(k)))invalid()
  return state
}

function privateEntry(stat,directory){
  if(typeof process.getuid!=='function'||stat.uid!==process.getuid()||
     (stat.mode&0o7777)!==(directory?0o700:0o600)||
     (directory?!stat.isDirectory():!stat.isFile()||stat.nlink!==1))unsafe()
}

function createRadarStore(directory=defaultDirectory()){
  const root=resolve(directory)
  const latest=join(root,'latest.json')
  const staging=join(root,'.writing')
  async function ensure(){
    try{await fs.mkdir(root,{mode:0o700})}catch(e){if(e.code!=='EEXIST')throw e}
    privateEntry(await fs.lstat(root),true)
    return root
  }

  async function read(){
    await ensure()
    let handle
    try{
      handle=await fs.open(latest,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK)
    }catch(error){
      if(error.code==='ENOENT')return {status:'empty'}
      unsafe()
    }
    try{
      const meta=await handle.stat()
      // An atomic replacement can unlink this snapshot while a reader has it open.
      if(meta.nlink===0)return read()
      privateEntry(meta,false)
      if(!meta.size||meta.size>maxBytes)invalid()
      const buffer=Buffer.alloc(meta.size+1)
      let length=0
      while(length<buffer.length){
        const {bytesRead}=await handle.read(buffer,length,buffer.length-length,length)
        if(!bytesRead)break
        length+=bytesRead
      }
      if(length!==meta.size)invalid()
      try{return validate(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buffer.subarray(0,length))))}
      catch{invalid()}
    }finally{await handle.close()}
  }

  // Exclusive creation serialises the read/check/replace across desktop instances.
  // Readers never inspect the staging file and see only an entire committed snapshot.
  async function write(change){
    await ensure()
    let handle
    for(let i=0;i<100;i++){
      try{
        handle=await fs.open(staging,'wx',0o600)
        break
      }catch(error){
        if(error.code!=='EEXIST')throw error
        try{privateEntry(await fs.lstat(staging),false)}catch(e){if(e.code!=='ENOENT')throw e}
        await delay(10)
      }
    }
    if(!handle)throw Error('AI Radar storage is busy. Check for an interrupted write.')
    let committed=false
    try{
      privateEntry(await handle.stat(),false)
      const current=await read()
      const next=change(current)
      if(next===current)return current
      const encoded=JSON.stringify(validate(next))
      if(Buffer.byteLength(encoded)>maxBytes)invalid()
      await handle.writeFile(encoded)
      await handle.sync()
      await handle.close()
      await fs.rename(staging,latest)
      committed=true
      return next
    }finally{
      if(!committed){
        await handle.close().catch(()=>{})
        await fs.unlink(staging).catch(()=>{})
      }
    }
  }

  async function begin(runId){
    if(!validId(runId))invalid()
    return write(current=>current.runId===runId?current:
      {runId,status:'running',startedAt:new Date().toISOString(),finishedAt:null})
  }

  async function finish(runId,status,text){
    if(!validId(runId)||!terminal.has(status))invalid()
    return write(current=>{
      if(current.runId!==runId||current.status!=='running')return current
      const next={runId,status,startedAt:current.startedAt,finishedAt:new Date().toISOString()}
      if(status==='completed')next.report=text
      return next
    })
  }
  return {ensure,read,begin,finish}
}

module.exports={defaultDirectory,createRadarStore}
