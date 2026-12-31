import {test} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {release} from './release.mjs'
import {billing,matches,mountHistory,readiness,renderReadiness} from './ui/administration.js'

test('manifest detects omissions, missing files, staged drift and working-only regeneration',t=>{
 const cwd=mkdtempSync(join(tmpdir(),'asqo-release-'))
 t.after(()=>rmSync(cwd,{recursive:true,force:true}))
 const git=(...args)=>execFileSync('git',args,{cwd})
 git('init','-q')
 const write=(file,data)=>writeFileSync(join(cwd,file),data)
 write('odd-name.mjs',"import test from 'node:test'")
 write('a.spec.js','')
 write('app.js','one')
 git('add','app.js','odd-name.mjs','a.spec.js')
 write('local-private.json','unused')
 assert.equal(release(cwd,true).tests.length,2)
 const read=()=>readFileSync(join(cwd,'SHA256SUMS'),'utf8')
 assert.doesNotMatch(read(),/private/)
 assert.throws(()=>release(cwd))
 git('add','SHA256SUMS')
 assert.equal(release(cwd).count,3)
 write('app.js','two')
 assert.throws(()=>release(cwd,true))
 assert.throws(()=>release(cwd))
 git('add','app.js')
 release(cwd,true)
 assert.throws(()=>release(cwd))
 git('add','SHA256SUMS')
 release(cwd)
 const valid=read()
 write('SHA256SUMS',valid.split('\n').slice(1).join('\n'))
 git('add','SHA256SUMS')
 assert.throws(()=>release(cwd))
 write('SHA256SUMS',valid)
 assert.throws(()=>release(cwd))
 git('add','SHA256SUMS')
 rmSync(join(cwd,'app.js'))
 assert.throws(()=>release(cwd))
})

class Element {
 constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.textContent='';this.value=''}
 append(...nodes){this.children.push(...nodes)}
 replaceChildren(...nodes){this.children=nodes}
 addEventListener(event,fn){this[event]=fn}
 setAttribute(){}
 querySelectorAll(){return this.children.filter(n=>n.open)}
 get text(){return [this.textContent,...this.children.map(n=>n.text)].join(' ')}
}
test('administrative UI separates readiness gates and retains filters across updates',async t=>{
 globalThis.document={createElement:tag=>new Element(tag)}
 t.after(()=>delete globalThis.document)
 const target=new Element('section')
 const data={profile:'Active',model:'gpt-4.1',connection:'listening',skills:[{item:{skill:'report',mode:'approved-input'},authorized:true,checks:{agentSession:'missing',vault:'locked',agentModel:'configured',budget:'blocked',approval:'held'}}]}
 renderReadiness(target,data)
 assert.match(target.text,/quarantined/)
 assert.match(target.text,/locked/)
 assert.match(target.text,/Session consent missing/)
 assert.match(target.text,/Budget check failed/)
 assert.match(target.text,/Listening locally/)
 assert.doesNotMatch(target.text,/Local checks passed/)
 assert.match(readiness({...data,profile:'STOP'}).delegated,/STOP/)
 assert.match(readiness({...data,connection:'offline'}).connection,/Offline/)
 assert.match(readiness({...data,model:'free'}).delegated,/Local only/)
 const runId=crypto.randomUUID()
 const job={id:'a',profile:'career',status:'blocked',task:'agent',createdAt:100,runId,reason:'provider_incomplete',api:{stage:'provider_response_shape',call:1,code:'max_output_tokens',accounting:'unknown'},raw:'private'}
 const entries=[{mission:runId,pending:true,amount:900},{mission:runId,accounting:'usage_confirmed',pending:false,amount:300}]
 const update=mountHistory(target,{career:'Career',home:'Home'},{agent:'Delegation'},async()=>entries)
 await update([job,{...job,id:'b',profile:'home',status:'completed',reason:undefined}])
 const controls=target.children[1].children.map(label=>label.children[0])
 const list=target.children[3]
 assert.equal(list.children.length,2)
 assert.doesNotMatch(target.text,/private/)
 assert.match(list.children[0].children[0].text,/Output token limit reached/)
 assert.match(list.children[0].children[0].children[2].className,/state-blocked/)
 assert.match(list.children[1].children[0].children[2].className,/state-completed/)
 assert.ok(!list.children[0].children[0].text.includes(runId))
 assert.ok(list.children[0].text.includes(runId))
 assert.match(target.text,/Reserved/)
 assert.match(target.text,/Usage-based estimate/)
 assert.match(billing([],runId),/No ledger/)
 assert.ok(matches(job,['career','blocked','max_output_tokens']))
 controls[2].value='max_output_tokens'
 controls[2].change()
 assert.equal(list.children.length,1)
 list.children[0].open=true
 await update([job])
 assert.equal(controls[2].value,'max_output_tokens')
 assert.equal(list.children[0].open,true)
 controls[0].value='home'
 controls[0].change()
 assert.match(target.text,/No matching/)
})
