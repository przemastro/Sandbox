import {reviewedOutputs} from './skill-checks.js'

// Only isolated, data-only targets. No host feeds, native actions or model calls.
export const targets=Object.freeze({
 qa:'flaky-test-analyzer',security:'device-baseline',intelligence:'market-brief',
 career:'cv-job-match',builder:'project-review',privacy:'permission-review',
 home:'energy-balance',document:'document-fields',google:'google-chat-draft',reviewer:'article-review'
})
export function validProbe(profile,skill,probe){
 return Object.hasOwn(targets,profile)&&targets[profile]===skill&&probe&&
  Object.keys(probe).length===2&&typeof probe.revision==='string'&&/^[a-f0-9]{40}$/.test(probe.revision)&&
  !!probe.input&&typeof probe.input==='object'&&!Array.isArray(probe.input)&&
  new TextEncoder().encode(JSON.stringify(probe.input)).length<=12000
}
export async function matchesSample(name,text){
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))
 return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')===reviewedOutputs[name]?.digest
}
export function mountEvaluation(card,run,allowed){
 const section=document.createElement('section')
 section.className='am-document'
 section.innerHTML=`<h3>Agent smoke tests</h3>
 <p>Run the reviewed example for each approved target. No live inputs, messages or model charges. Use the Python runner for custom cases, SQLite and Allure.</p>
 <button type="button">Run smoke tests</button> <button type="button" class="secondary" disabled>Cancel suite</button>
 <p role="status"></p><ol></ol>`
 card.append(section)
 mountSemantic(card)
 const [start,cancel]=section.querySelectorAll('button')
 const list=section.querySelector('ol'),status=section.querySelector('p[role=status]')
 let controller
 cancel.onclick=()=>controller?.abort()
 start.onclick=async()=>{
  if(controller||!allowed()){status.textContent='Enable evaluation and connected mode first.';return}
  controller=new AbortController()
  start.disabled=true;cancel.disabled=false;list.replaceChildren()
  let passed=0,total=0
  try{
   for(const [id,skill] of Object.entries(targets)){
    if(controller.signal.aborted||!allowed())break
    status.textContent='Testing '+id+'…'
    const result=await run(id,skill,controller.signal)
    const row=document.createElement('li')
    row.textContent=id+' · '+skill+' · '+result
    list.append(row)
    total++
    if(result==='PASS')passed++
   }
   status.textContent=passed+' passed of '+total+' attempted · '+(Object.keys(targets).length-total)+' remaining'
  }finally{controller=null;start.disabled=false;cancel.disabled=true}
 }
}

const metricNames=['deepeval_relevance','ragas_faithfulness','llm_judge']
const percent=value=>(value*100).toFixed(1)+'%'
export function semanticSummary(report){
 const invalid=()=>{throw Error('Choose a valid semantic.json from the Python evaluation runner.')}
 if(report?.schema!=='asqo-semantic-v1'||!Array.isArray(report.cases)||!report.cases.length||
    report.cases.length>500||!/^[a-f0-9]{32}$/.test(report.run))invalid()
 const ids=new Set()
 const rows=report.cases.map(item=>{
  if(!Object.hasOwn(targets,item.profile)||!['PASS','FAIL','ERROR','BLOCKED'].includes(item.status)||
     typeof item.id!=='string'||!/^[a-z0-9-]{1,64}$/.test(item.id)||ids.has(item.id))invalid()
  ids.add(item.id)
  const scored=['PASS','FAIL'].includes(item.status)
  if(scored!==!!item.metrics)invalid()
  const values=metricNames.map(key=>{
   if(!scored)return 'N/A'
   const value=item.metrics.scores?.[key],min=item.metrics.thresholds?.[key]
   if(!Number.isFinite(value)||value<0||value>1||!Number.isFinite(min)||min<=0||min>1||
      (item.status==='PASS'&&value<min))invalid()
   return percent(value)+(value<min?' · below '+percent(min):'')
  })
  return [item.profile,item.id,item.status,...values]
 })
 const names=report.evaluator?[report.evaluator.judge,report.evaluator.candidate]:[]
 if((!names.length&&report.cases.some(c=>c.metrics))||
    names.some(n=>typeof n!=='string'||!/^[a-z0-9_.:/-]{1,160}$/i.test(n)))invalid()
 const count=rows.filter(row=>row[2]==='PASS').length
 const description=names.length?'Judge '+names[0]+' · Candidate '+names[1]:'Judge unavailable'
 return {rows,label:description+' · '+count+'/'+rows.length+' passed · Run '+report.run.slice(0,8)}
}

function mountSemantic(card){
 const panel=document.createElement('section')
 panel.className='am-document'
 panel.innerHTML=`<h3>DeepEval · RAGAS · LLM Judge</h3>
 <p>Run the Python suite with --judge and a local Ollama tag. Open its semantic.json to inspect the results here. This preview stays on this device.</p>
 <label>Local report<input type="file" accept=".json,application/json"></label>
 <p role="status"></p><div class="evaluation-report"></div>`
 card.append(panel)
 const input=panel.querySelector('input'),status=panel.querySelector('[role=status]'),view=panel.querySelector('div')
 input.onchange=async()=>{
  view.replaceChildren()
  status.textContent=''
  const file=input.files?.[0]
  if(!file)return
  input.disabled=true
  try{
   if(file.size>1000000)throw Error()
   const {label,rows}=semanticSummary(JSON.parse(await file.text()))
   const table=document.createElement('table')
   for(const [index,row] of [['Profile','Case','Status','Relevance','Faithfulness','LLM Judge'],...rows].entries()){
    const tr=document.createElement('tr')
    for(const text of row){
     const cell=document.createElement(index?'td':'th')
     cell.textContent=text
     tr.append(cell)
    }
    table.append(tr)
   }
   status.textContent=label
   view.append(table)
  }catch{status.textContent='Invalid report. Select semantic.json (up to 1 MB).'}
  finally{input.value='';input.disabled=false}
 }
}
