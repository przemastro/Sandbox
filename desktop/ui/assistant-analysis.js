import {selected,label,supported} from './models.js'
import {analyzeText} from './radar-astra.js'
import {stopped} from './safety-stop.js'

export function attachAnalysis(card,id,name,enabled){
 const button=document.createElement('button')
 button.type='button'
 button.className='secondary'
 card.querySelector('output').after(button)
 let controller
 function refresh(){
  const model=selected(id)
  button.hidden=!supported(model)
  button.textContent='Review for analysis · '+label(model)
 }
 window.addEventListener('asqo-models',refresh)
 refresh()
 button.onclick=()=>{
  const model=selected(id)
  if(!supported(model)||controller)return
  const dialog=document.createElement('dialog')
  dialog.className='model-review'
  dialog.innerHTML='<h2></h2><p>Only the text below and assistant instructions will go to OpenAI. Remove sensitive details. Up to $0.20 per request, subject to saved limits.</p><textarea aria-label="Text to send" rows="10" maxlength="24000"></textarea><pre role="status"></pre><button type="button">Send to OpenAI</button> <button type="button" class="secondary">Close</button>'
  const field=dialog.querySelector('textarea'),status=dialog.querySelector('pre')
  const [send,close]=dialog.querySelectorAll('button')
  dialog.querySelector('h2').textContent=name+' · '+label(model)
  const output=card.querySelector('output')
  if(!output.hidden&&output.textContent.length<=24000)field.value=output.textContent
  field.placeholder='Enter text or paste a local result to review'
  close.onclick=()=>dialog.close()
  const cancel=()=>{controller?.abort();dialog.remove();window.removeEventListener('asqo-models',cancel)}
  window.addEventListener('asqo-models',cancel)
  dialog.onclose=cancel
  send.onclick=async()=>{
   if(controller||!dialog.open||model!==selected(id))return
   if(!enabled(id)||stopped()){status.textContent='Enable the assistant and release Stop first.';return}
   if(!field.value.trim()){status.textContent='Enter the text to analyze.';return}
   controller=new AbortController()
   send.disabled=field.readOnly=true
   close.textContent='Cancel'
   status.textContent='Analyzing…'
   try{
    status.textContent=await analyzeText(id,model,field.value,controller.signal)
   }catch(e){status.textContent=e.message}
   finally{controller=null;close.textContent='Close'}
  }
  document.body.append(dialog)
  dialog.showModal()
 }
}
