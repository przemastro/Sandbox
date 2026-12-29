const {ipcMain,app,protocol,session,BrowserWindow}=require('electron');
const {join}=require('node:path');
const {readFileSync}=require('node:fs');
const connected=process.argv.includes("--connected")&&!process.argv.includes("--demo");
const {resource,origin,allowedRequest}=require('./policy.cjs');
// A Codex cold launch must not duplicate an existing Hub, including offline windows.
if(!app.requestSingleInstanceLock()&&process.argv.includes('--radar-launch'))app.quit()
app.enableSandbox();
protocol.registerSchemesAsPrivileged([{scheme:'qaapp',privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true}}]);
const root=join(__dirname,'ui');
const types={html:'text/html',css:'text/css',js:'text/javascript',svg:'image/svg+xml',png:'image/png'};
let win;
function openWindow(){
  win=new BrowserWindow({width:1440,height:940,minWidth:990,minHeight:700,backgroundColor:'#0b1120',
    webPreferences:{preload:join(__dirname,"preload.cjs"),additionalArguments:connected?["--qa-network-on",...(process.argv.includes('--publish-qa')?['--publish-qa']:[])]:[],sandbox:true,nodeIntegration:false,contextIsolation:true,webSecurity:true,webviewTag:false,spellcheck:false,devTools:false}});
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',(e,url)=>{if(resource(url)!=='index.html')e.preventDefault()});
  win.loadURL(origin+(process.argv.includes('--demo')||process.argv.includes('--classic')?'/index.html#run':'/index.html#assistants'));
}
app.whenReady().then(()=>{
  const s=session.defaultSession;
  s.setPermissionRequestHandler((_wc,_perm,cb)=>cb(false));
  s.setPermissionCheckHandler(()=>false);
  s.webRequest.onBeforeRequest((d,cb)=>cb({cancel:!allowedRequest(d,connected&&process.argv.includes("--publish-qa")?"publish":connected)}));
  const hash=readFileSync(join(__dirname,'frame.hash'),'utf8').trim();
  const csp="default-src 'none'; script-src 'self' 'sha256-"+hash+"'; worker-src 'self' blob:; frame-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src "+(connected?"https://api.github.com https://raw.githubusercontent.com https://api.openai.com":"'none'")+"; base-uri 'none'; form-action 'none'";
  protocol.handle('qaapp',req=>{
    const file=resource(req.url);
    if(!file||req.method!=='GET')return new Response(null,{status:403});
    try{
      const headers={'Content-Type':types[file.split('.').pop()],'X-Content-Type-Options':'nosniff'};
      if(file==='index.html')headers['Content-Security-Policy']=csp;
      return new Response(readFileSync(join(root,file==='index.html'&&process.argv.includes('--demo')?'studio.html':file)),{headers});
    }catch{return new Response(null,{status:404})}
  });
  openWindow();
  app.on('activate',()=>{if(!BrowserWindow.getAllWindows().length)openWindow()});
});
app.on('window-all-closed',()=>app.quit());

const {adapter}=require('./android.cjs')
let checking=false,activeMove
ipcMain.handle('android:check',async(event,op,serial,pkg,move)=>{
 const frame=event.senderFrame
 if(process.argv.includes('--demo')||!frame||event.sender!==win?.webContents||frame!==event.sender.mainFrame||resource(frame.url)!=='index.html')throw Error('Android access denied')
 if(op==='cancelMove'){activeMove?.abort();return}
 if(checking)throw Error('Check in progress')
 checking=true
 try{
  if(["observe","move"].includes(op)&&!connected)throw Error("Use connected mode")
  if(op==='move')activeMove=new AbortController()
  return await adapter(op,serial,undefined,pkg,move,activeMove?.signal)
 }finally{checking=false;activeMove=null}
})

if(process.platform==='darwin'&&!process.argv.includes('--demo')){
 const {safeStorage,dialog}=require('electron')
 ipcMain.handle('vault:keychain',(event,op,value)=>{
  const frame=event.senderFrame
  if(!frame||event.sender!==win?.webContents||frame!==event.sender.mainFrame||
     resource(frame.url)!=='index.html'||typeof value!=='string'||value.length>1024)
   throw Error('Vault access denied')
  if(!safeStorage.isEncryptionAvailable())throw Error('Keychain unavailable')
  const valid=s=>/^[A-Za-z0-9+/]{43}=$/.test(s)
  const prefix='qa-assistant:vault:v1:'
  if(op==='bind'&&valid(value))return safeStorage.encryptString(prefix+value).toString('base64')
  if(op==='unlock'&&dialog.showMessageBoxSync(win,{
   type:'question',message:'Unlock QA Assistant credentials using macOS Keychain?',
   buttons:['Cancel','Unlock'],defaultId:0,cancelId:0
  })===1){
   const data=safeStorage.decryptString(Buffer.from(value,'base64'))
   if(data.startsWith(prefix)&&valid(data.slice(prefix.length)))return data.slice(prefix.length)
  }
  throw Error('Keychain unlock unavailable')
 })
}

const {ollama}=require('./ollama.cjs')
const localCalls=new Map()
ipcMain.handle('local:model',async(event,op,id,input)=>{
 const frame=event.senderFrame
 if(process.argv.includes('--demo')||!frame||event.sender!==win?.webContents||frame!==event.sender.mainFrame||resource(frame.url)!=='index.html'||typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id))throw Error('Access denied')
 if(op==='cancel'){localCalls.get(id)?.abort();return}
 if(localCalls.has(id)||localCalls.size>=3)throw Error('Local model busy')
 const controller=new AbortController()
 localCalls.set(id,controller)
 const timer=setTimeout(()=>controller.abort(),op==='list'?5000:60000)
 try{return await ollama(op,input,controller.signal)}
 finally{clearTimeout(timer);localCalls.delete(id)}
})

require('./assistant-inputs.cjs').installInputs({ipcMain,app,resource,connected,windowRef:()=>win})

require('./radar-bridge.cjs').installRadar({ipcMain,app,resource,connected,windowRef:()=>win})
