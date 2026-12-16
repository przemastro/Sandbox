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
