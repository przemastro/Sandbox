import {readFile,writeFile,rename,unlink,mkdir,lstat} from 'node:fs/promises'
import {join,dirname} from 'node:path'
import {homedir} from 'node:os'


export const folder=join(homedir(),'.asqo','career')
export const historyFile=join(folder,'career-history.json')
export const reportFile=join(folder,'Career-QA-IT.html')
export const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Warsaw'}).format(new Date())

export async function save(file,text){
  await mkdir(dirname(file),{recursive:true,mode:0o700})
  const tmp=file+'.'+crypto.randomUUID()+'.tmp'
  await writeFile(tmp,text,{flag:'wx',mode:0o600})
  try { await rename(tmp,file) } finally { await unlink(tmp).catch(()=>{}) }
}
async function load(file){
  try{
    const info=await lstat(file)
    if(!info.isFile()||info.size>2000000)throw Error('Invalid career history')
    return await readFile(file,'utf8')
  }catch(e){if(e.code!=='ENOENT')throw e;return null}
}
export async function prepare(file=historyFile,online=true,signal,get,day=today()){
  if(online&&typeof get!=='function')throw Error('Managed adapter required')
  const original=await load(file)
  const data=original===null?{samples:[]}:JSON.parse(original)
  const last=data.samples.at(-1)
  if(last?.date>day)throw Error('Future date in history')
  let warning='',changed=false
  if(online&&!(last?.date===day&&last.jj&&last.pracuj)){
    try{
      const row=await get(signal)
      if(row.date!==day||!row.jj||!row.pracuj)throw Error('Incomplete collection')
      if(last?.date===day)Object.assign(last,row)
      else data.samples.push(row)
      if(data.forecast)data.forecast=data.forecast.filter(x=>x.date>day)
      changed=true
    }catch(error){
      signal?.throwIfAborted()
      if(!last)throw error
      warning='Nie udało się odświeżyć obu portali. Raport z zapisanych danych z dnia '+last.date+'.'
    }
  }
  if(!data.samples.length)throw Error('No observations')
  return {data,warning,async commit(){
    if(!changed)return
    await mkdir(dirname(file),{recursive:true,mode:0o700})
    const lock=file+'.lock'
    await writeFile(lock,'',{flag:'wx',mode:0o600})
    try{
      if(await load(file)!==original)throw Error('History changed during collection')
      await save(file,JSON.stringify(data,null,2))
    }finally{await unlink(lock)}
  }}
}
