import {audit,flushAudit} from './security-audit.js';
const key='qa-safety-stop-v1';
const latch=new AbortController();
const stoppedError=()=>new DOMException('Emergency stop active. Check the phone before unlocking.','AbortError');
function stored(){
 try{return !!globalThis.localStorage?.getItem(key)}catch{return true}
}
export function stopState(){
 if(latch.signal.aborted)return 'active'
 try{return localStorage.getItem(key)?'active':'clear'}catch{return 'unknown'}
}
export function stopped(){
 if(stored()&&!latch.signal.aborted)latch.abort(stoppedError());
 return latch.signal.aborted;
}
export function stopAll(){
 audit('safety','stop-all','STOP','user');
 try{localStorage.setItem(key,'stopped')}catch{}
 latch.abort(stoppedError());
}
export function requireRunning(){
 if(stopped())throw stoppedError();
}
export function missionController(){
 stopped();
 const local=new AbortController();
 return {signal:AbortSignal.any([local.signal,latch.signal]),abort:()=>local.abort()};
}
export async function guardedRequest(signal,request){
 requireRunning();
 const combined=AbortSignal.any(signal?[signal,latch.signal]:[latch.signal]);
 combined.throwIfAborted();
 const result=await request(combined);
 combined.throwIfAborted();
 requireRunning();
 return result;
}
export function checkCommand(adapter,type){
 const cleanup=adapter==='android'?['stop-exploration','stop-scenarios','scenario-result','exploration-result','exploration-finished','forget-browser']:['finish'];
 if(!cleanup.includes(type))requireRunning();
}
let occupied=false;
export async function withPhone(action,locks=globalThis.navigator?.locks){
 requireRunning();
 const busy=()=>{audit('mission','phone-lock','DENY','busy');return Error('Android is in use. Finish the active phone run first.')};
 if(occupied)throw busy();
 if(!locks?.request)throw Error('Android execution requires Web Locks. Open QA Assistant in a supported HTTPS browser.');
 occupied=true;
 try{
  return await locks.request('qa-exclusive-android-v1',{mode:'exclusive',ifAvailable:true},async lock=>{
   if(!lock)throw busy();
   requireRunning();
   audit('mission','phone-lock','ALLOW');
   return action();
  });
 }finally{occupied=false}
}
export function installStop(onStop){
 const button=document.getElementById('qa-stop-all'),text=document.getElementById('qa-stop-state');
 function render(){
  const blocked=latch.signal.aborted;
  button.disabled=false;
  if(blocked)for(const page of document.querySelectorAll('#maintenance'))page.inert=true;
  button.textContent=blocked?'Unlock & reload':'Stop all';
  text.textContent=blocked?'Stopped here. Verify the phone before unlocking. Other stopped tabs need a reload.':'Safety controls';
  document.getElementById('qa-safety').classList.toggle('halted',blocked);
 }
 latch.signal.addEventListener('abort',()=>{
  render();
  window.dispatchEvent(new Event('qa-revoke-map'));
  void Promise.resolve(onStop()).catch(()=>{});
 },{once:true});
 window.addEventListener('storage',event=>{
  if(event.key===key&&event.newValue)latch.abort(stoppedError());
 });
 window.addEventListener('pageshow',stopped);
 button.onclick=async()=>{
  if(!stopped()){stopAll();return}
  if(!confirm('Allow new requests and reload? Verify that the phone has stopped first.'))return;
  try{localStorage.setItem('qa-last-unlock',String(Date.now()));localStorage.removeItem(key);audit('safety','unlock','UNLOCK','user');await Promise.race([flushAudit(),new Promise(resolve=>setTimeout(resolve,1000))]);location.reload()}catch{text.textContent='Cannot unlock. Check browser storage.'}
 };
 stopped();render();
}
