const {contextBridge}=require('electron')
if(process.isMainFrame)contextBridge.exposeInMainWorld('desktopHost',{
 publish:process.argv.includes("--publish-qa"),
 connected:process.argv.includes('--qa-network-on')
})
