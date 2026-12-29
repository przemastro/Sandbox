const {ipcRenderer,contextBridge}=require('electron')
if(process.isMainFrame)contextBridge.exposeInMainWorld('desktopHost',{
 assistantInput:(op,id,key)=>ipcRenderer.invoke('assistant:input',op,id,key),
 ollama:(op,id,input)=>ipcRenderer.invoke('local:model',op,id,input),
 keychain:process.platform==='darwin'?(op,value)=>ipcRenderer.invoke('vault:keychain',op,value):null,
 android:(op,serial,pkg,move)=>ipcRenderer.invoke('android:check',op,serial,pkg,move),
 publish:process.argv.includes("--publish-qa"),
 connected:process.argv.includes('--qa-network-on')
})
