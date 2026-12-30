// Local, single-pass substitution. Never interpret a value as markup or another field.
const marker=/\{\{([^{}\r\n]*)\}\}/gu
export function draft(template,values=new Map()){
 if(typeof template!=='string'||template.length>50000)throw Error('Use up to 50,000 characters.')
 const fields=new Set(),missing=new Set()
 if(/[{}]{2}/.test(template.replace(marker,''))||/\{\{\{|\}\}\}/.test(template))throw Error('Check the field braces.')
 const text=template.replace(marker,(token,raw)=>{
  const key=raw.trim()
  if(!key||key.length>80)throw Error('Use field names of 1 to 80 characters.')
  fields.add(key)
  if(fields.size>100)throw Error('Use up to 100 different fields.')
  const value=values.get(key)
  if(!value?.trim()){missing.add(key);return token}
  if(value.length>1000)throw Error('Use up to 1,000 characters per field.')
  return value
 })
 if(!fields.size)throw Error('Add at least one field such as {{Name}}.')
 if(text.length>200000)throw Error('Shorten the document or field values.')
 return {text,fields:[...fields],missing:[...missing]}
}
export function mountDocument(card,jobs,allowed){
 const panel=document.createElement('section')
 panel.className='am-document'
 panel.innerHTML=`<p>Paste a text template. Use {{Name}} for each field. Repeated names share one value. Nothing is sent or submitted.</p>
 <label>Template<textarea rows="5" autocomplete="off" spellcheck="false" maxlength="50000" placeholder="Hello {{Name}}, your appointment is on {{Date}}."></textarea></label>
 <div></div><button type="button">Preview draft</button> <button type="button" class="secondary">Clear</button>
 <p role="status"></p><label hidden>Draft for review<textarea readonly rows="6" spellcheck="false"></textarea></label>`
 card.append(panel)
 const [source,result]=panel.querySelectorAll('textarea')
 const [preview,clear]=panel.querySelectorAll('button')
 const fields=panel.querySelector('div'),status=panel.querySelector('[role=status]')
 const hide=()=>{result.value='';result.parentElement.hidden=true;status.textContent=''}
 const values=()=>new Map([...fields.querySelectorAll('input')].map(e=>[e.name,e.value]))
 function reset(){source.value='';fields.replaceChildren();hide();preview.disabled=true}
 clear.onclick=reset
 source.oninput=()=>{
  hide()
  const previous=values()
  fields.replaceChildren()
  preview.disabled=true
  if(!source.value)return
  try{
   for(const name of draft(source.value).fields){
    const label=document.createElement('label'),input=document.createElement('input')
    label.textContent=name
    input.name=name;input.value=previous.get(name)??'';input.maxLength=1000
    input.autocomplete='off';input.spellcheck=false;input.oninput=hide
    label.append(input);fields.append(label)
   }
   preview.disabled=false
  }catch(e){status.textContent=e.message}
 }
 preview.onclick=async()=>{
  if(!allowed()||jobs.running('document'))return
  hide()
  let output,problem
  panel.inert=true
  try{
   const row=await jobs.routine('document','document-draft',allowed(),signal=>{
    if(signal.aborted||!allowed())return {state:'blocked'}
    try{output=draft(source.value,values())}catch(e){problem=e.message;return {state:'blocked'}}
    return {state:'completed'}
   })
   if(!allowed()||row.status!=='completed'){status.textContent=problem||'Preview stopped.';return}
   result.value=output.text
   result.parentElement.hidden=false
   status.textContent=output.missing.length?'Missing · '+output.missing.join(', '):'All fields filled. Review before copying.'
  }catch{status.textContent='Preview unavailable.'}finally{panel.inert=false}
 }
 reset()
 return ()=>{panel.hidden=!allowed();if(panel.hidden)reset()}
}
