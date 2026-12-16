import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync as read} from 'node:fs'
const html=read('ui/index.html','utf8')
test('desktop controls resolve to packaged screens',()=>{
 for(const [,id] of read('ui/desktop.js','utf8').matchAll(/\bel\('([\w-]+)'\)/g))
 assert.ok((html+read('ui/desktop.js','utf8')).includes('id="'+id+'"'),id)
 for(const id of ['workflow','audit-panel','budget-form','repos-panel','credentials-panel','history','maintenance'])assert.ok(html.includes('id="'+id+'"'))
 assert.ok(!html.includes('src="pwa.js"'))
})
import {allowedRequest} from './policy.cjs'
test('network profile is explicit and scoped',()=>{
 for(const [url,method,resourceType] of [['https://api.openai.com/v1/chat/completions','POST','xhr'],['https://api.github.com/repos/a/b','GET','xhr'],['ws://127.0.0.1:47831/bridge','GET','webSocket']]){
  assert.equal(allowedRequest({url,method,resourceType},false),false)
  assert.equal(allowedRequest({url,method,resourceType},true),true)
 }
 for(const url of ['https://api.github.com.evil.example/repos/a/b','https://api.openai.com/v1/files','http://api.github.com/repos/a/b','https://raw.githubusercontent.com:8443/x'])assert.equal(allowedRequest({url,method:'GET',resourceType:'xhr'},true),false)
})
import {target,install} from './browser.cjs'
import {browserCheck} from './ui/mission-engine.js'
test('preview limits and session ownership',async()=>{
 const origin='https://demo.example'
 assert.equal(target(origin+'/qa',origin).pathname,'/qa')
 for(const url of ['http://demo.example','https://demo.example.evil.example','https://user@demo.example','file:///x'])assert.throws(()=>target(url,origin))
 let receive
 const sender={mainFrame:{}}
 install({ipcMain:{handle:(_,fn)=>receive=fn}},()=>({webContents:sender,isDestroyed:()=>false}))
 await assert.rejects(receive({sender,senderFrame:{}},{type:'ping'}))
 const event={sender,senderFrame:sender.mainFrame}
 assert.ok((await receive(event,{type:'ping'})).version)
 await assert.rejects(receive(event,{type:'capture',id:'other'}))
 const v={headings:['QA Home'],id:'2'}
 assert.equal(browserCheck(v,'QA Home','1').result,'Pass')
 assert.equal(browserCheck(v,'QA Home','2').result,'Inconclusive')
})
