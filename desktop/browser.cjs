const {randomUUID}=require('node:crypto')
function target(raw,origin){
 const u=new URL(raw)
 if(u.protocol!=='https:'||u.username||u.password||(origin&&origin!==u.origin))throw Error('Only the selected HTTPS origin is allowed')
 return u
}
function install({ipcMain,BrowserWindow,session},owner){
 let active
 const close=()=>{const previous=active;active=null;previous?.win.destroy()}
 async function capture(s){
  const wc=s.win.webContents
  target(wc.getURL(),s.origin)
  const epoch=s.epoch
  const headings=await wc.executeJavaScriptInIsolatedWorld(101,[{code:
   "Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6,[role=heading]')).filter(n=>n.checkVisibility({opacityProperty:true,visibilityProperty:true})&&n.getClientRects().length).slice(0,20).map(n=>n.innerText.trim().slice(0,500))"}])
  const image=await wc.capturePage()
  if(active!==s||s.epoch!==epoch||wc.isLoadingMainFrame())throw Error('Page changed. Refresh preview.')
  s.view={id:randomUUID(),headings,screenshot:'data:image/jpeg;base64,'+image.resize({width:960}).toJPEG(78).toString('base64')}
 }
 ipcMain.handle('qa:preview',async(event,p)=>{
  const parent=owner()
  if(!parent||parent.isDestroyed()||event.sender!==parent.webContents||event.senderFrame!==parent.webContents.mainFrame)throw Error('Invalid caller')
  if(p.type==='ping')return {version:'desktop'}
  if(typeof p.id!=='string'||!/^[-\w.:]{1,256}$/.test(p.id))throw Error('Invalid session')
  if(p.type==='open'&&p.manual===true){
   const u=target(p.url)
   close()
   const isolated=session.fromPartition('preview-'+randomUUID())
   isolated.setPermissionCheckHandler(()=>false)
   isolated.setPermissionRequestHandler((_w,_p,cb)=>cb(false))
   isolated.on('will-download',e=>e.preventDefault())
   isolated.webRequest.onBeforeRequest((d,cb)=>{
    try{target(d.url,u.origin);cb({})}catch{cb({cancel:true})}
   })
   const win=new BrowserWindow({parent,width:1100,height:760,webPreferences:{
    session:isolated,sandbox:true,nodeIntegration:false,contextIsolation:true,webSecurity:true,devTools:false,spellcheck:false
   }})
   const s=active={id:p.id,win,origin:u.origin,epoch:0}
   const wc=win.webContents
   wc.setWindowOpenHandler(()=>({action:'deny'}))
   wc.on('did-start-navigation',()=>{s.epoch++;s.view=null})
   win.on('closed',()=>{if(active===s)active=null})
   try{await win.loadURL(u.href);await capture(s);return {}}
   catch(e){if(active===s)close();throw e}
  }
  const s=active
  if(!s||s.id!==p.id)throw Error('Reopen the preview')
  switch(p.type){
   case 'sync':return {captures:s.view?[{view:s.view}]:[],actions:[],closed:false}
   case 'capture':await capture(s);return {}
   case 'focus':s.win.focus();return {}
   case 'finish':close();return {closed:true}
   default:throw Error('Unsupported preview action')
  }
 })
 return close
}
module.exports={target,install}
