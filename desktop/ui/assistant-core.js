import {roadmap} from './assistant-plan.js'
const builtins={qa:['map','plan','custom','summary','watch'],security:['audit','denied','watch']}
export const profiles=Object.freeze(Object.fromEntries(roadmap.map(({id,skills})=>[
 id,Object.freeze([...(builtins[id]||[]),...skills.filter(name=>name!=='app-inspector')])
])))
export function authorize(id,task,enabled,halted){
 if(!Object.hasOwn(profiles,id)||!profiles[id].includes(task)||!enabled||halted)
  throw new Error('Zadanie niedostępne dla tego profilu.')
}
export function manager(readers,halted,notify,period=15000,concurrency=3,options={}){
 if(!Number.isInteger(concurrency)||concurrency<1)throw Error('Invalid concurrency')
 const jobs=new Map(), history=[]
 let sequence=0, active=0
 const snapshot=j=>({id:j.id,profile:j.profile,task:j.task,priority:j.priority,status:j.status,createdAt:j.createdAt,startedAt:j.startedAt,finishedAt:j.finishedAt})
 const historyKey='asqo.task-history.v1'
 const terminal=['completed','failed','cancelled','blocked','partial']
 try{
  const saved=JSON.parse(options.storage?.getItem(historyKey)||'[]')
  if(Array.isArray(saved))for(const j of saved.slice(-1000)){
   if(j && typeof j.id==='string' && j.id.length<=64 && Object.hasOwn(profiles,j.profile)
    && profiles[j.profile].includes(j.task) && terminal.includes(j.status)
    && Number.isFinite(j.priority) && Number.isFinite(j.createdAt)
    && (j.startedAt===null||Number.isFinite(j.startedAt)) && Number.isFinite(j.finishedAt))history.push(snapshot(j))
  }
 }catch{options.storageError?.()}
 function finish(j,status,label,result=''){
  clearTimeout(j.timer)
  j.status=status;j.finishedAt=Date.now()
  jobs.delete(j.profile)
  history.push(snapshot(j));if(history.length>1000)history.shift()
  try{options.storage?.setItem(historyKey,JSON.stringify(history))}catch{options.storageError?.()}
  j.resolve(snapshot(j))
  notify(j.profile,j.task,label,result)
 }
 function stop(id){
  const j=jobs.get(id)
  if(!j||j.status==='cancelling')return
  clearTimeout(j.timer)
  if(j.status==='running'){
   j.status='cancelling';j.abort.abort()
   notify(id,j.task,'Zatrzymywanie','')
  }else{
   j.abort.abort();finish(j,'cancelled','Zatrzymano')
  }
  pump()
 }
 function pump(){
  if(halted()){
   for(const j of [...jobs.values()])if(j.status==='queued'||j.status==='waiting')finish(j,'cancelled','Zatrzymano')
   return
  }
  while(active<concurrency&&!halted()){
   const j=[...jobs.values()].filter(j=>j.status==='queued').sort((a,b)=>b.priority-a.priority||a.order-b.order)[0]
   if(!j)return
   j.status='running';j.startedAt??=Date.now();active++
   void tick(j)
  }
 }
 async function tick(j){
  try{
   if(j.task!=='watch'||!j.polled)notify(j.profile,j.task,'W toku','')
   j.polled=true
   if(halted()||j.abort.signal.aborted||options.enabled?.(j.profile)===false)return finish(j,'cancelled','Zatrzymano')
   const result=await (j.execute?j.execute(j.abort.signal):readers[j.profile](j.task,j.abort.signal))
   if(j.abort.signal.aborted||halted())finish(j,'cancelled','Zatrzymano')
   else if(j.execute){
    const status=terminal.includes(result)?result:'failed'
    finish(j,status,{completed:'Gotowe',failed:'Błąd',cancelled:'Zatrzymano',blocked:'Zablokowano',partial:'Niepełne'}[status])
   }else if(j.task==='watch'){
    j.status='waiting'
    j.timer=setTimeout(()=>{if(jobs.get(j.profile)!==j)return;if(halted())return stop(j.profile);j.order=++sequence;j.status='queued';pump()},period)
    j.resolve()
    notify(j.profile,j.task,'Monitoruje',result)
   }else finish(j,'completed','Gotowe',result)
  }catch{
   if(jobs.get(j.profile)===j){
    if(j.abort.signal.aborted||halted())finish(j,'cancelled','Zatrzymano')
    else finish(j,'failed','Błąd',j.execute?'Błąd misji QA.':!['watch','summary','audit','denied','ai-research-radar'].includes(j.task)?'Sprawdź dane i zatwierdzenie skilla.':j.profile==='intelligence'?'Nie utworzono szkicu. Sprawdź komunikat przy źródłach.':'Odczyt niedostępny. Sprawdź pamięć lokalną.')
   }
  }finally{active--;pump()}
 }
 function start(id,task,enabled,priority=0){return enqueue(id,task,enabled,priority)}
 async function mission(task,enabled,execute,priority=0){
  if(!['map','plan','custom'].includes(task)||typeof execute!=='function')throw Error('Invalid QA mission')
  return enqueue('qa',task,enabled,priority,execute)
 }
 async function enqueue(id,task,enabled,priority,execute){
  authorize(id,task,enabled,halted())
  if(jobs.has(id)||(!execute&&(['map','plan','custom'].includes(task)||typeof readers[id]!=='function'))||!Number.isFinite(priority))throw Error('Zadanie niedostępne.')
  const order=++sequence
  let resolve
  const done=new Promise(r=>{resolve=r})
  const j={id:globalThis.crypto?.randomUUID?.()??Date.now()+'-'+order,profile:id,task,execute,priority,order,status:'queued',createdAt:Date.now(),startedAt:null,finishedAt:null,abort:new AbortController(),resolve}
  jobs.set(id,j)
  if(active>=concurrency)notify(id,task,'W kolejce','')
  pump()
  return done
 }
 return {start,mission,stop,running:id=>jobs.has(id),tasks:()=>[...jobs.values()].map(snapshot),history:()=>history.map(j=>({...j}))}
}
export function auditSummary(rows,task){
 const denied=rows.filter(r=>r.decision==='DENY')
 if(!rows.length)return 'Brak wpisów w lokalnym dzienniku ASQO.'
 const selected=task==='denied'?denied:rows
 const counts=new Map()
 for(const {area} of selected)counts.set(area,(counts.get(area)||0)+1)
 return 'Wpisy: '+rows.length+' · odmowy: '+denied.length+' · zatrzymania: '+rows.filter(r=>r.decision==='STOP').length+
  '\n'+(selected.length?[...counts].map(([a,n])=>a+': '+n).join('   ·   '):'Brak odmów.')+
  '\nOdmowa oznacza decyzję reguły ASQO, nie dowód ataku.'
}
export function qaSummary(storage){
 let count=0,errors=0,skipped=0
 for(const key of Object.keys(storage)){
  if(!key.startsWith('qa-run-history:'))continue
  try{
   const r=JSON.parse(storage.getItem(key))
   if(typeof r?.status!=='string'){skipped++;continue}
   count++
   if(/fail|error|blocked|inconclusive|stopped/i.test(r.status))errors++
  }catch{skipped++}
 }
 return 'Zapisane przebiegi: '+count+' · do sprawdzenia: '+errors+' · pominięte rekordy: '+skipped
}
