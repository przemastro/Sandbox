let socket;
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
  return socket?.readyState===WebSocket.OPEN;
}

export function disconnectAndroidBridge() {
  if (socket) socket.close(1000,'User disconnected');
  socket=undefined;
  for (const [id,entry] of pending) {
    clearTimeout(entry.timer);
    entry.reject(new Error('Android Bridge disconnected.'));
    pending.delete(id);
  }
  notify({type:'state',state:'disconnected'});
}

export function connectAndroidBridge(code) {
  disconnectAndroidBridge();
  return new Promise((resolve,reject)=>{
    if (!/^\d{6}$/.test(code)) { reject(new Error('Enter the six-digit code shown in Android Bridge.')); return; }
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
    const fail=message=>{
      if(settled)return;
      settled=true;
      clearTimeout(timer);
      reject(new Error(message));
    };
    timer=setTimeout(()=>{
      if (!paired) {
        fail('No response from Android Bridge at 127.0.0.1:47831 within 7 seconds. Confirm Orchestrator and Bridge are open on this same phone, then restart the Bridge service.');
        channel.close();
      }
    },7000);
    channel.addEventListener('open',()=>{
      try { channel.send(JSON.stringify({type:'pair',code})); }
      catch(error) { fail('Could not send the pairing request: '+(error?.message||'unknown WebSocket error')+'.'); }
    });
    channel.addEventListener('message',event=>{
      let message;
      try { message=JSON.parse(event.data); } catch { return; }
      if (message.type==='paired') {
        paired=true;
        settled=true;
        clearTimeout(timer);
        notify({type:'state',state:'connected'});
        resolve(message);
        return;
      }
      if (message.type==='pair-error') {
        channel.close();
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
      if (socket===channel) socket=undefined;
      if (!paired) {
        const detail=event.reason?' Bridge closed the connection: '+event.reason:'';
        fail('Connection closed before pairing (WebSocket code '+event.code+'). Check the current pairing code and that both apps are open on this phone.'+detail);
      }
      notify({type:'state',state:'disconnected'});
    });
    channel.addEventListener('error',()=>{
      if (!paired) fail('The browser could not reach Android Bridge at 127.0.0.1:47831. Check that Orchestrator is open on this same phone and that Chrome allows local network access.');
      notify({type:'state',state:'error'});
    });
  });
}

export function androidBridgeCommand(type,fields={}) {
  if (!androidBridgeConnected()) return Promise.reject(new Error('Connect Android Bridge first.'));
  const requestId='android-'+(++sequence);
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{
      pending.delete(requestId);
      reject(new Error('Android Bridge did not respond to '+type+'.'));
    },10000);
    pending.set(requestId,{resolve,reject,timer});
    socket.send(JSON.stringify({type,requestId,...fields}));
  });
}
