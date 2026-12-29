export const profiles=Object.freeze({
 qa:Object.freeze(['map','plan','custom','summary','watch']),
 security:Object.freeze(['audit','denied','watch']),
 intelligence:Object.freeze(['ai-research-radar'])
})
export function authorize(id,task,enabled,halted){
 if(!Object.hasOwn(profiles,id)||!profiles[id].includes(task)||!enabled||halted)
  throw new Error('Zadanie niedostępne dla tego profilu.')
}
export function manager(readers,halted,notify,period=15000){
 const jobs=new Map()
 function stop(id){
  const job=jobs.get(id)
  if(job){clearTimeout(job.timer);job.abort.abort();jobs.delete(id);notify(id,job.task,'Zatrzymano','')}
 }
 async function start(id,task,enabled){
  authorize(id,task,enabled,halted())
  if(jobs.has(id)||!['audit','summary','denied','watch','ai-research-radar'].includes(task))throw Error('Zadanie niedostępne.')
  const job={task,abort:new AbortController()}
  jobs.set(id,job)
  async function tick(){
   if(jobs.get(id)!==job)return
   if(halted())return stop(id)
   try{
    const result=await readers[id](task,job.abort.signal)
    if(jobs.get(id)!==job)return
    if(halted())return stop(id)
    if(task==='watch')job.timer=setTimeout(tick,period)
    else jobs.delete(id)
    notify(id,task,task==='watch'?'Monitoruje':'Gotowe',result)
   }catch{
    if(jobs.get(id)!==job)return
    jobs.delete(id);notify(id,task,'Błąd',id==='intelligence'?'Nie utworzono szkicu. Sprawdź komunikat przy źródłach.':'Odczyt niedostępny. Sprawdź pamięć lokalną.')
   }
  }
  notify(id,task,'W toku','')
  await tick()
 }
 return {start,stop,running:id=>jobs.has(id)}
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
