import {annual} from './archive.mjs'
import {forecast} from './forecast.mjs'
import {charts,planError} from '../ui/report-plan.js'
import {privateText,safe} from '../ui/agent-contract.js'
import {mkdtemp,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createHash,randomUUID} from 'node:crypto'

const esc=s=>String(s??'—').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const table=(headers,rows)=>'<div class="scroll"><table><thead><tr>'+headers.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
const labels={weekly:'Tygodnie · pozycje QA',daily:'Dni · QA na tle IT',unique:'Unikalne ogłoszenia · pomiar',outlook:'Scenariusze dzienne',quality:'Błędy historyczne',limits:'Zakres analizy'}
const series=(rows,kind,color,title)=>{
 const width=Math.max(840,rows.length*82+80),step=(width-70)/rows.length
 const max=Math.max(1,...rows.map(r=>r[1]))
 let svg='',prev
 for(const [i,[date,value]] of rows.entries()){
  const x=52+(i+.5)*step,y=255-205*value/max
  if(kind==='line'){
   if(prev&&Date.parse(date)-Date.parse(prev.date)===86400000)svg+='<path stroke="'+color+'" stroke-width="3" d="M'+prev.x+' '+prev.y+' L'+x+' '+y+'"/>'
   svg+='<circle fill="'+color+'" cx="'+x+'" cy="'+y+'" r="5"/>'
  }else svg+='<rect fill="'+color+'" x="'+(x-18)+'" width="36" rx="4" y="'+y+'" height="'+(255-y)+'"/>'
  svg+='<text x="'+x+'" y="'+(y-12)+'">'+esc(value)+'</text><text x="'+x+'" y="279" font-size="12">'+esc(date)+'</text>'
  prev={x,y,date}
 }
 return '<h3>'+esc(title)+'</h3><div class="scroll"><svg role="img" aria-label="'+esc(title)+'" viewBox="0 0 '+width+' 300" style="min-width:'+width+'px"><path stroke="#d7e3ed" d="M40 255H'+width+'"/><g text-anchor="middle" fill="#163456">'+svg+'</g></svg></div>'
}
export function sources(draft){
 const {data:{samples,archive=[]},evidence:m,uniqueBase}=draft
 const points=new Map()
 for(const s of m.scans)if(s.complete)points.set(s.asOf,s.unique)
 for(const o of m.observations)if(o.metric==='unique')points.set(o.date,o.value)
 const unique=[...points].sort(([a],[b])=>a.localeCompare(b))
 const future=m.unscored.filter(f=>f.state==='pending'&&f.target>m.reviewDate)
 const weeklyForecast=[1,2].map(n=>forecast(archive,n)).filter(Boolean)
 if(weeklyForecast.length!==2)weeklyForecast.length=0
 const historical=weeklyForecast.some(p=>p.week.slice(0,7)<=m.reviewDate.slice(0,7))
 const refs=[...(archive.length?['weekly']:[]),...(samples.length?['daily']:[]),...(unique.length?['unique']:[]),
  ...(future.length?['outlook']:[]),...(m.scores.length||m.weeklyOutlooks?.matched?['quality']:[]),'limits']
 return {unique,future,descriptor:{refs,choices:Object.fromEntries(refs.map(k=>[k,charts[k]])),weeklyForecast,historical,calibrated:!!uniqueBase}}
}
export function illustrate(draft,plan){
 const {unique,future,descriptor}=sources(draft)
 if(!safe(plan?.summary,5500)||planError(plan.sections,descriptor.refs,privateText))throw Error('Invalid plan')
 const {data:{archive=[],samples},uniqueBase,evidence:m}=draft
 const blocks={
  weekly:()=> (descriptor.historical?'<p><strong>Projekcja archiwalna.</strong> Horyzont liczony od ostatniego tygodnia w archiwum. Nie jest to prognoza na okres po dacie raportu.</p>':'')+annual(archive,uniqueBase).html,
  daily:kind=>(kind==='table'?'':series(samples.map(s=>[s.date,s.jj.qa]),kind,'#007f83','Licznik QA · pozycje'))+
   table(['Dzień','IT','QA','Udział QA'],samples.map(s=>[s.date,s.jj.it,s.jj.qa,(100*s.jj.qa/s.jj.it).toFixed(2)+'%'])),
  unique:kind=>(kind==='table'?'':series(unique,kind,'#7148bb','Unikalne ogłoszenia · szt.'))+table(['Dzień','Unikalne'],unique),
  outlook:kind=>(kind==='bars'?['unique','qa'].map(metric=>{
   const values=future.filter(f=>f.metric===metric)
   return values.length?series(values.map(f=>[f.target,f.value]),kind,'#ce6516',metric==='qa'?'Prognoza · pozycje QA':'Prognoza · unikalne ogłoszenia'):''
  }).join(''):'')+table(['Miara','Źródło','Baza','Cel','Dni','Prognoza','Zakres'],future.map(f=>[f.metric==='qa'?'Pozycje':'Unikalne',f.source==='import'?'Import':'Aktywne publikacje',f.issued,f.target,f.horizon,f.value,f.range?.join(' – ')])),
  quality:()=>table(['Miara','Metoda','Horyzont','Próba','MAE','Odchylenie'],[...m.scores.map(s=>[s.metric,s.source,s.horizon+' dni',s.n,s.mae.toFixed(1),s.bias.toFixed(1)]),
   ...(m.weeklyOutlooks?.scores||[]).filter(s=>s.n).map(s=>['QA','Tygodniowa',s.slots+' poz.',s.n,s.mae.toFixed(1),null])])+'<p>MAE to średni błąd bezwzględny. Odchylenie to średnia różnica prognozy i pomiaru. Małe próby ograniczają wiarygodność.</p>',
  limits:()=>''
 }
 const order=plan.sections.slice()
 for(const basis of descriptor.refs)if(basis!=='limits'&&!order.some(s=>s.basis===basis))order.push({basis,heading:labels[basis],finding:'',chart:charts[basis][0]})
 const schedule=m.scans?.at(-1)
 const coverage=schedule?'<h3>Terminy z odczytu '+esc(schedule.asOf)+'</h3><p>'+(schedule.complete?'Pełny odczyt':'Odczyt częściowy · tylko próba')+'</p>'+
 table(['Pozycje QA','Unikalne w próbie','Wygasają do 7 dni','Wygasają do 14 dni','Publikacje D−7…D−1','Publikacje D−14…D−8'],[[schedule.total,schedule.unique,schedule.scheduled7,schedule.scheduled14,schedule.activePublications?.[0],schedule.activePublications?.[1]]]):''
 const sections=order.map((s,i)=>'<section><small>'+String(i+1).padStart(2,'0')+' / '+labels[s.basis]+'</small><h2>'+esc(s.heading)+'</h2><p>'+esc(s.finding)+'</p>'+blocks[s.basis](s.chart)+'</section>').join('')
 const absent=[!archive.length&&'brak archiwum tygodniowego',!samples.length&&'brak dziennych liczników IT i QA',!unique.length&&'brak dokładnych odczytów unikalnych ogłoszeń',!future.length&&'brak przyszłych prognoz dziennych',!descriptor.weeklyForecast.length&&'za mało porównywalnych tygodni do projekcji'].filter(Boolean)
 return `<!doctype html><html lang="pl"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Career · Just Join IT</title><style>
 *{box-sizing:border-box}body{margin:0;background:#f1f6fa;color:#102b46;font:16px/1.55 system-ui}main{max-width:1670px;margin:auto;padding:3vw}header,section,footer{margin-bottom:20px;background:white;border-radius:18px;padding:clamp(18px,3vw,44px);border:1px solid #dfe9ef;overflow-wrap:anywhere}
 header{border-top:6px solid #007f91}small{color:#006d71;font-weight:750;letter-spacing:.09em}h1{font-size:clamp(30px,4vw,60px);letter-spacing:-.045em}h1,h2,h3{line-height:1.15;margin:16px 0}h2{font-size:28px}p{max-width:96ch;color:#37536c;white-space:pre-line}.scroll{overflow:auto}svg{display:block;width:100%}table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}th,td{text-align:right;padding:10px;border-bottom:1px solid #dee8ef;white-space:nowrap}th:first-child,td:first-child{text-align:left}th{background:#edf5f8}details{margin:16px 0}summary{cursor:pointer}footer{border-left:5px solid #ce6516}
 </style><main><header><small>ASQO / CAREER · ${esc(m.reviewDate)} · EUROPE/WARSAW</small><h1>Just Join IT · rynek QA</h1><p>${esc(plan.summary)}</p></header>${sections}
 <footer><h2>Jak czytać dane</h2>${coverage}<p>${esc(absent.join(' · '))}</p><p>Testing, wszystkie lokalizacje. Jedno ogłoszenie może odpowiadać wielu pozycjom. Brak pomiaru nie oznacza zera. Harmonogram wygaśnięć nie przesądza o zamknięciu. Publikacje nadal aktywnych ofert pomijają oferty już usunięte. Zakresy scenariuszy nie są gwarancją. Dane dotyczą jednego portalu.</p></footer></main></html>`
}

// File staging never accepts paths from IPC. Serve only immutable bytes, not a path.
export function artifacts(root=tmpdir()){
 const jobs=new Map()
 const forget=run=>{const job=jobs.get(run);if(job)clearTimeout(job.timer);jobs.delete(run)}
 function bind(run,ticket,draft){
  if(typeof run!=='string'||!/^[a-f0-9-]{36}$/.test(run)||jobs.has(run)||jobs.size>=32)throw Error('Unavailable')
  const timer=setTimeout(()=>forget(run),900000)
  timer.unref()
  jobs.set(run,{ticket,draft,timer})
  return sources(draft).descriptor
 }
 async function handle(op,id,signal){
  signal.throwIfAborted()
  const run=id.runId,job=jobs.get(run)
  if(!job||id.ticket!==job.ticket)throw Error('Denied')
  if(op==='career-drop'){forget(run);return true}
  if(op==='career-render'&&job.draft){
   const draft=job.draft
   delete job.draft
   const bytes=Buffer.from(illustrate(draft,id.plan))
   if(bytes.length>2097152)throw Error('Too large')
   const dir=await mkdtemp(join(root,'asqo-report-'))
   try{await writeFile(join(dir,'report.html'),bytes,{mode:0o600,flag:'wx',signal})}
   finally{await rm(dir,{recursive:true,force:true})}
   signal.throwIfAborted()
   if(jobs.get(run)!==job)throw Error('Expired')
   job.bytes=bytes
   job.artifact={id:randomUUID(),bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')}
   return job.artifact
  }
  const {offset,artifactId}=id
  if(op!=='career-chunk'||!job.bytes||job.artifact.id!==artifactId||!Number.isInteger(offset)||offset<0||offset>=job.bytes.length||offset%24576)throw Error('Denied')
  return job.bytes.subarray(offset,offset+24576).toString('base64')
 }
 return {bind,handle,clear:()=>{for(const run of jobs.keys())forget(run)}}
}
