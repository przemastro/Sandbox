import {sourceAllowed} from './source-gate.js'

export function googleInput(name,input){
 const missing={missing:'Provide a Google draft with a message and, for Gmail, one recipient and a subject.'}
 if(!input||typeof input!=='object'||Array.isArray(input))return missing
 const {body,to,subject}=input
 const bad=/[\x00-\x08\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]/
 if(typeof body!=='string'||!body.trim()||body.length>4000||bad.test(body))return missing
 if(name==='google-chat-draft')return {data:{body}}
 if(name!=='gmail-draft'||typeof to!=='string'||to.length>254||!/^[a-z0-9_+-]+(?:\.[a-z0-9_+-]+)*@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(to)||
    typeof subject!=='string'||!subject.trim()||subject.length>120||bad.test(subject)||/[\n\t]/.test(subject))return missing
 return {data:{to,subject,body}}
}

export function mountGoogle(card,allowed){
 const host=globalThis.desktopHost
 const panel=document.createElement('section')
 panel.className='am-document'
 panel.innerHTML=`<h3>Personal Google account</h3>
 <p>Enable the approved draft skills. For Gmail, choose a Desktop OAuth client JSON. Sign-in lasts for this session or until expiry.</p>
 <button type="button">Connect Gmail</button> <button type="button" class="secondary">Disconnect</button>
 <p data-account>Signed out</p>
 <label>To<input type="email" autocomplete="off" maxlength="254"></label>
 <label>Subject<input autocomplete="off" maxlength="120"></label>
 <label>Message<textarea rows="6" autocomplete="off" maxlength="4000" spellcheck="false"></textarea></label>
 <button type="button">Review email</button> <button type="button" class="secondary">Copy text and open Chat</button>
 <button type="button" class="secondary">Clear</button>
 <p>For Chat, choose the conversation, paste and send manually. Copying places the text on your system clipboard.</p>
 <p role="status"></p>`
 panel.hidden=true
 card.append(panel)
 const [to,subject,body]=panel.querySelectorAll('input,textarea')
 const [login,logout,send,chat,clear]=panel.querySelectorAll('button')
 const status=panel.querySelector('[role=status]'),account=panel.querySelector('[data-account]')
 let busy=false,signed=false
 function reset(){to.value=subject.value=body.value=status.textContent=''}
 function sign(email){signed=!!email;account.textContent=email||'Signed out'}
 function sync(){
  panel.hidden=!allowed()
  if(panel.hidden){reset();if(signed||busy)void host?.google?.('disconnect');sign()}
  panel.inert=busy
  send.disabled=!signed
  logout.disabled=!signed
  login.disabled=signed
  if(!host?.connected)status.textContent='Restart in connected mode.'
 }
 async function action(op){
  if(!allowed()||busy||!host?.connected)return
  let data
  if(op==='chat'||op==='send'){
   const name=op==='chat'?'google-chat-draft':'gmail-draft'
   if(!sourceAllowed('google',name)){status.textContent='Activate and approve '+name+' first.';return}
   data=googleInput(name,{to:to.value,subject:subject.value,body:body.value}).data
   if(!data){status.textContent='Check message, recipient and subject.';return}
  }
  busy=true;sync()
  status.textContent=op==='login'?'Choose your client file and sign in using the browser…':'Waiting…'
  try{
   if(!allowed())return
   const result=await host.google(op,data)
   if(!allowed())return
   if(result?.email)sign(result.email)
   if(['expired','disconnected'].includes(result))sign()
   if(result==='sent')reset()
   status.textContent=result?.email?'Connected.':({
    sent:'Gmail accepted the email.',disconnected:'Disconnected.',cancelled:'Cancelled.',expired:'Sign in again.',
    opened:'Select a conversation, paste and send manually.',unknown:'Delivery uncertain. Check Sent before retrying.'
   })[result]||'Action failed. Check your Google configuration.'
  }catch{status.textContent=op==='send'?'Check Sent before retrying.':'Action unavailable.'}
  finally{busy=false;sync()}
 }
 for(const [button,op] of [[login,'login'],[logout,'disconnect'],[send,'send'],[chat,'chat']]){
  button.onclick=e=>{if(e.isTrusted)void action(op)}
 }
 clear.onclick=reset
 sync()
 return {sync,stage(name,data){
  if(!allowed()||busy||to.value||subject.value||body.value)throw Error('Clear the previous draft first')
  const draft=googleInput(name,data).data
  if(!draft)throw Error('Invalid draft')
  to.value=draft.to||'';subject.value=draft.subject||'';body.value=draft.body
  status.textContent='Draft ready for review. Nothing sent.'
 }}
}
