import test from 'node:test'
import assert from 'node:assert/strict'
import {runInNewContext} from 'node:vm'
import {runRadar} from './ui/radar-run.js'
import {manager} from './ui/assistant-core.js'

const now=new Date('2026-03-19T15:00:00Z')
const market='observation_date,NASDAQCOM\n2026-03-12,100\n2026-03-19,103\n'
const signal=new AbortController().signal

test('one click reads public feeds, validates the bundled skill, and stores metadata only',async t=>{
  const original=globalThis.DOMParser
  t.after(()=>{if(original)globalThis.DOMParser=original;else delete globalThis.DOMParser})
  const news={title:'Synthetic test automation results',pubDate:'2026-03-17',link:'https://openai.com/index/test/'}
  globalThis.DOMParser=class{
    parseFromString(){
      return {querySelector:s=>s==='channel'?{}:null, querySelectorAll:()=>[{querySelector:s=>({textContent:news[s]})}]}
    }
  }
  const reads=[], events=[], writes=[], executions=[]
  const read=async(op,name)=>{
    reads.push([op,name])
    if(name==='papers')throw Error('do not disclose')
    return name==='news'?'rss':market
  }
  const execute=async(code,input,device)=>{
    assert.equal(device,undefined)
    executions.push(input)
    return runInNewContext(code+';run(input)',{input,URL},{timeout:2000})
  }
  const jobs=manager({intelligence:(_,s)=>runRadar(s,{read,now,execute})},()=>false,
    (_,task,status,output)=>events.push({task,status,output}),15000,3,
    {storage:{getItem:()=>null,setItem:(key,value)=>writes.push([key,value])}})
  const result=await jobs.start('intelligence','ai-research-radar',true)
  assert.equal(result.status,'completed')
  assert.deepEqual(reads,[['feed','news'],['feed','papers'],['feed','market']])
  assert.equal(executions.length,2)
  assert.deepEqual(events.map(e=>e.status),['Running','Completed'])
  const report=events.at(-1).output
  assert.match(report,/Vendor claims \(1\)/)
  assert.match(report,/Synthetic test automation results/)
  assert.match(report,/\+3\.00%/)
  assert.match(report,/arXiv cs.AI · Source unavailable/)
  assert.doesNotMatch(report,/undefined|supplied by the user|do not disclose/)
  assert.equal(report.split('https://openai.com/index/test').length,2)
  assert.equal(writes.length,1)
  assert.doesNotMatch(JSON.stringify(writes),/openai.com|test automation|NASDAQ/)
})

test('offline and fully unavailable sources never produce a successful report',async()=>{
  await assert.rejects(runRadar(signal),/npm run connected/)
  await assert.rejects(runRadar(signal,{now,read:async()=>''}),/No current data/)
})

test('market-only report discloses missing articles and skips the publication skill',async()=>{
  const text=await runRadar(signal,{now,read:async(_,n)=>n==='market'?market:'',execute:()=>assert.fail()})
  assert.match(text,/No eligible publications/)
  assert.match(text,/NASDAQ Composite/)
  assert.doesNotMatch(text,/Vendor claims \(/)
})

test('stop aborts public collection and never returns a late report',async()=>{
  const control=new AbortController()
  const signals=[]
  const read=async(_,name,s)=>{
    signals.push(s)
    await new Promise(resolve=>s.addEventListener('abort',resolve,{once:true}))
    return name==='market'?market:''
  }
  const task=runRadar(control.signal,{read,now})
  control.abort()
  await assert.rejects(task,{name:'AbortError'})
  assert.equal(signals.length,3)
  assert.ok(signals.every(s=>s.aborted))
})
