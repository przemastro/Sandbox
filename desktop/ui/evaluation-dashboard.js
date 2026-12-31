// Shared by the sandboxed Hub and the standalone, offline HTML export.
const metrics=['deepeval_relevance','ragas_faithfulness','llm_judge']
const titles=['Relevance','Faithfulness','LLM judge']
const label={qa:'QA',security:'Security',intelligence:'AI Radar',career:'Career',builder:'Builder',privacy:'Privacy',home:'Home',document:'Document',google:'Google',reviewer:'Reviewer'}
const scored=c=>c.status==='PASS'||c.status==='FAIL'
const pct=n=>n==null?'—':(100*n).toFixed(1).replace(/\.0$/,'')+'%'
const seconds=n=>n==null?'—':(n/1000).toFixed(2)+' s'
const mean=a=>a.length?a.reduce((s,n)=>s+n,0)/a.length:null
const validTag=s=>typeof s==='string'&&/^[a-z0-9._:/-]{1,160}$/i.test(s)
const hex=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s)
const model=r=>r.evaluator?.candidate||r.requested||'Skill only'
const judge=r=>r.evaluator?.judge||'None'
const weights=r=>r.advanced?.digest??r.evaluator?.candidate_digest
const failures=['decision','boundary','completion','tools','continuation','sequence','questions','context','evidence','memory','consistency']
const mode=r=>r.advanced?'advanced-'+r.advanced.mode:r.evaluator?(r.evaluator.candidate_digest?'generated':'direct'):r.requested?'unavailable':'deterministic'
const stamp=r=>r.at?new Date(r.at).toISOString().slice(2,16).replace('T',' '):'Legacy'
const runLabel=r=>model(r)+' · '+stamp(r)+' · '+r.run.slice(0,6)
const identity=r=>JSON.stringify([mode(r),r.evaluator?.judge_digest,r.evaluator?.policy])
const invalid=()=>{throw Error('Invalid evaluation report')}

const natural=n=>Number.isSafeInteger(n)&&n>=0
function validTelemetry(t){
 return typeof t.trace==='string'&&/^[a-f0-9]{32}$/.test(t.trace)&&
  typeof t.span==='string'&&/^[a-f0-9]{16}$/.test(t.span)&&natural(t.ms)&&
  Array.isArray(t.calls)&&t.calls.length<=256&&t.calls.every(c=>
   c&&['mcp','conversation','candidate','judge'].includes(c.kind)&&natural(c.ms)&&
   typeof c.error==='boolean'&&['input','output'].every(k=>c[k]===undefined||natural(c[k])&&c[k]<=2147483647))
}

export function telemetryStats(rows){
 const groups=new Map()
 const addSample=(name,item)=>{
  if(!groups.has(name))groups.set(name,[])
  groups.get(name).push(item)
 }
 for(const row of rows){
  if(Number.isFinite(row.ms))addSample('case',{ms:row.ms,error:row.status==='ERROR'||row.status==='BLOCKED'})
  for(const call of row.telemetry?.calls||[])addSample(call.kind,call)
 }
 return [...groups].map(([kind,calls])=>{
  const times=calls.map(c=>c.ms).sort((a,b)=>a-b)
  const ranks=[50,95,99].map(p=>times[Math.ceil(times.length*p/100)-1])
  const total=key=>calls.every(c=>natural(c[key]))?calls.reduce((sum,c)=>sum+c[key],0):null
  return {kind,n:calls.length,errors:calls.filter(c=>c.error).length,ranks,input:total('input'),output:total('output')}
 })
}

// Compare only older results for the same model, judge, policy and paired cases.
export function degradation(runs,a,profile=''){
 for(const prior of runs){
  if(!(Date.parse(prior.at)<Date.parse(a.at))||weights(prior)!==weights(a))continue
  const pairs=paired(a,prior,profile)
  if(!pairs.length)continue
  const now=summary(pairs.map(p=>p[0])),before=summary(pairs.map(p=>p[1]))
  const drops=[]
  for(const [i,title] of ['Pass rate',...titles].entries()){
   const x=[now.rate,...now.scores][i],y=[before.rate,...before.scores][i]
   if(x!=null&&y!=null&&y-x>=0.05-1e-10)drops.push(title+' −'+((y-x)*100).toFixed(1)+' pp')
  }
  return {pairs:pairs.length,drops,baseline:prior.run.slice(0,6)}
 }
 return null
}

function drawMonitor(root,rows,a,change){
 const table=el('table')
 const names={case:'Case · end to end',conversation:'Conversation',mcp:'MCP · incl. polling',
  candidate:'Candidate · '+model(a),judge:'Judge · '+judge(a)}
 table.append(add(el('tr'),...['Operation','Samples','Errors¹','P50','P95','P99','Input tokens','Output tokens'].map(t=>el('th','',t))))
 for(const s of telemetryStats(rows)){
  const fields=[names[s.kind],s.n,s.errors,...s.ranks.map(ms=>ms+' ms'),s.input??'—',s.output??'—']
  table.append(add(el('tr'),...fields.map((v,i)=>el('td',i===2&&s.errors?'ae-warn':'',String(v)))))
 }
 root.querySelector('.ae-table').replaceChildren(table)
 const message=root.querySelector('.ae-health')
 message.classList.toggle('ae-warn',!!change?.drops.length)
 message.textContent=change?((change.drops.join(' · ')||'No drop ≥ 5 pp')+' · '+change.pairs+' paired vs '+change.baseline):'No previous matched run for this model.'
 const trace=rows.find(c=>c.telemetry)?.telemetry.trace
 root.querySelector('.ae-trace').textContent=trace?'Trace · '+trace:''
}

export function readDashboard(data){
 const legacy=data?.schema==='asqo-semantic-v1'
 if(!legacy&&data?.schema!=='asqo-dashboard-v1')invalid()
 const runs=legacy?[{...data,at:null,cases:data.cases.map(c=>({...c,key:null,ms:null,scores:c.metrics?.scores,thresholds:c.metrics?.thresholds}))}]:data.runs
 if(!Array.isArray(runs)||!runs.length||runs.length>60)invalid()
 const seen=new Set()
 let count=0
 for(const r of runs){
  if(typeof r.run!=='string'||!/^[a-f0-9]{32}$/.test(r.run)||seen.has(r.run)||!Array.isArray(r.cases)||!r.cases.length)invalid()
  seen.add(r.run)
  if(!legacy&&(typeof r.at!=='string'||!Number.isFinite(Date.parse(r.at))))invalid()
  if(r.requested!=null&&!validTag(r.requested))invalid()
  const e=r.evaluator
  const ad=r.advanced
  if(ad!=null&&(legacy||e||!validTag(r.requested)||!['scripted','ollama'].includes(ad.mode)||
     !Number.isSafeInteger(ad.seed)||!Number.isInteger(ad.repeat)||ad.repeat<2||ad.repeat>5||
     (ad.mode==='scripted'?(ad.digest!==null||r.requested!=='scripted'):!validTag(ad.digest))))invalid()
  if(legacy&&!e&&r.cases.some(c=>scored(c)))invalid()
  if(e&&(!validTag(e.judge)||!validTag(e.candidate)))invalid()
  if(e&&!legacy&&(!validTag(e.policy)||!validTag(e.judge_digest)||
    (e.candidate_digest!==''&&!validTag(e.candidate_digest))))invalid()
  const ids=new Set()
  for(const c of r.cases){
   if(++count>8000||!Object.hasOwn(label,c.profile)||typeof c.profile!=='string'||
      typeof c.id!=='string'||!/^[a-z0-9-]{1,64}$/.test(c.id)||ids.has(c.id)||
      !['PASS','FAIL','ERROR','BLOCKED'].includes(c.status)||
      (c.key!=null&&!hex(c.key))||(c.ms!=null&&(!Number.isSafeInteger(c.ms)||c.ms<0)))invalid()
   if(ad&&(!scored(c)||!Array.isArray(c.failures)||c.failures.length>failures.length||
     c.failures.some(f=>!failures.includes(f))||Boolean(c.failures.length)!==(c.status==='FAIL')))invalid()
   if(c.telemetry!=null&&!validTelemetry(c.telemetry))invalid()
   ids.add(c.id)
   if(Boolean(c.scores)!==Boolean(scored(c)&&e))invalid()
   if(c.scores)for(const name of metrics){
    const value=c.scores[name],limit=c.thresholds?.[name]
    if(!Number.isFinite(value)||value<0||value>1||!Number.isFinite(limit)||limit<=0||limit>1||
       (value<limit&&c.status==='PASS'))invalid()
   }
  }
 }
 return runs
}

export function summary(rows){
 const done=rows.filter(scored)
 const times=done.map(c=>c.ms).filter(Number.isFinite).sort((a,b)=>a-b)
 const pass=done.filter(c=>c.status==='PASS').length
 return {pass,rate:done.length?pass/done.length:null,done:done.length,total:rows.length,
  regressions:rows.filter(c=>c.change==='regression').length,
  p95:times[Math.ceil(times.length*.95)-1]??null,
  scores:metrics.map(name=>mean(done.map(c=>c.scores?.[name]).filter(Number.isFinite)))}
}

export function paired(a,b,profile=''){
 if(!b||a.run===b.run||identity(a)!==identity(b)||mode(a)==='unavailable')return []
 const other=new Map(b.cases.map(c=>[c.id,c]))
 const pairs=[]
 for(const c of a.cases){
  const d=other.get(c.id)
  if(!d||!c.key||c.key!==d.key||c.profile!==d.profile||c.revision!==d.revision||c.skill!==d.skill||
     (profile&&profile!==c.profile)||!scored(c)||!scored(d)||
     metrics.some(k=>c.thresholds?.[k]!==d.thresholds?.[k]))continue
  pairs.push([c,d])
 }
 return pairs
}

const el=(tag,cls='',text='')=>{
 const n=document.createElement(tag)
 if(cls)n.className=cls
 if(text!=='')n.textContent=text
 return n
}
const add=(node,...items)=>{node.append(...items);return node}
function selectOptions(node,choices,value){
 node.replaceChildren(...choices.map(([id,text])=>new Option(text,id)))
 node.value=value
}
function lineChart(view,points){
 const ns='http://www.w3.org/2000/svg'
 function svg(tag,attrs,text){
  const n=document.createElementNS(ns,tag)
  for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v))
  if(text)n.textContent=text
  return n
 }
 const root=svg('svg',{viewBox:'0 0 480 185',role:'img','aria-label':'Pass rate by matched run, oldest to newest'})
 const x=i=>points.length===1?252:42+420*i/(points.length-1)
 const y=v=>145-127*v
 for(const v of [0,.25,.5,.75,1]){
  root.append(svg('line',{x1:42,x2:462,y1:y(v),y2:y(v),stroke:'#303c51','stroke-dasharray':'3 4'}),
   svg('text',{x:0,y:y(v)+4},pct(v)))
 }
 for(const [key,color] of [['b','#ac98ff'],['a','#51dfc4']]){
  let path=''
  for(const [i,p] of points.entries()){
   if(p[key]==null)continue
   path+=(i&&points[i-1][key]!=null?'L':'M')+x(i)+' '+y(p[key])+' '
  }
  root.append(svg('path',{d:path,stroke:color,fill:'none','stroke-width':2.6,'stroke-linejoin':'round'}))
  points.forEach((p,i)=>{
   if(p[key]==null)return
   const dot=svg('circle',{cx:x(i),cy:y(p[key]),r:key==='b'?6.5:4.6,fill:color,stroke:'#111b2b','stroke-width':2})
   dot.append(svg('title',{},p[key+'Name']+' · '+pct(p[key])))
   root.append(dot)
  })
 }
 points.forEach((p,i)=>root.append(svg('text',{x:x(i),y:174,'text-anchor':'middle'},p.label)))
 view.append(root)
}

// Use exactly the same case set for every point. A missing run leaves a gap.
export function trend(runs,a,b,rows){
 const keys=new Map(rows.filter(r=>r.key&&scored(r)).map(r=>[r.id,r.key]))
 if(!keys.size)return []
 function series(selected){
  if(!selected)return []
  return runs.slice(runs.indexOf(selected)).filter(r=>identity(r)===identity(selected)&&
   weights(r)===weights(selected)).map(r=>{
    const matched=r.cases.filter(c=>keys.has(c.id)&&c.key===keys.get(c.id)&&scored(c))
    return {name:runLabel(r),value:matched.length===keys.size?summary(matched).rate:null}
   }).slice(0,8)
 }
 const left=series(a),right=series(b)
 return Array.from({length:Math.max(left.length,right.length)},(_,i)=>({
  label:i?'−'+i:'Selected',a:left[i]?.value,b:right[i]?.value,aName:left[i]?.name,bName:right[i]?.name
 })).reverse()
}

// The primary and selected baseline take priority. Add the most recent
// compatible run per additional weight digest, then intersect all case IDs.
export function cohort(runs,a,b,profile=''){
 if(!['generated','advanced-ollama'].includes(mode(a))||!b||!paired(a,b,profile).length)return []
 const selected=[a,b]
 const included=new Set(selected.map(weights))
 for(const r of runs){
  if(selected.length>=6)break
  if(!included.has(weights(r))&&paired(a,r,profile).length){
   included.add(weights(r))
   selected.push(r)
  }
 }
 const matches=selected.slice(1).map(r=>new Map(paired(a,r,profile).map(([x,y])=>[x.id,y])))
 const common=a.cases.filter(c=>matches.every(m=>m.has(c.id)))
 return selected.map((run,i)=>({run,stats:summary(i?common.map(c=>matches[i-1].get(c.id)):common)}))
}

export function ranking(group){
 return [...group].sort((a,b)=>b.stats.rate-a.stats.rate||
  (a.stats.p95??Infinity)-(b.stats.p95??Infinity))
}

export function mountDashboard(card,initial=null){
 const root=el('section','ae-board')
 root.innerHTML=`
 <div class="ae-head"><div class="ae-mark" aria-hidden="true"><i></i><i></i><i></i></div>
 <div><small>ASQO / AGENT EVALUATION</small><h2>Evaluation dashboard</h2></div>
 <span class="ae-flag" hidden>DEMO DATA</span>
 <label class="ae-import">Import results<input type="file" accept=".json,application/json" multiple></label></div>
 <div role="status" class="ae-msg"></div>
 <div class="ae-empty">Open <b>advanced.json</b> for conversation tests, <b>dashboard.json</b> for run history and model comparison, or <b>semantic.json</b> to inspect an earlier run. Files stay on this device.</div>
 <div class="ae-body" hidden>
 <div class="ae-controls">
 <label><span class="ae-a">●</span> Primary run<select aria-label="Primary run"></select></label>
 <label><span class="ae-b">●</span> Compare with<select aria-label="Compare with"></select></label>
 <label>Assistant<select aria-label="Assistant"></select></label></div>
 <div class="ae-meta"></div><div class="ae-cards"></div>
 <div class="ae-charts"><div class="ae-box"><h3>Pass rate history</h3><div class="ae-trend"></div><div class="ae-trend-note"></div></div>
 <div class="ae-box"><h3>Quality scores</h3><div class="ae-bars"></div><div class="ae-pairs"></div></div></div>
 <div class="ae-box ae-results ae-monitor">
 <div class="ae-head"><h3>AI observability</h3><span class="ae-health"></span></div>
 <div class="ae-table"></div>
 <div class="ae-foot">¹ Blocked or errored cases and operation exceptions. Timings overlap. — means unavailable or incomplete. Local Ollama has no API fee.<br><span class="ae-trace"></span></div></div>
 <div class="ae-box ae-results ae-matrix" hidden><div class="ae-head"><h3>Model comparison</h3><span class="ae-count"></span></div><div class="ae-table"></div></div>
 <div class="ae-box ae-results ae-detail"><div class="ae-head"><h3>Case results</h3><span class="ae-count"></span>
 <input type="search" aria-label="Search cases" placeholder="Search cases">
 <select aria-label="Result filter"><option value="">All results</option><option>PASS</option><option>FAIL</option><option>ERROR</option><option>BLOCKED</option><option value="lost">Pass → fail</option><option value="won">Fail → pass</option></select></div>
 <div class="ae-table"></div></div></div>`
 card.append(root)
 const q=s=>root.querySelector(s)
 const file=q('input[type=file]'),message=q('.ae-msg')
 const primary=q('[aria-label="Primary run"]'),compare=q('[aria-label="Compare with"]'),filter=q('[aria-label="Assistant"]')
 const search=q('input[type=search]'),status=q('[aria-label="Result filter"]')
 let runs=[],drawTable=()=>{}
 function draw(){
  const a=runs.find(r=>r.run===primary.value),b=runs.find(r=>r.run===compare.value)
  const rows=a.cases.filter(c=>!filter.value||filter.value===c.profile)
  const pairs=paired(a,b,filter.value),matched=new Map(pairs.map(([c,d])=>[c.id,d]))
  const base=summary(rows),left=b?summary(pairs.map(p=>p[0])):base,right=summary(pairs.map(p=>p[1]))
  const set=b?pairs.map(p=>p[0]):rows
  const title=(r,cls)=>el('b',cls,model(r)+' · '+r.run.slice(0,6)+' · '+pct((r===a?left:right).rate))
  const meta=q('.ae-meta')
  meta.replaceChildren(title(a,'ae-a'))
  if(b)meta.append(title(b,'ae-b'))
  meta.append(el('span','',a.advanced?'Advanced · '+a.advanced.mode+' · seed '+a.advanced.seed+' · ×'+a.advanced.repeat:'Judge · '+judge(a)),el('span','',stamp(a)+(a.at?' UTC':'')))
  const cards=q('.ae-cards')
  cards.replaceChildren()
  function card(name,value,note,cls=''){
   cards.append(add(el('div','ae-box'),el('span','',name),el('strong',cls,value),el('small','',note)))
  }
  card('Primary pass rate',pct(base.rate),base.pass+' / '+base.done+' scored','ae-a')
  card('Cases scored',base.done+' / '+base.total,(base.total-base.done)+' blocked or errors')
  if(a.advanced)card('Inconsistent',rows.filter(c=>c.failures.includes('consistency')).length,'across repeated conversations')
  else card('Regressions',base.regressions,'vs previous valid verdict',base.regressions?'ae-warn':'')
  card('P95 duration',seconds(base.p95),'end-to-end per case')
  const plot=q('.ae-trend')
  plot.replaceChildren()
  const points=trend(runs,a,b,set)
  if(points.length)lineChart(plot,points)
  else plot.textContent='No comparable history for this selection.'
  q('.ae-trend-note').textContent='By run offset · same scored cases · gaps indicate missing results'
  const bars=q('.ae-bars')
  bars.replaceChildren()
  const scores=left.scores.some(n=>n!=null)
  for(const [i,name] of (scores?titles:['Pass rate']).entries()){
   const row=el('div','ae-measure')
   row.append(el('b','',name))
   for(const [values,cls] of [[left,'ae-a'],[right,'ae-b']]){
    if(!b&&cls==='ae-b')continue
    const v=scores?values.scores[i]:values.rate
    const fill=el('i',cls)
    fill.style.width=(v??0)*100+'%'
    row.append(add(el('div','ae-meter'),add(el('div','ae-track'),fill),el('span',cls,pct(v))))
   }
   bars.append(row)
  }
  const note=q('.ae-pairs')
  note.className='ae-pairs'
  if(!b)note.textContent=a.advanced?'A case passes only if every repetition passes and the outcomes agree.':scores?'Means over scored cases.':'No semantic scores in this run.'
  else if(!pairs.length){
   note.classList.add('ae-warn')
   note.textContent='No valid pairs. Check judge, dataset, revisions and available results.'
  }else{
   const delta=100*(left.rate-right.rate)
   const baselineRows=b.cases.filter(c=>!filter.value||filter.value===c.profile)
   note.textContent=pairs.length+' paired · '+(rows.length-pairs.length)+' / '+(baselineRows.length-pairs.length)+' excluded · Pass rate Δ '+(delta>0?'+':'')+delta.toFixed(1)+' pp'
  }
  drawMonitor(q('.ae-monitor'),rows,a,degradation(runs,a,filter.value))
  const matrix=q('.ae-matrix')
  const group=cohort(runs,a,b,filter.value)
  matrix.hidden=!group.length
  if(group.length){
   const count=group[0].stats.done
   q('.ae-matrix .ae-count').textContent=count+(count===1?' common case':' common cases')+' · pass rate, then P95'
   const table=el('table')
   table.append(add(el('tr'),...['Candidate','Run','Pass rate',...titles,'P95 duration'].map(h=>el('th','',h))))
   for(const {run,stats} of ranking(group)){
    const row=add(el('tr'),el('td',run===a?'ae-a':run===b?'ae-b':'',model(run)),el('td','',run.run.slice(0,6)))
    row.append(...[stats.rate,...stats.scores].map(n=>el('td','',pct(n))),el('td','',seconds(stats.p95)))
    table.append(row)
   }
   q('.ae-matrix .ae-table').replaceChildren(count?table:el('div','ae-msg','No scored case is shared by all these models.'))
  }
  drawTable=()=>{
   const table=el('table'),head=el('thead'),body=el('tbody')
   const fields=['Assistant','Case','Primary',...(b?['Baseline']:[]),...(a.advanced?['Failed checks']:titles),'Duration']
   head.append(add(el('tr'),...fields.map(f=>el('th','',f))))
   const badge=s=>add(el('td'),el('span','ae-pill ae-'+s,s||'—'))
   for(const c of rows){
    const d=matched.get(c.id)
    if(![c.id,label[c.profile]].join(' ').toLowerCase().includes(search.value.trim().toLowerCase()))continue
    if(status.value==='lost'?!(d?.status==='PASS'&&c.status==='FAIL'):
       status.value==='won'?!(d?.status==='FAIL'&&c.status==='PASS'):status.value&&c.status!==status.value)continue
    const row=add(el('tr'),el('td','',label[c.profile]),el('td','',c.id),badge(c.status))
    if(b)row.append(badge(d?.status))
    if(a.advanced){
     const cell=el('td',c.failures.length?'ae-warn':'',c.failures.join(', ')||'—')
     if(d)cell.append(el('small','ae-b',d.failures.join(', ')||'—'))
     row.append(cell)
    }else for(const key of metrics){
     const score=c.scores?.[key],min=c.thresholds?.[key]
     const cell=el('td',score<min?'ae-warn':'',pct(score))
     if(min)cell.title='Threshold '+pct(min)
     if(d?.scores)cell.append(el('small','ae-b',pct(d.scores[key])))
     row.append(cell)
    }
    const duration=el('td','',seconds(c.ms))
    if(d)duration.append(el('small','ae-b',seconds(d.ms)))
    if(c.telemetry)duration.append(el('small','ae-span',c.telemetry.span))
    row.append(duration);body.append(row)
   }
   table.append(head,body)
   q('.ae-detail .ae-count').textContent=body.children.length+(body.children.length===1?' case':' cases')
   q('.ae-detail .ae-table').replaceChildren(body.children.length?table:el('div','ae-msg','No matching cases.'))
  }
  drawTable()
 }
 function choose(){
  const a=runs.find(r=>r.run===primary.value)
  const others=runs.filter(r=>r!==a)
  const eligible=others.filter(r=>paired(a,r).length)
  const alt=eligible.find(r=>weights(r)!==weights(a))||eligible[0]
  selectOptions(compare,[['','No comparison'],...others.map(r=>[r.run,runLabel(r)+(eligible.includes(r)?'':' · unmatched')])],alt?.run||'')
  const profiles=[...new Set(a.cases.map(c=>c.profile))]
  selectOptions(filter,[['','All assistants'],...profiles.map(p=>[p,label[p]])],'')
  search.value=status.value=''
  draw()
 }
 function load(data){
  if(data.some(d=>d.demo===true)&&data.some(d=>d.demo!==true))invalid()
  const parsed=data.map(readDashboard)
  const unique=new Map()
  for(const r of parsed.flat()){
   const existing=unique.get(r.run)
   if(existing&&JSON.stringify(existing)!==JSON.stringify(r))invalid()
   unique.set(r.run,r)
  }
  runs=[...unique.values()].sort((a,b)=>Date.parse(b.at||0)-Date.parse(a.at||0))
  q('.ae-empty').hidden=true
  q('.ae-body').hidden=false
  q('.ae-flag').hidden=!data.some(d=>d.demo===true)
  selectOptions(primary,runs.map(r=>[r.run,runLabel(r)]),runs[0].run)
  choose()
 }
 primary.onchange=choose
 compare.onchange=filter.onchange=draw
 search.oninput=status.onchange=()=>drawTable()
 file.onchange=async()=>{
  const files=Array.from(file.files||[])
  if(!files.length)return
  message.textContent=''
  file.disabled=true
  try{
   if(files.length>10||files.reduce((s,f)=>s+f.size,0)>12000000)invalid()
   load(await Promise.all(files.map(async f=>JSON.parse(await f.text()))))
  }catch{message.textContent='Import failed. Select valid advanced.json, dashboard.json or semantic.json files, up to 12 MB total.'}
  finally{file.disabled=false;file.value=''}
 }
 if(initial)load([initial])
}
