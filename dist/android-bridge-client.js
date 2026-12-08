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
    let paired=false;
    const channel=new WebSocket('ws://127.0.0.1:47831/bridge');
    socket=channel;
    const timer=setTimeout(()=>{
      if (!paired) { channel.close(); reject(new Error('Android Bridge did not answer. Check that the companion app is open and its Bridge service is running.')); }
    },7000);
    channel.addEventListener('open',()=>channel.send(JSON.stringify({type:'pair',code})));
    channel.addEventListener('message',event=>{
      let message;
      try { message=JSON.parse(event.data); } catch { return; }
      if (message.type==='paired') {
        paired=true;
        clearTimeout(timer);
        notify({type:'state',state:'connected'});
        resolve(message);
        return;
      }
      if (message.type==='pair-error') {
        clearTimeout(timer);
        channel.close();
        reject(new Error(message.message || 'Pairing code was rejected.'));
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
    channel.addEventListener('close',()=>{
      clearTimeout(timer);
      if (socket===channel) socket=undefined;
      if (!paired) reject(new Error('Could not connect to Android Bridge on this phone.'));
      notify({type:'state',state:'disconnected'});
    });
    channel.addEventListener('error',()=>{
      clearTimeout(timer);
      if (!paired) reject(new Error('Could not reach Android Bridge at 127.0.0.1:47831. Start the companion app on this phone.'));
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
