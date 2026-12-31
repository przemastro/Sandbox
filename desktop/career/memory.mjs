import {join} from 'node:path'
import {mkdir,writeFile,unlink} from 'node:fs/promises'
import {slot} from './forecast.mjs'
const check=ok=>{if(!ok)throw Error('Invalid or conflicting Career evidence')}
const count=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e8
const date=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().startsWith(d)
const shift=(d,n)=>new Date(Date.parse(d)+86400000*n).toISOString().slice(0,10)
const fields=(o,keys)=>check(o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>keys.includes(k)))
const metric=m=>['qa','unique'].includes(m)
function insert(map,key,row){
 if(map.has(key))check(JSON.stringify(map.get(key))===JSON.stringify(row))
 else map.set(key,row)
}
function snapshot(m,it){
 const {asOf,total,unique,complete,activePublications:w}=m
 check(date(asOf)&&count(it)&&count(total)&&total<=it&&typeof complete==='boolean'&&(count(unique)||(!complete&&unique==null)))
 const r={asOf,it,total,complete,unique:unique||null}
 if(complete)check(unique>0&&unique<=total)
 if(unique){
  check(Array.isArray(w)&&w.length===2&&w.every(count)&&w[0]+w[1]<=unique)
  r.activePublications=w
  for(const n of [7,14]){
   const scheduled=m['scheduled'+n]??m['observedExpiry'+n]
   check(count(scheduled)&&scheduled<=unique)
   r['scheduled'+n]=scheduled
  }
  check(r.scheduled7<=r.scheduled14)
 }
 return r
}
function asMarket(r){
 if(!r)return
 const m={asOf:r.asOf,total:r.total,unique:r.unique,complete:r.complete,activePublications:r.activePublications,issue:r.complete?null:'coverage'}
 for(const n of [7,14]){
  const exp=r['scheduled'+n]
  m['observedExpiry'+n]=exp
  if(!r.complete)continue
  m['expires'+n]=exp
  m['remaining'+n]=r.unique-exp
  const w=r.activePublications
  if(w.every(Boolean)){
   m['incoming'+n]=Math.round((w[0]+w[1])*n/14)
   m['range'+n]=[Math.min(...w)*n/7,Math.max(...w)*n/7]
  }
 }
 return m
}
function coverage(keys,weekly=false){
 const sorted=[...new Set(keys)].sort()
 const first=sorted[0]??null,last=sorted.at(-1)??null
 const index=weekly?slot:d=>Date.parse(d)/86400000
 return {first,last,count:sorted.length,gaps:first?index(last)-index(first)+1-sorted.length:null}
}
export function review(records,doc,samples,archive,base,day){
 fields(doc,['observations','forecasts','estimates','lessons'])
 const {observations=[],forecasts=[],estimates=[],lessons=[]}=doc
 check([observations,forecasts,estimates,lessons].every(a=>Array.isArray(a)&&a.length<=5000))
 const facts=new Map(),predictions=new Map(),estimated=new Map(),verified=new Map()
 const add=(metric,date,value)=>insert(facts,metric+date,{metric,date,value})
 for(const s of samples){
  check(date(s.date)&&s.date<=day)
  add('qa',s.date,s.jj.qa)
 }
 function predict(source,metric,issued,target,value,range=null){
  const horizon=(Date.parse(target)-Date.parse(issued))/86400000
  check(date(issued)&&issued<=day&&date(target)&&Number.isInteger(horizon)&&horizon>=1&&horizon<=365&&count(value))
  insert(predictions,source+metric+issued+target,{source,metric,issued,target,horizon,value,range})
 }
 for(const r of records){
  if(!r.complete)continue
  add('unique',r.asOf,r.unique)
  for(const f of r.predictions)predict('survivor_v1','unique',r.asOf,f.target,f.value,f.range)
 }
 for(const o of observations){
  fields(o,['metric','date','value'])
  check(metric(o.metric)&&date(o.date)&&o.date<=day&&count(o.value))
  add(o.metric,o.date,o.value)
 }
 for(const f of forecasts){
  fields(f,['metric','issued','target','value'])
  check(metric(f.metric))
  predict('import',f.metric,f.issued,f.target,f.value)
 }
 const weeks=new Map(archive.map(r=>[r.week,r.qa]))
 for(const e of estimates){
  fields(e,['week','value'])
  check(weeks.has(e.week)&&count(e.value)&&e.value<=weeks.get(e.week))
  insert(estimated,e.week,{week:e.week,value:e.value})
 }
 if(base)for(const {week,qa} of archive){
  if(week!==base.week)insert(estimated,week,{week,value:Math.round(qa*base.unique/base.total)})
 }
 for(const l of lessons){
  fields(l,['metric','from','to','finding','status'])
  check(metric(l.metric)&&date(l.from)&&date(l.to)&&l.from<l.to&&['verified','rejected','revoked'].includes(l.status))
  if(l.status!=='verified')continue
  const a=facts.get(l.metric+l.from),b=facts.get(l.metric+l.to)
  check(a&&b&&l.finding===(a.value===b.value?'flat':a.value<b.value?'increase':'decrease'))
  insert(verified,l.metric+l.from+l.to,{source:'JJIT',metric:l.metric,from:l.from,to:l.to,basis:[a.value,b.value],finding:l.finding,status:'verified'})
 }
 const errors=[],groups=new Map(),pending=[]
 for(const f of predictions.values()){
  const actual=facts.get(f.metric+f.target)?.value
  if(f.target>=day||actual===undefined){pending.push({...f,state:f.target>=day?'pending':'missing'});continue}
  const error=f.value-actual
  errors.push({...f,actual,error})
  const key=f.source+f.metric+f.horizon
  const g=groups.get(key)??{source:f.source,metric:f.metric,horizon:f.horizon,n:0,absolute:0,bias:0}
  g.n++;g.absolute+=Math.abs(error);g.bias+=error;groups.set(key,g)
 }
 const scores=[...groups.values()].map(({absolute,bias,...g})=>({...g,mae:absolute/g.n,bias:bias/g.n}))
 const recent=(rows,key,n)=>[...rows].sort((a,b)=>a[key].localeCompare(b[key])).slice(-n)
 for(const l of lessons)if(l.status!=='verified')verified.delete(l.metric+l.from+l.to)
 const complete=records.filter(r=>r.complete)
 const inventory={publications:coverage(records.filter(r=>r.activePublications).map(r=>r.asOf)),
  scheduled:coverage(records.filter(r=>r.scheduled7!==undefined).map(r=>r.asOf)),daily:coverage(samples.map(s=>s.date)),qa:coverage([...facts.values()].filter(o=>o.metric==='qa').map(o=>o.date)),weekly:coverage(weeks.keys(),true),
  unique:coverage([...facts.values()].filter(o=>o.metric==='unique').map(o=>o.date)),
  scans:coverage(records.map(r=>r.asOf)),complete:complete.length,partial:records.length-complete.length,
  estimates:estimated.size,lessons:verified.size,forecasts:predictions.size,matched:errors.length}
 return {inventory,reviewDate:day,source:'JJIT Testing / Warsaw',scans:records.slice(-4).map(({predictions,...r})=>r),observations:recent(new Map(observations.map(o=>[o.metric+o.date,o])).values(),'date',6),
  calibration:base,uniqueEstimates:recent(estimated.values(),'week',4),lessons:recent(verified.values(),'to',5),
  scores:scores.slice(-10),errors:recent(errors,'target',5),unscored:recent(pending,'target',4)}
}

// A forecast is frozen at acquisition. Never backfill it from an old observation.
function projection(row){
 const m=asMarket(row)
 return [7,14].flatMap(n=>{
  if(m['incoming'+n]===undefined)return []
  const left=m['remaining'+n]
  return [{target:shift(row.asOf,n),value:left+m['incoming'+n],range:m['range'+n].map(v=>v+left)}]
 })
}
export async function memory(dir,day,load,save){
 const file=join(dir,'career-scans-v1.json'),imports=join(dir,'career-evidence.json')
 const raw=await load(file),imported=await load(imports)
 const doc=JSON.parse(imported??'{}')
 const records=new Map()
 const saved=JSON.parse(raw??'[]')
 check(Array.isArray(saved)&&saved.length<=400)
 for(const s of saved){
  const row=snapshot(s,s.it)
  check(row.asOf<=day&&JSON.stringify(projection(row))===JSON.stringify(s.predictions))
  if(row.asOf>shift(day,-400))insert(records,row.asOf,{...row,predictions:s.predictions})
 }
 const list=()=>[...records.values()].sort((a,b)=>a.asOf.localeCompare(b.asOf))
 return {
  samples:()=>list().map(r=>({date:r.asOf,jj:{it:r.it,qa:r.total}})),
  evaluate(market,samples,archive,base){
   const last=samples.at(-1)
   if(market){
    check(market.asOf===day&&last?.date===day&&market.total===last.jj.qa)
    const row=snapshot(market,last.jj.it)
    const prior=records.get(day)
    const next={...row,predictions:projection(row)}
    if(prior&&!prior.complete&&row.complete)records.set(day,next)
    else insert(records,day,next)
   }
   const rows=list()
   const r=rows.at(-1)
   const matching=r&&r.asOf===last?.date&&r.total===last.jj.qa&&r.it===last.jj.it
   const evidence=review(rows,doc,samples,archive,base,day)
   return {evidence,replay:matching?asMarket(r):undefined,async persist(signal){
    if(!market)throw Error('Refresh required')
    signal.throwIfAborted()
    await mkdir(dir,{recursive:true,mode:0o700})
    const lock=file+'.lock'
    await writeFile(lock,'',{flag:'wx',mode:0o600})
    try{
     if(await load(file)!==raw||await load(imports)!==imported)throw Error('Evidence changed')
     signal.throwIfAborted()
     await save(file,JSON.stringify(rows),signal)
    }finally{await unlink(lock)}
   }}
  }
 }
}

// Ordinal month slots cannot be aligned to a calendar-day target.
// Only score forecasts issued before the target month once that month has ended.
export async function weeklyLedger(dir,day,archive,load,save){
 const path=join(dir,'career-weekly-outlooks.json')
 const raw=await load(path)
 const prior=JSON.parse(raw??'[]')
 check(Array.isArray(prior)&&prior.length<=240)
 const rows=new Map(),history=new Map(archive.map(r=>[r.week,r.qa]))
 const week=s=>typeof s==='string'&&/^\d{4}-(0[1-9]|1[012])-[1-5]$/.test(s)
 const key=r=>r.origin+'/'+r.target
 const scored=[]
 for(const r of prior){
  fields(r,['origin','issued','target','value','low','high'])
  check(date(r.issued)&&r.issued<=day&&week(r.origin)&&week(r.target)&&
   r.origin.slice(0,7)<=r.issued.slice(0,7)&&r.issued.slice(0,7)<r.target.slice(0,7)&&
   [1,2].includes(slot(r.target)-slot(r.origin))&&[r.value,r.low,r.high].every(count)&&r.low<=r.value&&r.value<=r.high)
  insert(rows,key(r),r)
 }
 for(const r of rows.values()){
  if(day.slice(0,7)<=r.target.slice(0,7)||!history.has(r.target))continue
  const actual=history.get(r.target)
  scored.push({...r,actual,error:r.value-actual,slots:slot(r.target)-slot(r.origin)})
 }
 const scores=[1,2].map(slots=>{
  const matching=scored.filter(r=>r.slots===slots)
  return {slots,n:matching.length,mae:matching.length?matching.reduce((n,r)=>n+Math.abs(r.error),0)/matching.length:null}
 })
 return {summary:{metric:'weeklyQA',total:rows.size,matched:scored.length,scores,errors:scored.slice(-2)},async remember(predictions,signal){
  const origin=archive.at(-1)?.week
  if(!origin||origin.slice(0,7)>day.slice(0,7))return
  const size=rows.size
  for(const p of predictions){
   if(p.week.slice(0,7)<=day.slice(0,7)||!week(p.week))continue
   const r={origin,issued:day,target:p.week,value:p.qa,low:p.low,high:p.high}
   if(!rows.has(key(r)))rows.set(key(r),r)
  }
  if(size===rows.size)return
  const lock=path+'.lock'
  await writeFile(lock,'',{flag:'wx',mode:0o600})
  try{
   if(await load(path)!==raw)throw Error('Weekly forecasts changed')
   await save(path,JSON.stringify([...rows.values()].slice(-240)),signal)
  }finally{await unlink(lock)}
 }}
}
