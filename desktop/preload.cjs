const {contextBridge}=require('electron')
if(process.isMainFrame)contextBridge.exposeInMainWorld('desktopHost',{
 connected:process.argv.includes('--qa-network-on')
})
