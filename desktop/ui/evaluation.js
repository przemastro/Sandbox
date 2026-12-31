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
