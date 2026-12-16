const {ipcRenderer,contextBridge}=require('electron')
if(process.isMainFrame)contextBridge.exposeInMainWorld('desktopHost',{
 android:(op,serial)=>ipcRenderer.invoke('android:check',op,serial),
 publish:process.argv.includes("--publish-qa"),
 connected:process.argv.includes('--qa-network-on')
})
