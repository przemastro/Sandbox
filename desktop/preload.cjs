const {ipcRenderer,contextBridge}=require('electron')
if(process.isMainFrame)contextBridge.exposeInMainWorld('desktopHost',{
 android:(op,serial,pkg,move)=>ipcRenderer.invoke('android:check',op,serial,pkg,move),
 publish:process.argv.includes("--publish-qa"),
 connected:process.argv.includes('--qa-network-on')
})
