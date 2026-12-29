import {localCall} from './ollama.js'
import {modelFetch} from './budget.js'

export function localSettings(engine,route,model,update){
 const get=id=>document.getElementById(id)
 const panel=get('local-panel'),refresh=get('local-refresh'),test=get('local-check'),status=get('local-status')
 const cloud=[...model.options]
 const local=()=>engine.value==='ollama'
 let sequence=0,controller
 let saved
 try{saved=JSON.parse(localStorage.getItem('qa-routing-v1'))}catch{}
 function persist(){
  try{localStorage.setItem('qa-routing-v1',JSON.stringify({provider:engine.value,mode:route.value,model:model.value}))}
  catch{get('routing-help').textContent+=' Settings could not be saved.'}
 }
 async function list(preferred){
  const token=++sequence
  controller?.abort()
  model.replaceChildren(new Option('Select local model',''))
  test.disabled=true
  status.textContent='Checking Ollama on this computer…'
  update()
  try{
   const names=await localCall('list')
   if(token!==sequence)return
   for(const name of names)model.add(new Option(name,name))
   if(names.includes(preferred))model.value=preferred
   status.textContent=names.length?'Installed GGUF models: '+names.length:'No local GGUF models installed.'
   test.disabled=!model.value
   update()
  }catch{
   if(token===sequence)status.textContent='Ollama unavailable. Start Ollama on this Mac, then refresh. No cloud fallback.'
  }
 }
 function changeProvider(initial=false){
  sequence++
  controller?.abort()
  panel.hidden=!local()
  route.disabled=local()
  get('manage-model-key').hidden=local()
  if(local()){
   route.value='manual'
   const preferred=initial?saved?.model:''
   if(!initial){model.replaceChildren();persist()}
   void list(preferred)
  }else{
   if(!initial)model.replaceChildren(...cloud)
   if(!initial){route.value='auto';model.selectedIndex=0;persist()}
   update()
  }
 }
 refresh.onclick=()=>list(model.value)
 test.onclick=async()=>{
  if(!local()||!model.value||test.disabled)return
  const token=++sequence
  controller=new AbortController()
  test.disabled=true
  status.textContent='Testing a sample QA story locally…'
  try{
   const result=await modelFetch('/api/model-task',{method:'POST',headers:{'Content-Type':'application/json'},signal:controller.signal,
    body:JSON.stringify({missionId:'local-test',provider:'ollama',mode:'manual',model:model.value,task:'load-stories',
    skill:'Summarize the acceptance criteria in Polish. Return JSON with an items array.',
    stories:['Po wpisaniu błędnego hasła użytkownik widzi komunikat o błędzie.']})})
   const data=await result.json()
   if(token===sequence)status.textContent=result.ok?'Local JSON OK · '+data.items[0]:data.error
  }catch{if(token===sequence)status.textContent='Local test stopped. Check Ollama and emergency stop.'}
  finally{if(token===sequence)test.disabled=false}
 }
 route.onchange=model.onchange=()=>{
  sequence++
  controller?.abort()
  if(local()){test.disabled=!model.value;status.textContent=''}
  update();persist()
 }
 engine.onchange=()=>changeProvider()
 if(saved?.provider==='ollama')engine.value='ollama'
 changeProvider(true)
}
