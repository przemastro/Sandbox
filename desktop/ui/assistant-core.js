export const profiles=Object.freeze({
 qa:Object.freeze(['map','plan','custom','summary','watch']),
 security:Object.freeze(['audit','denied','watch']),
 intelligence:Object.freeze(['ai-research-radar'])
})
export function authorize(id,task,enabled,halted){
 if(!Object.hasOwn(profiles,id)||!profiles[id].includes(task)||!enabled||halted)
  throw new Error('Zadanie niedostępne dla tego profilu.')
}
export function manager(readers,halted,notify,period=15000,concurrency=3){
 if(!Number.isInteger(concurrency)||concurrency<1)throw Error('Invalid concurrency')
 const jobs=new Map(), history=[]
 let sequence=0, active=0
 const snapshot=j=>({id:j.id,profile:j.profile,task:j.task,priority:j.priority,status:j.status,createdAt:j.createdAt,startedAt:j.startedAt,finishedAt:j.finishedAt})
 function finish(j,status,label,result=''){
  clearTimeout(j.timer)
  j.status=status;j.finishedAt=Date.now()
  jobs.delete(j.profile)
  history.push(snapshot(j));if(history.length>1000)history.shift()
  j.resolve()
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
  if(halted())return
  while(active<concurrency){
   const j=[...jobs.values()].filter(j=>j.status==='queued').sort((a,b)=>b.priority-a.priority||a.order-b.order)[0]
   if(!j)return
   j.status='running';j.startedAt??=Date.now();active++
   void tick(j)
  }
 }
 async function tick(j){
  try{
   notify(j.profile,j.task,'W toku','')
   const result=await readers[j.profile](j.task,j.abort.signal)
   if(j.abort.signal.aborted||halted())finish(j,'cancelled','Zatrzymano')
   else if(j.task==='watch'){
    j.status='waiting'
    j.timer=setTimeout(()=>{if(jobs.get(j.profile)!==j)return;if(halted())return stop(j.profile);j.status='queued';pump()},period)
    j.resolve()
    notify(j.profile,j.task,'Monitoruje',result)
   }else finish(j,'completed','Gotowe',result)
  }catch{
   if(jobs.get(j.profile)===j){
    if(j.abort.signal.aborted||halted())finish(j,'cancelled','Zatrzymano')
    else finish(j,'failed','Błąd',j.profile==='intelligence'?'Nie utworzono szkicu. Sprawdź komunikat przy źródłach.':'Odczyt niedostępny. Sprawdź pamięć lokalną.')
   }
  }finally{active--;pump()}
 }
 async function start(id,task,enabled,priority=0){
  authorize(id,task,enabled,halted())
  if(jobs.has(id)||!['audit','summary','denied','watch','ai-research-radar'].includes(task)||!Number.isFinite(priority))throw Error('Zadanie niedostępne.')
  const order=++sequence
  let resolve
  const done=new Promise(r=>{resolve=r})
  const j={id:globalThis.crypto?.randomUUID?.()??Date.now()+'-'+order,profile:id,task,priority,order,status:'queued',createdAt:Date.now(),startedAt:null,finishedAt:null,abort:new AbortController(),resolve}
  jobs.set(id,j)
  notify(id,task,'W kolejce','')
  pump()
  await done
 }
 return {start,stop,running:id=>jobs.has(id),tasks:()=>[...jobs.values()].map(snapshot),history:()=>history.map(j=>({...j}))}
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
