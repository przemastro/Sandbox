import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync as readAsset} from 'node:fs'
const html=readAsset('ui/index.html','utf8')
test('desktop controls resolve to packaged screens',()=>{
 for(const [,id] of readAsset('ui/desktop.js','utf8').matchAll(/\bel\('([\w-]+)'\)/g))
 assert.ok((html+readAsset('ui/desktop.js','utf8')).includes('id="'+id+'"'),id)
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
import {transition} from './ui/mission-state.js'
import {missionSteps,suiteVerdict} from './ui/mission-engine.js'
import {seal,unseal,checkScope} from './ui/checkpoints.js'
import {checkpoint} from './ui/device-store.js'
import * as vault from './ui/credential-vault.js'
import {balance,reserve} from './ui/device-ai.js'
import {selectModel} from './ui/model-selection.js'
import {checkLesson} from './ui/lesson-policy.js'
import {capture} from './ui/execution-snapshot.js'
import {journal} from './ui/security-audit.js'
test('resume cannot replay the prefix or silently change the plan',()=>{
 const plan=['read','approve','execute']
 const it=missionSteps(plan,new AbortController().signal,1)
 assert.deepEqual(it.next().value,[1,'approve'])
 plan[2]='other'
 assert.throws(()=>it.next())
 assert.equal(transition('Paused','Ready'),'Ready')
 assert.throws(()=>transition('Paused','Completed'))
 assert.equal(suiteVerdict([{result:'Pass'}],2),'Inconclusive')
 assert.throws(()=>checkScope('old','new'))
})
test('checkpoint encryption, version conflict and redaction',async()=>{
 const raw=btoa('x'.repeat(32)),row={}
 const payload=await seal('mission',raw,{step:3,token:'private',nested:{apiKey:'private'}})
 assert.deepEqual(await unseal('mission',raw,payload),{step:3,nested:{}})
 await assert.rejects(unseal('different',raw,payload))
 checkpoint(row,{revision:0,payload})
 assert.throws(()=>checkpoint(row,{revision:0,payload}))
})
test('vault authenticates ciphertext',async()=>{
 const salt=crypto.getRandomValues(new Uint8Array(16)),key=await vault.derive('synthetic',salt)
 const record=JSON.parse(await vault.seal(key,salt,{example:'local'}))
 assert.deepEqual(await vault.unseal(key,record),{example:'local'})
 record.data=(record.data[0]==='A'?'B':'A')+record.data.slice(1)
 await assert.rejects(vault.unseal(key,record))
})
test('model route, rolling ledger and stopped budget',()=>{
 const body={model:'gpt-4.1-mini',max_completion_tokens:100,messages:[]}
 assert.equal(selectModel({mode:'economy',provider:'openai'},1,10).model,body.model)
 for(const row of [{},{limits:[0,null,null]},{limits:[null,0,null]},{limits:[null,null,0]}])assert.throws(()=>reserve(row,'a',body),/budget|limits/)
 const row={limits:[2500000,10000000,50000000]}
 reserve(row,'a',body)
 const state=balance(row,'a')
 assert.deepEqual(state.scopes.map(s=>s.limit),[.25,1,5])
 assert.ok(state.pending>0)
 assert.equal(balance(row,'b').scopes[0].spent,0)
})
test('lessons and execution snapshot exclude active content and credentials',()=>{
 checkLesson('Wait for a visible heading.')
 assert.throws(()=>checkLesson('<script>alert(1)</script>'))
 assert.throws(()=>checkLesson('password: secret'))
 const snap=capture({name:'Map',context:{token:'private',steps:[{name:'read',revision:'abc'}]}},'1')
 assert.equal(snap.steps[0].revision,'abc')
 assert.ok(!JSON.stringify(snap).includes('private'))
})
test('security audit filters raw input and supports clearing',async()=>{
 const row={},log=journal(async(k,change)=>change(row))
 log.record('network','request','DENY','invalid-destination',{token:'private'})
 const result=await log.read()
 assert.equal(result.rows.length,1)
 assert.ok(!JSON.stringify(result.rows).includes('private'))
 await log.clear()
 assert.equal((await log.read()).rows.length,0)
})
test('repository writes need separate launch mode',()=>{
 const d={url:'https://api.github.com/repos/a/b/contents/qa/maps/map.json',method:'PUT',resourceType:'xhr'}
 assert.equal(allowedRequest(d,true),false)
 assert.equal(allowedRequest(d,'publish'),true)
 assert.equal(allowedRequest({...d,url:'https://api.github.com/repos/a/b/contents/main.js'},'publish'),false)
})
import {read,skillTree} from './ui/runtime.js'
import {indexSkills} from './ui/skill-registry.js'
import {repo} from './ui/offline.js'
import {revision} from './ui/snapshot.js'
test('local catalogue and connected remote reads remain separate',async()=>{
 const source={name:repo,ref:revision}
 const {tree}=await skillTree(source)
 const row={},store=async(k,fn)=>fn(row)
 const index=()=>indexSkills(source,revision,tree,null,read,store)
 assert.equal((await index()).skills[0].id,repo+'/normalize-text')
 assert.equal((await index()).reused,1)
 const original=globalThis.fetch
 try{
  globalThis.desktopHost={connected:true}
  globalThis.fetch=async(url,options)=>{
   assert.equal(url,'https://raw.githubusercontent.com/a/b/'+revision+'/skills/x/SKILL.md')
   assert.equal(options.credentials,'omit')
   assert.equal(options.redirect,'error')
   return new Response('synthetic')
  }
  assert.equal(await read('a/b',revision,'skills/x/SKILL.md'),'synthetic')
  await assert.rejects(read('a/b',revision,'../file'))
 }finally{delete globalThis.desktopHost;globalThis.fetch=original}
})
