import {audit} from './security-audit.js';
import {clearProjectTokens,setUnlockedGithubToken} from './source-config.js';
const slot='qa-encrypted-credentials-v1';
const enc=new TextEncoder();
const encode=bytes=>btoa(Array.from(new Uint8Array(bytes),b=>String.fromCharCode(b)).join(''));
const decode=text=>Uint8Array.from(atob(text),c=>c.charCodeAt(0));

export async function derive(password,salt,extractable=false){
 const material=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},extractable,['encrypt','decrypt']);
}
export async function seal(key,salt,entries){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,enc.encode(JSON.stringify(entries)));
 return JSON.stringify({salt:encode(salt),iv:encode(iv),data:encode(data)});
}
export async function unseal(key,record){
 const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(record.iv)},key,decode(record.data));
 return JSON.parse(new TextDecoder().decode(bytes));
}

const deviceSlot=slot+'-device-v1';
const random=n=>crypto.getRandomValues(new Uint8Array(n));
async function deviceKey(binding){
 const assertion=await navigator.credentials.get({publicKey:{
  challenge:random(32),allowCredentials:[{type:'public-key',id:decode(binding.id)}],
  userVerification:'required',extensions:{prf:{eval:{first:decode(binding.seed)}}}
 }});
 if(!assertion||encode(assertion.rawId)!==binding.id||!(new Uint8Array(assertion.response.authenticatorData)[32]&4))throw Error('Device verification was not completed.');
 const secret=assertion.getClientExtensionResults().prf?.results?.first;
 if(!secret)throw Error('This passkey provider does not support vault encryption. Use your vault passphrase.');
 return crypto.subtle.importKey('raw',secret,'AES-GCM',false,['wrapKey','unwrapKey']);
}
async function enroll(record,password){
 const vaultKey=await derive(password,decode(record.salt),true);
 await unseal(vaultKey,record);
 const credential=await navigator.credentials.create({publicKey:{
  challenge:random(32),rp:{name:'QA Orchestrator'},user:{id:random(32),name:'QA Vault',displayName:'QA Vault'},
  pubKeyCredParams:[{type:'public-key',alg:-7},{type:'public-key',alg:-257}],
  authenticatorSelection:{authenticatorAttachment:'platform',userVerification:'required',residentKey:'preferred'},
  extensions:{prf:{}}
 }});
 if(!credential?.getClientExtensionResults().prf?.enabled)throw Error('This passkey provider does not support vault encryption. Use your vault passphrase.');
 const binding={id:encode(credential.rawId),seed:encode(random(32)),iv:encode(random(12)),salt:record.salt};
 const wrapping=await deviceKey(binding);
 binding.wrapped=encode(await crypto.subtle.wrapKey('raw',vaultKey,wrapping,{name:'AES-GCM',iv:decode(binding.iv),additionalData:decode(binding.salt)}));
 return binding;
}
async function unlockDevice(binding,record){
 if(binding.salt!==record.salt)throw Error('Device unlock belongs to another vault. Use your vault passphrase.');
 const wrapping=await deviceKey(binding);
 return crypto.subtle.unwrapKey('raw',decode(binding.wrapped),wrapping,{name:'AES-GCM',iv:decode(binding.iv),additionalData:decode(binding.salt)},'AES-GCM',false,['encrypt','decrypt']);
}

// Radar accepts only the currently unlocked, saved project credential.
let readSavedKey=()=>'',vaultState=()=> 'unknown'
export const modelVaultState=()=>vaultState()
export function savedModelKey(){return readSavedKey()}

export function credentialVault(project,setToken){
 const el=id=>document.getElementById(id);
 const pass=el('vault-password'), status=el('vault-status'), controls=el('vault-controls');
 const github=el('app-key'), model=el('mission-model-key');
 const cards=document.createElement('div')
 cards.className='vault-cards'
 const fields=[[model,'OpenAI API key','Model requests'],[github,'GitHub token','Optional for public repositories']]
 const badges=fields.map(([input,title,hint])=>{
  const label=input.parentElement
  label.firstChild.textContent=title
  const badge=document.createElement('small')
  label.append(badge)
  input.placeholder=hint
  input.spellcheck=false
  cards.append(label)
  input.addEventListener('input',()=>{render();status.textContent='Unsaved changes'})
  input.onkeydown=e=>{if(e.key==='Enter'&&!controls.disabled){e.preventDefault();(entries?el('vault-save'):el('vault-open')).click()}}
  return badge
 })
 controls.querySelector('.repo-actions').before(cards)
 model.parentElement.hidden=false
 el('openai-connection').hidden=true
 controls.querySelector('p').textContent='Encrypted on this device. Keep your passphrase safe. It cannot be recovered.'
 pass.onkeydown=e=>{if(e.key==='Enter'&&!controls.disabled){e.preventDefault();el('vault-open').click()}}
 const mac=window.desktopHost?.keychain, macSlot=slot+'-mac-v1'
 const macButton=document.createElement('button')
 macButton.type='button'
 macButton.className='secondary'
 macButton.onclick=()=>{
  if(entries){
   localStorage.removeItem(macSlot)
   status.textContent='Keychain unlock disabled.'
   render()
  }else void act(localStorage.getItem(macSlot)?'mac':'bind')
 }
 if(mac)controls.querySelector('.repo-actions').prepend(macButton)
 const access=document.createElement('section'), mode=document.createElement('strong')
 access.className='access-pane'
 const title=document.createElement('h3')
 title.textContent='Vault access'
 const buttons=controls.querySelector('.repo-actions')
 access.append(title,mode,el('vault-password-row'),controls.querySelector('p'),el('vault-delay').closest('label'),buttons)
 controls.prepend(access)
 const keys=document.createElement('section')
 keys.className='keys-pane'
 const heading=document.createElement('h3')
 heading.textContent='Service credentials'
 keys.append(heading,cards,status)
 controls.append(keys)
 let entries=null,key=null,salt=null,snapshot=null;
 vaultState=()=>!entries?(localStorage.getItem(slot)?'locked':'missing'):readSavedKey()?'available':'key_unavailable'
 readSavedKey=()=>{
  if(controls.disabled||model.disabled||!entries?.model||model.value.trim()!==entries.model)return ''
  try{return localStorage.getItem(slot)===snapshot?entries.model:''}catch{return ''}
 }

 const delay=el('vault-delay'),pref='qa-vault-background-minutes',ticket='qa-vault-background-ticket';
 const savedDelay=localStorage.getItem(pref);
 delay.value=['0','1','5'].includes(savedDelay)?savedDelay:'5';
 let deadline=0,timer,generation=0;
 function forgetSession(){
  const id=sessionStorage.getItem(ticket);
  if(id)navigator.serviceWorker?.controller?.postMessage({type:'vault-forget',id});
  sessionStorage.removeItem(ticket);clearTimeout(timer);deadline=0;
 }
 function background(){
  if(!entries||deadline)return;
  const ms=Number(delay.value)*60000;
  if(!ms){lock();return}
  deadline=Date.now()+ms;timer=setTimeout(lock,ms);
  const worker=navigator.serviceWorker?.controller;
  if(worker){
   const id=crypto.randomUUID();sessionStorage.setItem(ticket,id);
   worker.postMessage({type:'vault-pause',id,key,expires:deadline,snapshot});
  }
 }
 function foreground(){
  if(!entries&&!document.hidden&&sessionStorage.getItem(ticket)){void restoreSession();return}
  if(deadline&&Date.now()>=deadline)lock();
  else if(entries&&!document.hidden)forgetSession();
 }
 delay.onchange=()=>localStorage.setItem(pref,delay.value);
 document.addEventListener('visibilitychange',()=>document.hidden?background():foreground());
 window.addEventListener('pagehide',background);
 window.addEventListener('pageshow',foreground);
 async function restoreSession(){
  const id=sessionStorage.getItem(ticket),worker=navigator.serviceWorker?.controller;
  if(!id||!worker||document.hidden)return;
  const version=generation,channel=new MessageChannel();
  const timeout=setTimeout(()=>channel.port1.close(),3000);
  channel.port1.onmessage=async({data})=>{
   clearTimeout(timeout);channel.port1.close();
   if(sessionStorage.getItem(ticket)!==id)return;
   sessionStorage.removeItem(ticket);
   if(!data||version!==generation||entries||document.hidden)return;
   try{
    const original=localStorage.getItem(slot);
    if(!original||data.snapshot!==original||Date.now()>=data.expires)return;
    const record=JSON.parse(original),restored=await unseal(data.key,record);
    if(version!==generation||entries||document.hidden||Date.now()>=data.expires||localStorage.getItem(slot)!==original)return;
    entries=restored;key=data.key;salt=decode(record.salt);snapshot=original;
    model.value=entries.model;restoreRepo();status.textContent='Vault session resumed.';render();github.dispatchEvent(new Event('vaultchange'));
   }catch{}
  };
  worker.postMessage({type:'vault-resume',id},[channel.port2]);
 }
 void restoreSession();
 let deviceAvailable=false;
 globalThis.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable?.().then(ok=>{deviceAvailable=ok;render()}).catch(()=>{});
 function repo(){try{return project().repo.toLowerCase()}catch{return ''}}
 function restoreRepo(){
  const name=repo();
  if(entries){setUnlockedGithubToken(entries.github);github.value=entries.github??entries.repos[name]??'';setToken(name,github.value);}
 }
 function render(){
  const exists=localStorage.getItem(slot)!==null;
  const linked=!!localStorage.getItem(macSlot)
  mode.textContent=(entries?'Unlocked':exists?'Locked':'New vault')+' · '+(linked?'macOS Keychain':'Passphrase')
  mode.dataset.active=entries?'yes':'no'
  macButton.hidden=!!entries&&!linked
  macButton.textContent=entries?'Disable Keychain unlock':linked?'Unlock with Keychain':exists?'Unlock and enable Keychain':'Create vault with Keychain'
  pass.placeholder=exists?'Enter passphrase':'At least 12 characters'
  fields.forEach(([input],i)=>{
   input.disabled=exists&&!entries
   const saved=i?(entries?.github??entries?.repos?.[repo()]):entries?.model
   const state=input.disabled?'Locked':input.value.trim()!==(saved||'')?'Unsaved':saved?'Saved':'Empty'
   badges[i].textContent=state
   badges[i].dataset.state=state
  })
  el('vault-password-row').hidden=!!entries;
  el('vault-open').hidden=!!entries;
  el('vault-open').textContent=exists?'Unlock vault':'Create vault and save';
  const bound=!!localStorage.getItem(deviceSlot);
  el('vault-enrol').hidden=!deviceAvailable||!exists||bound||!!entries;
  el('vault-device').hidden=!bound||!exists||!deviceAvailable||!!entries;
  el('vault-remove').hidden=!bound||!entries;
  pass.autocomplete=exists?'current-password':'new-password';
  el('vault-save').hidden=el('vault-lock').hidden=!entries;
 }
 function lock(){
  if(entries)audit('vault','lock','LOCK','policy');
  generation++;forgetSession();
  clearProjectTokens();github.value='';model.value='';
  entries=key=salt=snapshot=null;pass.value='';status.textContent='Vault locked.';render();github.dispatchEvent(new Event('vaultchange'));
 }
 async function act(action){
  generation++;
  controls.disabled=true;
  try{
   if(action!=='save'){
    const original=localStorage.getItem(slot);
    if(action!=='device'&&action!=='mac'&&(!pass.value||(!original&&pass.value.length<12)))throw Error(original?'Enter your vault passphrase.':'Choose a passphrase of at least 12 characters.');
    const record=original&&JSON.parse(original);
    const nextSalt=record?decode(record.salt):crypto.getRandomValues(new Uint8Array(16));
    const previousBinding=localStorage.getItem(deviceSlot);
    if(action==='enrol'){
     if(!record)throw Error('Create your vault first.');
     const binding=await enroll(record,pass.value);
     if(localStorage.getItem(slot)!==original||localStorage.getItem(deviceSlot)!==previousBinding)throw Error('Vault changed. Retry.');
     localStorage.setItem(deviceSlot,JSON.stringify(binding));pass.value='';
     audit('vault','enrol','SUCCESS','user');
     status.textContent='Device unlock enabled. Choose Unlock with device.';return;
    }
    const attempt=generation
    let nextKey,binding
    if(action==='mac'){
     try{
      const raw=await mac('unlock',localStorage.getItem(macSlot))
      nextKey=await crypto.subtle.importKey('raw',decode(raw),'AES-GCM',false,['encrypt','decrypt'])
     }catch{throw Error('Keychain locked or unavailable. Retry or use your passphrase.')}
    }else if(action==='device')nextKey=await unlockDevice(JSON.parse(previousBinding),record)
    else nextKey=await derive(pass.value,nextSalt,action==='bind')
    if(action==='device'&&localStorage.getItem(deviceSlot)!==previousBinding)throw Error('Device unlock changed. Retry.');
    const name=repo();
    
    const next=record?await unseal(nextKey,record):{model:model.value.trim(),github:github.value.trim(),repos:{},lastRepo:name};
    if(action==='bind'){
     const raw=await crypto.subtle.exportKey('raw',nextKey)
     try{
      binding=await mac('bind',encode(raw))
      nextKey=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt'])
     }catch{throw Error('Keychain unavailable. Use the passphrase option.')}
     finally{new Uint8Array(raw).fill(0)}
    }
    const stored=original??await seal(nextKey,nextSalt,next);
    if(localStorage.getItem(slot)!==original)throw Error('Vault changed in another tab. Retry.');
    if(attempt!==generation)return
    if(!record)localStorage.setItem(slot,stored);
    if(binding)localStorage.setItem(macSlot,binding)
    key=nextKey;salt=nextSalt;snapshot=stored;entries=next;setUnlockedGithubToken(entries.github);pass.value='';
    if(record){
     if(!repo()){
      const last=entries.lastRepo||Object.keys(entries.repos)[0];
      if(last)el('app-url').value='https://github.com/'+last;
     }
     model.value=entries.model;restoreRepo();
    }
    const count=new Set([...Object.values(entries.repos),entries.github].filter(Boolean)).size;
    status.textContent=(record?'Unlocked. ':'Vault created. ')+(count||entries.model?
     'Saved: '+count+' GitHub token(s). OpenAI key: '+(entries.model?'saved.':'empty.'):'Vault is empty. Enter a key below, then choose Save credentials.');
   }else{
    const name=repo();
    
    if((entries.model&&!model.value.trim()||entries.github&&!github.value.trim())&&!confirm('Remove the saved credentials you cleared?'))return
    const next={model:model.value.trim(),github:github.value.trim(),repos:{...entries.repos},lastRepo:name||entries.lastRepo};
    
    const stored=await seal(key,salt,next);
    if(localStorage.getItem(slot)!==snapshot)throw Error('Vault changed. Lock and unlock before saving.');
    localStorage.setItem(slot,stored);entries=next;snapshot=stored;restoreRepo();
    status.textContent='Credentials saved on this device.';
   }
   audit('vault',['open','bind','mac'].includes(action)?'unlock':action,'SUCCESS','user');
  }catch(e){audit('vault',['open','bind','mac'].includes(action)?'unlock':action,'FAILURE','failed');status.textContent=e.name==='OperationError'?'Unable to unlock. Check your passphrase.':e.message;}
  finally{controls.disabled=false;if(document.hidden)background();render();github.dispatchEvent(new Event('vaultchange'));}
 }
 el('vault-enrol').onclick=()=>act('enrol');
 el('vault-device').onclick=()=>act('device');
 el('vault-remove').onclick=()=>{localStorage.removeItem(deviceSlot);audit('vault','remove','SUCCESS','user');status.textContent='Device unlock disabled.';render()};
 el('vault-open').onclick=()=>act('open');el('vault-save').onclick=()=>act('save');el('vault-lock').onclick=()=>{window.dispatchEvent(new Event('qa-revoke-map'));lock()};
 window.addEventListener('storage',e=>{if(e.key===macSlot||e.key===slot||e.key===deviceSlot||e.key===null){window.dispatchEvent(new Event('qa-revoke-map'));lock()}});
 
 render();
}
