const {ipcRenderer,contextBridge}=require('electron')
if(process.isMainFrame)contextBridge.exposeInMainWorld('desktopHost',{
 android:(op,serial,pkg)=>ipcRenderer.invoke('android:check',op,serial,pkg),
 publish:process.argv.includes("--publish-qa"),
 connected:process.argv.includes('--qa-network-on')
})
