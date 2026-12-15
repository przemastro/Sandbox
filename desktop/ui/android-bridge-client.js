import {authorizeBridge} from './bridge-policy.js';
let socket, session, connecting;
let generation=0;
let sequence=0;
const pending=new Map();
const listeners=new Set();

function notify(event) {
  for (const listener of listeners) listener(event);
}

export function onAndroidBridge(listener) {
  listeners.add(listener);
  return ()=>listeners.delete(listener);
}

export function androidBridgeConnected() {
  return !!session && session===socket && session.readyState===WebSocket.OPEN;
}

export function disconnectAndroidBridge() {
  generation++;
  connecting=undefined;
  session=undefined;
  if (socket) socket.close(1000,'User disconnected');
  socket=undefined;
  for (const [id,entry] of pending) {
    clearTimeout(entry.timer);
    entry.reject(new Error('Android Bridge disconnected.'));
    pending.delete(id);
  }
  notify({type:'state',state:'disconnected'});
}

export function connectAndroidBridge(code, options={}) {
  if(connecting)return connecting;
  disconnectAndroidBridge();
  const attempt=generation;
  connecting=(async()=>{
    for(let i=0;i<4;i++){
      if(attempt!==generation)throw new Error('Connection cancelled.');
      try{return await pairOnce(code,attempt,options);}
      catch(error){
        if(!error.retryable || i===3 || generation!==attempt)throw error;
        await new Promise(resolve=>setTimeout(resolve,500*(i+1)));
      }
    }
  })().finally(()=>{if(generation===attempt)connecting=undefined;});
  return connecting;
}

function pairOnce(code,attempt,options){
  return new Promise((resolve,reject)=>{
    if (!options.token && !/^\d{6}$/.test(code)) { reject(new Error('Enter the six-digit code shown in Android Bridge.')); return; }
    let channel;
    try { channel=new WebSocket('ws://127.0.0.1:47831/bridge'); }
    catch(error) {
      reject(new Error('The browser refused the local Bridge connection: '+(error?.message||'WebSocket could not be created.')));
      return;
    }
    socket=channel;
    let paired=false;
    let settled=false;
    let timer;
    const fail=(message,retryable=false)=>{
      if(settled)return;
      settled=true;
      clearTimeout(timer);
      reject(Object.assign(new Error(message),{retryable}));
    };
    timer=setTimeout(()=>{
      if (!paired) {
        fail('No response from Android Bridge at 127.0.0.1:47831 within 7 seconds. Confirm Orchestrator and Bridge are open on this same phone, then restart the Bridge service.');
        channel.close();
      }
    },15000);
    channel.addEventListener('open',()=>{
      if(settled||attempt!==generation){channel.close();return;}
      try { channel.send(JSON.stringify(options.token?{type:'resume',token:options.token}:{type:'pair',code,remember:!!options.remember})); }
      catch(error) { fail('Could not send the pairing request: '+(error?.message||'unknown WebSocket error')+'.'); }
    });
    channel.addEventListener('message',event=>{
      if(socket!==channel || attempt!==generation || (settled&&!paired))return;
      let message;
      try { message=JSON.parse(event.data); } catch { return; }
      if (message.type==='paired') {
        session=channel;paired=true;
        settled=true;
        clearTimeout(timer);
        notify({type:'state',state:'connected'});
        resolve(message);
        return;
      }
      if (message.type==='pair-error') {
        channel.close();
        if(options.token){fail('Saved pairing expired. Enter the pairing code.');return;}
        fail(message.message || 'Android Bridge rejected the pairing code. Read the current six-digit code in the Bridge app and try again.');
        return;
      }
      if (message.type==='response' && pending.has(message.requestId)) {
        const request=pending.get(message.requestId);
        pending.delete(message.requestId);
        clearTimeout(request.timer);
        if (message.ok) request.resolve(message.data ?? {});
        else request.reject(new Error(message.error || 'Android Bridge command failed.'));
        return;
      }
      notify(message);
    });
    channel.addEventListener('close',event=>{
      clearTimeout(timer);
      if(socket!==channel || generation!==attempt){fail('Connection cancelled.');return;}
      socket=undefined;
      session=undefined;
      if(!paired){
        if(event.code===1008)fail(event.reason || 'Pairing rejected.');
        else fail('Bridge unavailable. Open QA Android Bridge on this phone and wait for Ready.',true);
      }
      for(const entry of pending.values()){
        clearTimeout(entry.timer);
        entry.reject(new Error('Android Bridge disconnected.'));
      }
      pending.clear();
      notify({type:'state',state:'disconnected'});
    });
    // The close event follows a failed handshake and carries the rejection code.

  });
}

export function androidBridgeCommand(type,fields={}) {
  if (!androidBridgeConnected()) return Promise.reject(new Error('Connect Android Bridge first.'));
  let payload;
  try {payload=authorizeBridge('android',type,fields)} catch(error){return Promise.reject(error)}
  const requestId='android-'+(++sequence);
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{
      pending.delete(requestId);
      reject(new Error('Android Bridge did not respond to '+type+'.'));
    },type==='prepare-scenario-app'?20000:10000);
    pending.set(requestId,{resolve,reject,timer});
    socket.send(JSON.stringify({...payload,requestId}));
  });
}
