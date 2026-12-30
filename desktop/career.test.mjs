import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile,mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {resolveRequest,catalog} from './ui/assistant-dispatch.js'
import {careerHost} from './career/host.mjs'
import {today} from './career/history.mjs'

test('Career report routes to one pinned skill and refuses negative commands',()=>{
 for(const phrase of ['Odpal mi AI Career Asystenta','Odpal Career Asystenta','Misiek, wywołaj Career Assistanta','qa-it-report']){
  assert.deepEqual(resolveRequest(phrase),{skill:'qa-it-report'})
 }
 assert.equal(resolveRequest('Nie odpal Career Asystenta'),null)
 assert.equal(catalog.find(x=>x.skill==='qa-it-report').mode,'approved-input')
})
test('fixed output, one reading daily and single-use report ticket',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'career-'))
 t.after(()=>rm(dir,{recursive:true,force:true}))
 const file=join(dir,'history.json'),out=join(dir,'report.html')
 const row={date:today(),jj:{it:120,qa:12},pracuj:{it:200,qa:10}}
 let runs=0
 const host=careerHost(file,out,()=>{runs++;return row})
 const signal=new AbortController().signal
 const {ticket}=await host('career-refresh','career',signal)
 const output=JSON.stringify({rows:[row],notes:['ok'],history:[],scenario:[]})
 await host('career-save',{ticket,output},signal)
 await assert.rejects(host('career-save',{ticket,output},signal))
 await host('career-refresh','career',signal)
 assert.equal(runs,1)
 assert.equal((await readFile(out,'utf8')).match(/<svg/g).length,4)
})
