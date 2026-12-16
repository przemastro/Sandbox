const {contextBridge,ipcRenderer}=require('electron')
if(process.isMainFrame)contextBridge.exposeInMainWorld('desktopHost',{
 preview:payload=>ipcRenderer.invoke("qa:preview",payload),
 connected:process.argv.includes('--qa-network-on')
})
