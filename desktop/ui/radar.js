import {bundle,revision} from './radar-bundle.js'
import {validate} from './skill-validator.js'
import {invoke} from './runtime.js'
import {missionController,requireRunning,stopped} from './safety-stop.js'
import {skillSource} from './assistant-plan.js'
import {radarCap} from './radar-astra.js'

const name='ai-research-radar'
const repo=skillSource('intelligence',name).repository

// Only the desktop bridge can request a public run. A command never provides
// a task, a model, a credential or source text.
export function listenForRadar(host,radar,{enabled,busy,start}){
 if(typeof host?.onRadarCommand!=='function'||typeof host.radarReply!=='function')return
 let active=null
 const unavailable=()=>!host.connected||!enabled()||stopped()
 host.onRadarCommand(async command=>{
  const runId=command?.runId
  if(typeof runId!=='string'||!/^([a-f0-9]{8}-)([a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(runId)||active===runId)return
  const reply=async(...args)=>{
   try{return await host.radarReply(runId,...args)}catch{return false}
  }
  if(unavailable())return reply('unavailable')
  if(active||busy())return reply('busy')
  const model=radar.voiceModel
  if(!model)return reply('unavailable')
  active=runId
  try{
   if(await reply('running')!==true)return
   // A local job or a change in permissions may have won the race with IPC.
   if(unavailable())return reply('unavailable')
   if(busy())return reply('busy')
   if(model!==radar.voiceModel)return reply('unavailable')
   const read=radar.capture(false)
   let report
   const job=await start(async signal=>{
    report=await read(signal)
    return report
   })
   if(job.status==='cancelled'||stopped())return reply('cancelled')
   if(job.status==='completed'&&typeof report==='string'&&report.trim())return reply('completed',report)
   return reply('failed')
  }catch{return reply('failed')}
  finally{active=null}
 })
}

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
 const options=document.createElement('div')
 options.className='radar-options'
 options.innerHTML='<span role="status"></span> <a href="#models">Change in Models</a>'
 card.querySelector('#intelligence-hint').before(options)
 const current=options.querySelector('span')
 const model=document.getElementById('radar-model'),note=document.getElementById('radar-model-note')
 const cap=radarCap.toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:8})
 function describeModel(){
  note.hidden=model.value!=='astra'
  if(note.hidden){note.textContent='';current.textContent='Free · No OpenAI API';return}
  const unlocked=document.getElementById('vault-lock')?.hidden===false
  const state=unlocked?'Vault unlocked.':'Unlock Vault to use your saved project key.'
  const cost='OpenAI API billed separately · Local cap $'+cap+' per run'
  current.textContent='GPT-6.3 Astra · '+cost+' · '+(unlocked?'Vault unlocked':'Vault locked')
  note.textContent=cost+'. '+state+
   ' The Hub checks your limits in Models. Only public excerpts and market context go to OpenAI. Selection lasts for this session and applies to Codex requests too.'
 }
 const action=()=>model.value==='astra'?'Run AI Radar · Astra':'Run AI Radar'
 model.value='free'
 describeModel()
 model.onchange=()=>{
  describeModel()
  if(card.querySelector('#intelligence-task').value===name)card.querySelector('#intelligence-start').textContent=action()
 }
 document.getElementById('app-key')?.addEventListener('vaultchange',describeModel)
 const panel=document.createElement('div')
 panel.className='radar-panel'
 panel.innerHTML=`<p role="alert"></p>
 <details><summary>Advanced · Use manual sources</summary>
 <p class="am-hint">Create a local draft from 1–20 publications. Manual drafts always run offline and never use the OpenAI API.</p>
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
 let draft='',manual=false,requestedAstra=false
 save.onclick=()=>{
  if(!draft)return
  const link=document.createElement('a')
  link.download='AI-Radar-'+new Date().toISOString().slice(0,10)+'.txt'
  link.href=URL.createObjectURL(new Blob([draft],{type:'text/plain;charset=utf-8'}))
  link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000)
 }
 const offline='Public sources require Connected mode. Start the Hub with npm run connected or use manual sources below.'
 return {
  get mode(){return manual?'Manual draft':requestedAstra?'GPT-6.3 Astra requested':'Free'},
  get voiceModel(){
   if(model.disabled)return null
   if(model.value==='free')return 'free'
   if(model.value==='astra'&&document.getElementById('vault-lock')?.hidden===false&&document.getElementById('budget-form')?.dataset.dirty!=='yes')return 'astra'
   return null
  },
  get hint(){
   return globalThis.desktopHost?.connected?'Read public sources once. Reports started here stay in this session unless downloaded. Only the latest report requested by Codex is retained.':offline
  },
  get action(){return action()},
  update(task,disabled){
   options.hidden=panel.hidden=task!==name
   model.disabled=disabled||!globalThis.desktopHost?.connected
   if(!options.hidden)describeModel()
   panel.querySelector('details').inert=disabled
   save.hidden=panel.hidden||!draft
  },
  display(task,status,result){
   draft=''
   save.hidden=true
   if(task!==name||status!=='Error')alert.textContent=''
   if(task!==name)return result
   if(status==='Running')return manual?'Preparing a local draft…':requestedAstra?'Reading public sources for GPT-6.3 Astra…':'Reading public AI sources…'
   if(status==='Stopped'&&requestedAstra&&!manual)return 'Check Models for pending charges if an API request had already started.'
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
   // Snapshot the paid opt-in before queueing. It never applies to manual drafts.
   const astra=!manual&&model.value==='astra'
   if(astra&&model.disabled&&globalThis.desktopHost?.connected)throw Error('Astra is unavailable. Check Models.')
   requestedAstra=astra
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
     const report=rows?await makeDraft(rows,combined):astra?await runRadar(combined,{astra:true}):await runRadar(combined)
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
