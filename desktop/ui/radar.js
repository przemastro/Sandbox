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
  if(r!==repo||v!==revision||!Object.hasOwn(bundle,path))throw Error('Nieznana rewizja')
  return bundle[path]
 }
 const check=await validate(contract,read,(code,data,device,timeout)=>execute(code,data,undefined,AbortSignal.any([signal,timeout])))
 if(check.status!=='PASS')throw Error('Weryfikacja skilla: '+check.reason)
 signal.throwIfAborted()
 requireRunning()
 const draft=await execute(bundle['skills/'+name+'/run.js'],rows,undefined,signal)
 signal.throwIfAborted()
 requireRunning()
 if(typeof draft!=='string'||!draft.startsWith('AI Radar ·')||draft.length>100000)throw Error('Nieprawidłowy wynik.')
 return draft
}

export function mountRadar(card){
 const panel=document.createElement('div')
 panel.className='radar-panel'
 panel.innerHTML=`<details><summary>Specyfikacja · ai-research-radar</summary><pre></pre></details>
 <div class="radar-inputs"></div>
 <div class="am-actions"><button class="secondary" type="button">+ Dodaj źródło</button><button class="secondary" type="button">Wstaw przykład</button></div>
 <p role="alert"></p>`
 card.querySelector('.am-hint').before(panel)
 panel.querySelector('pre').textContent=repo+' @ '+revision+'\n'+bundle['skills/ai-research-radar/SKILL.md']
 const list=panel.querySelector('.radar-inputs'),alert=panel.querySelector('[role=alert]')
 const [add,example]=panel.querySelectorAll('button')
 const save=document.createElement('button')
 save.textContent='Pobierz szkic .txt';save.className='secondary';save.hidden=true
 card.querySelector('output').after(save)
 function row(){
  const item=document.createElement('fieldset')
  item.innerHTML=`<legend>Publikacja</legend>
   <label>Data publikacji<input type="date" required></label>
   <label>Rodzaj<select><option value="other">Inne / nieustalone</option><option value="vendor">Deklaracja dostawcy</option><option value="study">Badanie</option><option value="replication">Próba niezależnego powtórzenia</option></select></label>
   <label>Adres źródła<input type="url" required placeholder="https://…" maxlength="1500"></label>
   <label>Fragment lub notatka<textarea rows="3" maxlength="2000" required></textarea></label>
   <button type="button" class="secondary">Usuń źródło</button>`
  list.append(item)
  item.querySelector('button').onclick=()=>{item.remove();sync()}
  sync()
  return item
 }
 function sync(){
  const items=[...list.children]
  items.forEach((item,i)=>{
   item.querySelector('legend').textContent='Publikacja '+(i+1)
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
  item.querySelector('textarea').value='Przykład fikcyjny. Dostawca deklaruje szybsze wykonywanie testów QA.'
 }
 row()
 let draft=''
 save.onclick=()=>{
  const link=document.createElement('a')
  link.download='AI-Radar-'+new Date().toISOString().slice(0,10)+'.txt'
  link.href=URL.createObjectURL(new Blob([draft],{type:'text/plain;charset=utf-8'}))
  link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000)
 }
 return async(_,signal)=>{
  const rows=[...list.children].map(item=>({
   date:item.querySelector('input').value,kind:item.querySelector('select').value,
   url:item.querySelector('input[type=url]').value.trim(),text:item.querySelector('textarea').value
  }))
  const abort=missionController()
  const combined=AbortSignal.any([signal,abort.signal])
  alert.textContent='';save.hidden=true
  const controls=[...panel.querySelectorAll('button,fieldset')]
  controls.forEach(c=>c.disabled=true)
  try{
   draft=await makeDraft(rows,combined)
   save.hidden=false
   return draft
  }catch(e){
   if(!combined.aborted)alert.textContent=e.message
   throw e
  }finally{controls.forEach(c=>c.disabled=false);sync()}
 }
}
