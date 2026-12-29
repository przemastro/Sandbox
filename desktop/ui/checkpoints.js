import {audit} from './security-audit.js';
import {update,checkpoint} from './device-store.js';
const prefix='qa-device-resume-v2:';
const encode=bytes=>{
 let s='';for(let i=0;i<bytes.length;i+=16384)s+=String.fromCharCode(...bytes.subarray(i,i+16384));
 return btoa(s);
};
const decode=str=>Uint8Array.from(atob(str),ch=>ch.charCodeAt(0));
export async function seal(id,raw,data){
 const key=await crypto.subtle.importKey('raw',decode(raw),'AES-GCM',false,['encrypt']);
 const iv=crypto.getRandomValues(new Uint8Array(12)),additionalData=new TextEncoder().encode(id);
 const bytes=new TextEncoder().encode(JSON.stringify(data,(k,v)=>['token','headers','instructions','image','apiKey','password'].includes(k)?undefined:v));
 if(bytes.length>890000)throw Error('Checkpoint exceeds 890 KB.');
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData},key,bytes);
 return encode(iv)+encode(new Uint8Array(cipher));
}
export async function unseal(id,raw,payload){
 const key=await crypto.subtle.importKey('raw',decode(raw),'AES-GCM',false,['decrypt']);
 const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(payload.slice(0,16)),additionalData:new TextEncoder().encode(id)},key,decode(payload.slice(16)));
 return JSON.parse(new TextDecoder().decode(plain));
}
export function checkScope(saved,current){
 if(saved===current)return;
 let reason='Mission configuration';
 try{
  const a=JSON.parse(saved),b=JSON.parse(current);
  reason=['Android target','Installed build','Application repository','Mission sources','Workflow or skill revision']
   .find((_,i)=>JSON.stringify(a[i])!==JSON.stringify(b[i]))||reason;
  if(reason==='Android target')reason+=' (saved: '+(a[0]||'none')+', current: '+(b[0]||'none')+')';
 }catch{}
 audit('mission','scope-check','DENY','scope-changed');
 throw Error(reason+' changed. Restore the original configuration first.');
}
export function scopeFor(bridge,revisions){
 const target=bridge.target.value;
 return JSON.stringify([target,sessionStorage.getItem('qa-installed-build:'+target),document.getElementById('app-url').value.trim(),bridge.sources().map(s=>[s.name,s.ref,s.kind,s.path]),revisions]);
}
async function request(id,body){
 return update('checkpoint:'+id,row=>checkpoint(row,body));
}
// Manual recovery may select a package, never launch it or replay a step.
export async function restoreTarget(data,bridge,kind){
 const scope=JSON.parse(data.scope);
 const [saved,build]=scope,current=bridge.target.value;
 const target=saved||data.runTarget||current;
 if(!target)return;
 if(!saved&&!data.runTarget){
  if(kind!=='stories'||![1,2,3].includes(data.step))throw Error('No Android app was saved. Clear the Android selection before resuming.');
  if(!confirm('This mission had no Android target. Use '+current+' for the remaining steps?'))throw Error('Restore cancelled.');
 }
 if(target!==current||build||bridge.connected()){
  if(!bridge.connected())throw Error('Connect Android adapter to restore '+target+'. Current selection: '+(current||'none')+'.');
  if(current&&target!==current&&!confirm('Switch Android target from '+current+' to the saved app '+target+'?'))throw Error('Restore cancelled. Saved app: '+target);
  let result;
  try{result=await bridge.command('select-app',{packageName:target})}
  catch(e){throw Error('Open '+target+' on the phone, then retry Resume. '+e.message)}
  if(result.packageName!==target)throw Error('Android adapter did not confirm '+target+'.');
  if(bridge.target.value!==current&&bridge.target.value!==target)throw Error('Selection changed during recovery. Retry Resume.');
  const key='qa-installed-build:'+target;
  if(result.build)sessionStorage.setItem(key,result.build);else sessionStorage.removeItem(key);
  if(!Array.from(bridge.target.options).some(o=>o.value===target))bridge.target.add(new Option((result.label||target)+' · '+target,target));
  bridge.target.value=target;
  bridge.target.disabled=false;
  bridge.onTargetRestored?.(result);
  if(build&&build!==result.build)throw Error(target+' requires build '+build+'. Installed: '+(result.build||'unknown')+'.');
 }
 scope[0]=target;
 scope[1]=build||sessionStorage.getItem('qa-installed-build:'+target);
 data.scope=JSON.stringify(scope);
 data.runTarget=target;
}
export function recovery(kind,restore,prepare){
 const panel=document.createElement('section'),message=document.createElement('small'),list=document.createElement('div');
 panel.className='panel mission-recovery';message.role='status';list.className='saved-missions';
 panel.append(message,list);
 const versions=new Map();
 let active,restoring=false;
 async function auto(){
  if(active||restoring)return false;
  const candidates=[];
  for(const key of Object.keys(localStorage).filter(k=>k.startsWith(prefix))){
   try{
    const meta=JSON.parse(localStorage.getItem(key));
    if(meta?.kind===kind)candidates.push({id:key.slice(prefix.length),meta});
   }catch{}
  }
  if(candidates.length!==1)return false;
  const {id,meta}=candidates[0];
  if(meta.paused||Number(localStorage.getItem('qa-last-unlock')||0)>Number(meta.time||0)){message.textContent='Paused · use Resume to review the next step.';draw();return false}
  restoring=true;
  try{
   const {payload,revision}=await request(id);
   if(active||!payload)return false;
   const data=await unseal(id,meta.key,payload);
   if(data.devicePending||data.modelPending||data.runId!==id&&data.id!==id){
    message.textContent=data.devicePending?'Android outcome pending · use Android recovery.':'Outcome unknown · review before retrying. No request repeated.';
    draw();return false;
   }
   restore(data,true);
   versions.set(id,revision);active=id;
   message.textContent='Progress restored · no model or device request repeated.';
   draw();return true;
  }catch(e){message.textContent=e.message;draw();return false}
  finally{restoring=false}
 }

 function draw(){
  list.replaceChildren();
  for(const key of Object.keys(localStorage).filter(k=>k.startsWith(prefix))){
   let meta;try{meta=JSON.parse(localStorage.getItem(key))}catch{continue}
   const id=key.slice(prefix.length);
   if(!meta||meta.kind!==kind||active===id)continue;
   const line=document.createElement('div'),load=document.createElement('button'),remove=document.createElement('button');
   line.className='saved-mission';
   const info=document.createElement('span'),stamp=document.createElement('small');
   info.textContent=(meta.paused?'Paused':'Saved')+' · Step '+meta.next;
   stamp.textContent=new Date(meta.time).toLocaleString('en-GB');info.append(stamp);line.append(info);
   load.type=remove.type='button';
   load.textContent='Resume';remove.textContent='Discard';load.className='primary';remove.className='secondary';
   const feedback=document.createElement('small');
   feedback.setAttribute?.('role','status');feedback.style.gridColumn='1 / -1';
   const report=text=>{feedback.textContent=message.textContent=text};
   for(const button of [load,remove])button.onclick=async()=>{
    if(restoring){report('Restoring a checkpoint…');return}
    if(active&&button===load){report('Finish the active mission first.');return}
    if(button===remove&&!confirm('Discard this saved checkpoint?'))return;
    restoring=true;load.disabled=remove.disabled=true;feedback.textContent=button===load?'Restoring…':'Discarding…';
    try{
     const {payload,revision}=await request(id);
     if(!payload){localStorage.removeItem(key);draw();throw Error('This run has already ended.')}
     if(button===remove){await request(id,{revision,payload:''});localStorage.removeItem(key);draw();return}
     const data=await unseal(id,meta.key,payload);
     if(data.devicePending)throw Error('Android step interrupted. Retrieve its result in Android recovery. Do not replay it.');
     if(data.modelPending&&!confirm('The previous AI request may have been billed. Check the budget before manually retrying. Restore the last completed step?')){report('Restore cancelled.');return}
     if(data.runId!==id&&data.id!==id)throw Error('Mission ID mismatch.');
     if(prepare)await prepare(data);
     if(active)throw Error("A mission started during recovery.");
     restore(data);
     if(meta.paused&&meta.revision===revision)localStorage.setItem(key,JSON.stringify({...meta,paused:false}));
     versions.set(id,revision);active=id;
     message.textContent='Restored · review the next step before continuing.';draw();
    }catch(e){if(e.status===404&&button===remove){localStorage.removeItem(key);draw()}report(e.message||'Cannot open this checkpoint in this browser.')}
    finally{restoring=false;load.disabled=remove.disabled=false}
   };
   line.append(load,remove,feedback);list.append(line);
  }
  panel.hidden=panel.childElementCount===2&&!list.childElementCount&&!message.textContent;
 }
 async function save(id,data,next){
  const key=prefix+id,meta=JSON.parse(localStorage.getItem(key)||'null')||{key:encode(crypto.getRandomValues(new Uint8Array(32))),kind};
  const payload=await seal(id,meta.key,{...data,[kind==='stories'?'runId':'id']:id});
  if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({...meta,next,time:Date.now()}));
  const result=await request(id,{revision:versions.get(id)||0,payload});
  versions.set(id,result.revision);active=id;
  localStorage.setItem(key,JSON.stringify({...meta,next,paused:false,revision:result.revision,time:Date.now()}));
  message.textContent=data.devicePending?'Android execution pending · automatic replay disabled.':'Checkpoint #'+result.revision+' saved · next step '+next+' · encrypted for this browser.';
  draw();
 }
 async function clear(id){
  if(!id||!versions.has(id))return;
  try{
   await request(id,{revision:versions.get(id),payload:''});
   versions.delete(id);active=null;message.textContent='';draw();
  }catch(e){active=null;message.textContent=e.message;draw()}
  if(!versions.has(id)&&localStorage.getItem(prefix+id)){localStorage.removeItem(prefix+id);draw()}
 }
 draw();
 function pause(paused){
  const key=prefix+active,meta=JSON.parse(localStorage.getItem(key)||'null');
  if(!meta||!versions.has(active)||meta.revision!==versions.get(active))throw Error('Checkpoint changed. Reload before continuing.');
  localStorage.setItem(key,JSON.stringify({...meta,paused}));
  message.textContent=(paused?'Paused':'Restored')+' · checkpoint #'+meta.revision+' · '+new Date(meta.time).toLocaleTimeString('en-GB');
  draw();
 }
 return {panel,auto,save,clear,draw,pause,version:id=>versions.get(id),attach(id,version){if(version){active=id;versions.set(id,version);draw()}},release(){active=null;message.textContent='';draw()},notice(text){message.textContent=text;draw()}};
}

// A story may start without a phone. Bind missing fields only at a step boundary.
export function bindStoryScope(saved,current){
 const prior=JSON.parse(saved),next=JSON.parse(current);
 if(!prior[0]&&next[0])prior[0]=next[0];
 if(prior[0]===next[0]&&!prior[1])prior[1]=next[1];
 checkScope(JSON.stringify(prior),current);
 return current;
}

// Capture the context before planning and recheck after asynchronous boundaries.
export function deviceContract(bridge,signal,checkParent=()=>{}){
 const saved=scopeFor(bridge,[]);
 const [target,build]=JSON.parse(saved);
 if(!target)throw Error('Select the Android application first.');
 return selected=>{
  signal.throwIfAborted();
  checkParent();
  checkScope(saved,scopeFor(bridge,[]));
  if(selected&&(selected.packageName!==target||(build&&String(selected.build??'')!==build))){
   audit('mission','scope-check','DENY','scope-changed');
   throw Error('Android application or installed build changed. Review the mission before running.');
  }
 };
}
