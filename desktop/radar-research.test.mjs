import test from 'node:test'
import assert from 'node:assert/strict'
import {collectRadar} from './ui/radar-research.js'
import {makeDraft} from './ui/radar.js'
import {runInNewContext} from 'node:vm'

const now=new Date('2026-03-19T15:00:00Z')
const signal=new AbortController().signal
const market='observation_date,NASDAQCOM\n2026-03-11,90\n2026-03-12,100\n2026-03-18,99\n2026-03-19,104.25\n'
const release={title:'Coding agents',pubDate:'Thu, 19 Mar 2026 10:30:00 GMT',link:'https://openai.com/index/demo/?utm_source=ignored#detail'}
const paper={title:'Study of test generation',pubDate:'2026-03-13',link:'https://arxiv.org/abs/2603.12345v2',
  description:'arXiv:2603.12345 Announce Type: new Abstract: <b>Study</b> of ten software projects.'}

// Node does not provide the desktop DOMParser. Mock only the XML element interface.
function fixture(t,news=[],papers=[],csv=market){
  const previous=globalThis.DOMParser
  t.after(()=>{if(previous)globalThis.DOMParser=previous;else delete globalThis.DOMParser})
  globalThis.DOMParser=class{
    parseFromString(xml,mode){
      assert.equal(mode,'application/xml')
      const items=(xml==='news'?news:papers).map(item=>({
        querySelector:name=>({textContent:item[name]||''})
      }))
      return {querySelector:name=>name==='channel'?{}:null,querySelectorAll:name=>name==='item'?items:[]}
    }
  }
  const calls=[]
  const read=async(op,name,active)=>{
    active.throwIfAborted()
    calls.push([op,name])
    return name==='market'?csv:name
  }
  return {read,calls,now}
}

test('the public digest uses only the three fixed feeds and passes the isolated draft contract',async t=>{
  const config=fixture(t,[release],[paper])
  const result=await collectRadar(signal,config)
  assert.deepEqual(config.calls,[['feed','news'],['feed','papers'],['feed','market']])
  assert.equal(result.from,'2026-03-13')
  assert.equal(result.to,'2026-03-19')
  assert.equal(result.hasMarket,true)
  assert.equal(result.rows.length,2)
  assert.deepEqual(result.rows.map(r=>r.kind),['study','vendor'])
  assert.match(result.text,/Study of ten software projects/)
  assert.match(result.text,/13 Mar 2026 · arXiv/)
  assert.match(result.summary,/\+4\.25% over seven days/)
  assert.doesNotMatch(result.coverage.market,/missing|no matching|before today/i)
  assert.match(result.summary,/software testing 1 · agents and coding 1/)
  assert.doesNotMatch(result.summary,/\/abs\/|\/index\/demo|Study of ten/)
  assert.doesNotMatch(result.text,/utm_source|#detail|<b>|Announce Type/)
  const draft=await makeDraft(result.rows,signal,(code,input)=>runInNewContext(code+'\nrun(input)',{input,URL},{timeout:1000}))
  assert.match(draft,/https:\/\/arxiv.org\/abs\/2603.12345/)
  assert.match(draft,/https:\/\/openai.com\/index\/demo/)
  const body='Exact rendered text\n$&\nMarket context $1'
  const formatted=result.format(body)
  assert.ok(formatted.includes('\n\n'+body+'\n\nMarket context\n'))
  assert.equal(result.format(''),result.summary)
  assert.equal(result.format(draft).split('https://arxiv.org/abs/2603.12345').length,2)
})

test('links, timestamps and quoted text are checked before inclusion',async t=>{
  const bad=['http://openai.com/index/unsafe','https://openai.com.bad.invalid/page','https://user:pass@openai.com/x',
    'https://openai.com:8080/page','https://arxiv.org/abs/2603.10001','https://openai.com/']
  const dates=['2026-03-12','2026-02-31','31 Feb 2026 12:00:00 GMT','2026-03-19T20:00:00Z',
    '2026-03-20','2026-03-13T00:10:00+02:00','not a date','']
  const items=[...bad.map(link=>({...release,link})),...dates.map(pubDate=>({...release,pubDate})),
    {...release,title:'Safe\u202e title',description:'<img> https://bad.invalid/foo ' + 'x'.repeat(10000)}]
  const config=fixture(t,items,[{...paper,link:'https://arxiv.org/bad/2603.12345'}])
  const result=await collectRadar(signal,config)
  assert.equal(result.rows.length,1)
  assert.match(result.rows[0].text,/Safe title/)
  assert.ok(result.rows[0].text.length<450)
  assert.doesNotMatch(result.text,/\u202e|<img>|bad.invalid|unsafe|user:pass/)
  assert.match(result.coverage.news,/2 older/)
  assert.match(result.coverage.news,/12 invalid/)
  assert.match(result.coverage.papers,/0 eligible/)
})

test('duplicate versions merge and both feeds remain represented within the seven-item limit',async t=>{
  const news=Array.from({length:12},(_,i)=>({...release,title:'Unit tests '+i,link:'https://openai.com/index/tests-'+i}))
  news.push({...news[0],link:'https://www.openai.com/index/tests-0/?tag=other'}, {...news[1],link:'https://openai.com/alternate'})
  const preprint={...paper,title:'Another field'}
  const config=fixture(t,news,[preprint,{...preprint,link:'https://arxiv.org/pdf/2603.12345v1.pdf'}])
  const {rows,coverage}=await collectRadar(signal,config)
  assert.equal(rows.length,7)
  assert.equal(new Set(rows.map(r=>r.url)).size,7)
  assert.ok(rows.some(r=>r.kind==='study'))
  assert.match(coverage.news,/12 eligible, 2 duplicates/)
  assert.match(coverage.papers,/1 eligible, 1 duplicate/)
})

test('stale or unmatched prices never imply a current move',async t=>{
  for(const old of [market.replaceAll('2026-03','2025-03'),'DATE,NASDAQCOM\n2026-03-18,90\n2026-03-19,100\n']){
    const result=await collectRadar(signal,fixture(t,[release],[],old))
    assert.equal(result.hasMarket,false)
    assert.doesNotMatch(result.summary,/over seven days\)/)
    assert.match(result.coverage.market,/No recent pair|No comparable closing/)
  }
})

test('missing and invalid feeds yield explicit gaps without exposing errors or inventing items',async()=>{
  const read=async(_,name)=>{
    if(name==='news')throw Error('DO_NOT_DISCLOSE')
    return name==='papers'?'<!DOCTYPE rss><rss/>':'a'.repeat(3200000)
  }
  const result=await collectRadar(signal,{read,now})
  assert.deepEqual(result.rows,[])
  assert.equal(result.hasMarket,false)
  assert.match(result.summary,/No eligible publications/)
  assert.match(result.coverage.news,/unavailable/)
  assert.match(result.coverage.papers,/unavailable/)
  assert.match(result.coverage.market,/size limit/)
  assert.doesNotMatch(result.text,/DO_NOT_DISCLOSE/)
})

test('cancellation before or during a read discards the whole digest',async()=>{
  let calls=0
  const stop=new AbortController()
  const read=async()=>{calls++;stop.abort();return ''}
  await assert.rejects(collectRadar(AbortSignal.abort(),{read,now}),{name:'AbortError'})
  assert.equal(calls,0)
  await assert.rejects(collectRadar(stop.signal,{read,now}),{name:'AbortError'})
})

test('a test suite alone does not establish a software testing topic',async t=>{
  const nonSoftware={...release,title:'A test suite for quantum gravity'}
  const software={...release,title:'Improving a Python test suite with pytest',link:'https://openai.com/index/software/'}
  const result=await collectRadar(signal,fixture(t,[nonSoftware,software]))
  assert.match(result.summary,/software testing 1 · agents and coding 0 · other 1/)
  assert.equal(result.rows[0].text,software.title)
})
