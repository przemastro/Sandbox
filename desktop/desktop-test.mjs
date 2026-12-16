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
