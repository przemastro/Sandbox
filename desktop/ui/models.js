import {roadmap} from './assistant-plan.js'

export const astra='gpt-6.3-astra'
// Ledger units per token, including the existing Astra cache rates.
export const models=Object.freeze({
 'gpt-4.1-mini':[4,1,16],
 'gpt-4.1':[20,5,80],
 'gpt-5.4-mini':[7.5,.75,45],
 [astra]:[80,4,400,100,200]
})
export const supported=value=>typeof value==='string'&&Object.hasOwn(models,value)
export const label=model=>model===astra?'GPT-6.3 Astra':model==='free'?'Free · No OpenAI API':model
export const isVersion=(name,model)=>supported(model)&&typeof name==='string'&&
 (name===model||name.startsWith(model+'-')&&/^\d{4}-\d{2}-\d{2}$/.test(name.slice(model.length+1)))
export function prices(model){
 if(!supported(model))throw Error('Unknown model')
 const [input,hit,output,write30m=input,write12h=input]=models[model]
 return {input,hit,output,write30m,write12h}
}

const key='asqo.models.v1'
export function preferences(storage){
 let old,saved
 try{saved=JSON.parse(storage.getItem(key))}catch{}
 try{old=JSON.parse(storage.getItem('qa-routing-v1'))}catch{}
 const base=supported(saved?.base)?saved.base:old?.provider!=='ollama'&&supported(old?.model)?old.model:'gpt-4.1-mini'
 const choices={}
 for(const {id} of roadmap){
  const value=saved?.choices?.[id]
  // Public Radar can bill on a voice request. Require a new opt-in each session.
  choices[id]=id==='intelligence'?'free':supported(value)?value:'inherit'
 }
 return {base,choices}
}
export function resolve(state,id){
 if(!roadmap.some(p=>p.id===id))throw Error('Unknown assistant')
 const value=state.choices[id]==='inherit'?state.base:state.choices[id]
 if(!supported(value)&&!(id==='intelligence'&&value==='free'))throw Error('Invalid model')
 return value
}
let state
export function selected(id){return state?resolve(state,id):null}
export function installModels(){
 const get=id=>document.getElementById(id)
 let storage
 try{storage=localStorage}catch{}
 state=preferences(storage)
 const rows=get('assistant-models')
 const status=get('models-feedback')
 const controls=new Map()
 function field(id,title,value){
  const row=rows.insertRow()
  const th=document.createElement('th')
  th.scope='row';th.textContent=title;row.append(th)
  const select=document.createElement('select')
  select.id='choice-'+id
  select.setAttribute('aria-label',title+' model')
  if(id==='intelligence')select.add(new Option(label('free'),'free'))
  if(id!=='default')select.add(new Option('Use default','inherit'))
  for(const name of Object.keys(models))select.add(new Option(label(name),name))
  select.value=value
  row.insertCell().append(select)
  controls.set(id,{select,info:row.insertCell()})
  select.onchange=()=>{
   if(id==='default')state.base=select.value
   else state.choices[id]=select.value
   try{
    storage.setItem(key,JSON.stringify({...state,choices:{...state.choices,intelligence:'free'}}))
    status.textContent='Saved locally · Radar selection lasts for this session.'
   }catch{status.textContent='Could not save. Selection applies to this session only.'}
   sync()
  }
 }
 field('default','Default',state.base)
 for(const {id,name} of roadmap)field(id,name,state.choices[id])
 const qa=get('model-id'),radar=get('radar-model')
 for(const name of Object.keys(models)){
  if(![...qa.options].some(o=>o.value===name))qa.add(new Option(label(name),name))
  if(name!==astra)radar.add(new Option(label(name),name))
 }
 function sync(){
  for(const [id,{info}] of controls){
   const model=id==='default'?state.base:selected(id)
   info.textContent=model==='free'?'Local':label(model)+' · OpenAI'
  }
  for(const [control,value] of [[qa,selected('qa')],[radar,selected('intelligence')===astra?'astra':selected('intelligence')]]){
   if(control.value!==value){
    control.value=value
    control.dispatchEvent(new Event('change'))
   }
  }
  window.dispatchEvent(new Event('asqo-models'))
 }
 sync()
}
