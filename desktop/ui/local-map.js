import {requireRunning,stopped} from './safety-stop.js'

export function localMap(target,redraw,open){
 let path=[],pending=false,error='',finished=false,epoch=0
 function reset(){
  epoch++
  path=[]
  error=''
  finished=false
 }
 target.addEventListener('change',reset)
 async function record(){
  const serial=target.dataset.serial,pkg=target.value,revision=epoch
  if(pending||finished||!serial||!pkg)return
  pending=true
  error=''
  redraw()
  try{
   requireRunning()
   const result=await desktopHost.android(path.length?'capture':'launch',serial,pkg)
   requireRunning()
   if(revision!==epoch||serial!==target.dataset.serial||pkg!==target.value)return
   if(!result.id)throw Error('Screen '+result.screen+' · unlock the phone and retry')
   const ids=new Set(path.map(row=>row.id))
   ids.add(result.id)
   path.push({...result,view:[...ids].indexOf(result.id)+1})
  }catch(e){if(revision===epoch)error=e.message}
  finally{pending=false;redraw()}
 }
 return root=>{
  const selected=!!(target.value&&target.dataset.serial)
  const panel=document.createElement('section')
  panel.className='panel wf-detail'
  function add(tag,text){
   const el=document.createElement(tag)
   el.textContent=text
   panel.append(el)
   return el
  }
  function button(label,fn,disabled=false){
   const b=add('button',label)
   b.disabled=pending||disabled
   b.onclick=fn
  }
  add('h2',selected?target.dataset.serial+' · '+target.value:'Select a device and app in Adapters')
  add('p',pending?'Checking device and application…':error||(
   finished?'Finished':!selected?'Waiting for selection':path.length?'App confirmed at last capture · Navigate on the phone, then capture again.':'Android adapter · App selected · Start opens the app and checks the foreground.')).setAttribute('role','status')
  button(selected?'Change target':'Open Android adapter',open)
  if(selected&&!finished)button(path.length?'Capture':'Start',record,stopped())
  if(path.length&&!finished)button('Finish',()=>{finished=true;redraw()})
  if(path.length||error)button('Reset',()=>{reset();redraw()})
  if(path.length){
   add('h3',new Set(path.map(r=>r.id)).size+' distinct views · '+path.length+' observations')
   const list=add('ol','')
   for(const r of path){
    const row=document.createElement('li')
    row.textContent='View '+r.view+' · '+r.nodes+' nodes · '+r.controls+' controls'
    list.append(row)
   }
  }
  root.append(panel)
 }
}
