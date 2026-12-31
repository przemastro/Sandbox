import {readdir,readFile,writeFile,rename,unlink,mkdir,lstat} from 'node:fs/promises'
import {join,dirname} from 'node:path'
import {memory,weeklyLedger} from './memory.mjs'
import {calibration} from './forecast.mjs'
import {mergeArchive} from './archive.mjs'
import {homedir} from 'node:os'


export const folder=join(homedir(),'.asqo','career')
export const historyFile=join(folder,'career-history.json')
export const reportFile=join(folder,'Career-QA-IT.html')
export const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Warsaw'}).format(new Date())

export async function save(file,text,signal){
  await mkdir(dirname(file),{recursive:true,mode:0o700})
  const tmp=file+'.'+crypto.randomUUID()+'.tmp'
  await writeFile(tmp,text,{flag:'wx',mode:0o600})
  try { signal?.throwIfAborted();await rename(tmp,file) } finally { await unlink(tmp).catch(()=>{}) }
}
async function load(file){
  try{
    const info=await lstat(file)
    if(!info.isFile()||info.size>2000000)throw Error('Invalid career history')
    return await readFile(file,'utf8')
  }catch(e){if(e.code!=='ENOENT')throw e;return null}
}
export async function prepare(file=historyFile,online=true,signal,get,day=today(),details=false){
  if(online&&typeof get!=='function')throw Error('Managed adapter required')
  const original=await load(file)
  const data=original===null?{samples:[]}:JSON.parse(original)
  const dir=dirname(file)
  const store=await memory(dir,day,load,save)
  const files=await readdir(dir).catch(e=>{if(e.code==='ENOENT')return [];throw e})
  const imports=[]
  for(const name of files.filter(n=>/^career-archive(?:-\d{4})?\.json$/.test(n)).sort()){
    const doc=JSON.parse(await load(join(dir,name)))
    if(!Array.isArray(doc?.archive))throw Error('Invalid weekly import')
    imports.push(doc)
  }
  const archive=mergeArchive(data.archive===undefined?[]:data.archive,...imports.map(d=>d.archive))
  let uniqueBase
  for(const doc of imports){
    const base=calibration(doc.uniqueBase,archive)
    if(!base)continue
    if(uniqueBase&&JSON.stringify(base)!==JSON.stringify(uniqueBase))throw Error('Conflicting calibrations')
    uniqueBase=base
  }
  if(data.samples===undefined)data.samples=[]
  const last=data.samples.at(-1)
  const valid=j=>Number.isSafeInteger(j?.it)&&j.it>0&&j.it<=1e8&&Number.isSafeInteger(j.qa)&&j.qa>=0&&j.qa<=j.it
  const prior=data.samples.findLast(s=>valid(s.jj))
  if(last?.date>day)throw Error('Future date in history')
  let warning='',changed=false
  let market
  if(online&&(details||!(last?.date===day&&valid(last.jj)))){
    try{
      const row=await get(signal,details)
      if(row.date!==day||!valid(row.jj))throw Error('Incomplete collection')
      if(details&&row.market?.asOf===day&&row.market.total===row.jj.qa)market=row.market
      const jj={it:row.jj.it,qa:row.jj.qa}
      if(last?.date===day)last.jj=jj
      else data.samples.push({date:day,jj})
      changed=true
    }catch(error){
      signal?.throwIfAborted()
      if(!prior&&!archive.length&&!store.samples().length)throw error
      warning=!prior?'Nie udało się pobrać pomiaru dziennego.':'Nie udało się odświeżyć Just Join IT. Raport z zapisanych danych z dnia '+prior.date+'.'
    }
  }
  const daily=data.samples.filter(s=>valid(s.jj)).map(({date,jj})=>({date,jj:{it:jj.it,qa:jj.qa}}))
  const dates=new Map(store.samples().map(s=>[s.date,s]))
  const observed=new Map()
  for(const s of daily){
    const previous=observed.get(s.date)
    if(previous&&(previous.it!==s.jj.it||previous.qa!==s.jj.qa))throw Error('Conflicting daily observations')
    observed.set(s.date,s.jj)
    dates.set(s.date,s)
  }
  const samples=[...dates.values()].sort((a,b)=>a.date.localeCompare(b.date))
  const {replay,evidence,persist}=store.evaluate(market,samples,archive,uniqueBase)
  if(!samples.length&&!archive.length&&!evidence.observations.length&&!evidence.unscored.length)throw Error('No Just Join IT observations')
  const ledger=await weeklyLedger(dir,day,archive,load,save)
  evidence.weeklyOutlooks=ledger.summary
  evidence.inventory.weeklyForecasts=ledger.summary.total
  evidence.inventory.weeklyMatched=ledger.summary.matched
  return {rememberWeekly:ledger.remember,market:replay,evidence,persist,fresh:!!market,uniqueBase,data:{samples:samples.slice(-380),...(archive.length?{archive}:{})},warning,async commit(){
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
