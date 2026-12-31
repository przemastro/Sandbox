const {ipcRenderer,contextBridge}=require('electron')
let subscribed=false
if(process.isMainFrame)contextBridge.exposeInMainWorld('desktopHost',{
 google:(op,data)=>ipcRenderer.invoke('google:personal',op,data),
 radarHealth:()=>ipcRenderer.invoke('radar:health'),
 onRadarCommand:receive=>{
  if(subscribed||typeof receive!=='function'||!process.argv.includes('--qa-network-on'))return
  subscribed=true
  ipcRenderer.on('radar:command',(_event,command)=>{void receive({runId:command?.runId,assistant:command?.assistant})})
  void ipcRenderer.invoke('radar:ready').catch(()=>{})
 },
 radarReply:(runId,status,report)=>ipcRenderer.invoke('radar:reply',runId,status,report),
 adapters:change=>ipcRenderer.invoke('assistant:adapters',change),
 provider:(id,params)=>ipcRenderer.invoke('assistant:provider',id,params),
 assistantInput:(op,id,key)=>ipcRenderer.invoke('assistant:input',op,id,key),
 keychain:process.platform==='darwin'?(op,value)=>ipcRenderer.invoke('vault:keychain',op,value):null,
 android:(op,serial,pkg,move)=>ipcRenderer.invoke('android:check',op,serial,pkg,move),
 publish:process.argv.includes("--publish-qa"),
 connected:process.argv.includes('--qa-network-on')
})
