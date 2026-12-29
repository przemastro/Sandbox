import {bundle,revision} from './radar-bundle.js'
import {validate} from './skill-validator.js'
import {invoke} from './runtime.js'
import {missionController,requireRunning} from './safety-stop.js'
import {skillSource} from './assistant-plan.js'

const name='ai-research-radar'
const repo=skillSource('intelligence',name).repository
export async function makeDraft(rows,signal,execute=invoke){
 requireRunning()
 signal.throwIfAborted()
 const contract={id:repo+'/'+name,revision,isolated:true,input:'radar-sources',output:'text',version:'0.2.0'}
 const read=async(r,v,path)=>{
  if(r!==repo||v!==revision||!Object.hasOwn(bundle,path))throw Error('Unknown revision')
  return bundle[path]
 }
 const check=await validate(contract,read,(code,data,device,timeout)=>execute(code,data,undefined,AbortSignal.any([signal,timeout])))
 if(check.status!=='PASS')throw Error('Skill validation: '+check.reason)
 signal.throwIfAborted()
 requireRunning()
 const draft=await execute(bundle['skills/'+name+'/run.js'],rows,undefined,signal)
 signal.throwIfAborted()
 requireRunning()
 if(typeof draft!=='string'||!draft.startsWith('AI Radar ·')||draft.length>100000)throw Error('Invalid result.')
 return draft
}

export function mountRadar(card,runRadar,submitManual){
 const panel=document.createElement('div')
 panel.className='radar-panel'
 panel.innerHTML=`<p role="alert"></p>
 <details><summary>Advanced · Use manual sources</summary>
 <p class="am-hint">Create a local draft from 1–20 publications. This form works offline. Your entries stay on this device.</p>
 <details><summary>Specification · ai-research-radar</summary><pre></pre></details>
 <div class="radar-inputs"></div>
 <div class="am-actions"><button class="secondary" type="button">+ Add source</button><button class="secondary" type="button">Insert example</button><button class="primary" type="button">Create draft</button></div>
 </details>`
 card.querySelector('output').before(panel)
 panel.querySelector('pre').textContent=repo+' @ '+revision+'\n'+bundle['skills/ai-research-radar/SKILL.md']
 const list=panel.querySelector('.radar-inputs'),alert=panel.querySelector('[role=alert]')
 const [add,example,create]=panel.querySelectorAll('button')
 create.onclick=submitManual
 const save=document.createElement('button')
 save.type='button';save.className='secondary';save.hidden=true
 card.querySelector('output').after(save)
 function row(){
  const item=document.createElement('fieldset')
  item.innerHTML=`<legend>Publication</legend>
   <label>Publication date<input type="date" required></label>
   <label>Source type<select><option value="other">Other or unknown</option><option value="vendor">Vendor claim</option><option value="study">Study</option><option value="replication">Independent replication attempt</option></select></label>
   <label>Source URL<input type="url" required placeholder="https://…" maxlength="1500"></label>
   <label>Excerpt or note<textarea rows="3" maxlength="2000" required></textarea></label>
   <button type="button" class="secondary">Remove source</button>`
  list.append(item)
  item.querySelector('button').onclick=()=>{item.remove();sync()}
  sync()
  return item
 }
 function sync(){
  const items=[...list.children]
  items.forEach((item,i)=>{
   item.querySelector('legend').textContent='Publication '+(i+1)
   item.querySelector('button').hidden=items.length===1
  })
  add.disabled=items.length>=20
  example.disabled=items.length>=20
 }
 add.onclick=()=>row().querySelector('input').focus()
 example.onclick=()=>{
  const item=[...list.children].find(x=>[...x.querySelectorAll('input,textarea')].every(e=>!e.value))||row()
  item.querySelector('input').value='2026-12-01'
  item.querySelector('select').value='vendor'
  item.querySelector('input[type=url]').value='https://example.org/demo'
  item.querySelector('textarea').value='Synthetic example. The vendor claims that QA tests run faster.'
 }
 row()
 let draft='',manual=false
 save.onclick=()=>{
  if(!draft)return
  const link=document.createElement('a')
  link.download='AI-Radar-'+new Date().toISOString().slice(0,10)+'.txt'
  link.href=URL.createObjectURL(new Blob([draft],{type:'text/plain;charset=utf-8'}))
  link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000)
 }
 const offline='Public sources require Connected mode. Start the Hub with npm run connected or use manual sources below.'
 return {
  get hint(){
   return globalThis.desktopHost?.connected?'Read public sources once. No API key or AI model is required. Reports stay in this session unless you download them.':offline
  },
  update(task,disabled){
   panel.hidden=task!==name
   panel.querySelector('details').inert=disabled
   save.hidden=panel.hidden||!draft
  },
  display(task,status,result){
   draft=''
   save.hidden=true
   if(task!==name||status!=='Error')alert.textContent=''
   if(task!==name)return result
   if(status==='Running')return manual?'Preparing a local draft…':'Reading public AI sources…'
   if(status==='Error'&&alert.textContent)return 'No report generated.'
   if(status==='Completed'&&result){
    draft=result
    save.textContent=manual?'Download draft (.txt)':'Download report (.txt)'
    save.hidden=false
   }
   return result
  },
  capture(useManual){
   manual=useManual
   // The public reader never receives values from the local draft form.
   const rows=manual?[...list.children].map(item=>({
    date:item.querySelector('input').value,kind:item.querySelector('select').value,
    url:item.querySelector('input[type=url]').value.trim(),text:item.querySelector('textarea').value
   })):null
   return async signal=>{
    const combined=AbortSignal.any([signal,missionController().signal])
    try{
     combined.throwIfAborted()
     requireRunning()
     if(!rows&&!globalThis.desktopHost?.connected)throw Error(offline)
     const report=rows?await makeDraft(rows,combined):await runRadar(combined)
     combined.throwIfAborted()
     requireRunning()
     if(typeof report!=='string'||!report.trim())throw Error('No usable sources returned. Try again later.')
     return report
    }catch(e){
     if(!combined.aborted)alert.textContent=e?.message||'AI Radar is unavailable. Try again later.'
     throw e
    }
   }
  }
 }
}
