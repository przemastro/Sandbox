import test from 'node:test'
import assert from 'node:assert/strict'
import {marketInput} from './ui/market-sources.js'

const now = new Date('2026-03-19T15:00:00Z')
const read = (name, snapshot = {}, raw = {}) => marketInput(name,snapshot,raw,now)
const job = {id:42,title:'QA Engineer',company_name:'Demo',category:'QA',tags:['SQL','SQL','Web'],
  url:'https://remotive.com/remote-jobs/qa/demo-42?ref=tracker#ignored',publication_date:'2026-03-17T14:30:00',
  salary:'negotiable',description:'unused description'}
const remotive = jobs => JSON.stringify({jobs})
const post = {date:'2026-03-18',source:'Demo',kind:'paper',url:'https://example.org/study',title:'Demo',text:'Research overview'}
const csv = 'observation_date,NASDAQCOM\n2026-03-11,90\n2026-03-12,100\n2026-03-18,99\n2026-03-19,104.25\n'

test('Remotive attribution, duplicate removal, no private text or inferred pay', () => {
  const jobs = remotive([job,job,{...job,id:43,url:'https://remotive.com.bad.invalid/remote-jobs/demo'},
    {...job,id:44,url:job.url+'-a',publication_date:'2027-01-01'}])
  const result = read('qa-job-fetcher',{cv:'never included'},{jobs})
  assert.match(result.warning,/Remotive.*https:\/\/remotive.com/)
  assert.deepEqual(result.data.jobs,[{id:'42',title:'QA Engineer',company:'Demo · Remotive',
    url:'https://remotive.com/remote-jobs/qa/demo-42',skills:['SQL','Web']}])
  for (const jobs of [remotive([]),'malformed',remotive([{...job,url:'https://example.org/job'}])])
    assert.ok(read('qa-job-fetcher',{},{jobs}).missing)
})

test('Career requires approved skill labels for matching, not full CV input', () => {
  const raw = {jobs:remotive([job])}
  assert.ok(read('cv-job-match',{cv:'not a skill list'},raw).missing)
  const snapshot = {known:['SQL','SQL'],private:'excluded'}
  assert.deepEqual(read('cv-job-match',snapshot,raw).data.known,['SQL'])
  assert.deepEqual(read('skill-gap-review',snapshot,raw).data,{known:['SQL'],offers:[['SQL','Web']]})
  assert.deepEqual(read('skill-gap-review',{'skill-gap-review':{offers:[['UI']],known:['SQL']}}).data,
    {known:['SQL'],offers:[['UI']]})
})

test('Two actual job samples, one source and increasing dates required for trend', () => {
  const jobs = remotive([job,{...job,id:50,url:'https://remotive.com/remote-jobs/software-dev/demo-50',
    category:'Software Development',title:'Developer'}])
  const raw = {jobs,previousJobs:remotive([job]),previousDate:'2026-03-18'}
  const {data} = read('qa-market-trends',{},raw)
  assert.equal(data.before.length,1)
  assert.equal(data.after.length,2)
  assert.equal(data.from,'2026-03-18')
  assert.equal(data.to,'2026-03-19')
  assert.deepEqual(read('qa-job-monitor',{},raw).data.after.ids,['42'])
  assert.ok(read('qa-market-trends',{},{jobs}).missing)
  assert.ok(read('qa-market-trends',{}, {...raw, previousDate:'2026-03-19'}).missing)
  assert.ok(read('qa-market-trends',{before:[job]},raw).missing)
  const snap = {before:{date:'2026-03-01',filter:'QA',ids:['A']},after:{date:'2026-03-02',filter:'QA',ids:['A','B']}}
  assert.deepEqual(read('qa-job-monitor',snap).data,snap)
  assert.ok(read('qa-job-monitor',snap).warning)
})

test('FRED weekly pairs preserve source and points, reject invalid observations and highlight missing dates', () => {
  const result = read('market-monitor',{}, {market:csv})
  assert.equal(result.data.to,'2026-03-19')
  assert.deepEqual(result.data.prices.map(p => p.close),[100,104.25])
  assert.equal(result.data.prices[0].currency,'PTS')
  const brief = read('market-brief',{}, {market:csv})
  assert.equal(brief.data.indices[0].current,104.25)
  const partial = read('market-monitor',{}, {market:csv+'2026-03-19,250\n'})
  assert.equal(partial.data.to,'2026-03-18')
  assert.ok(partial.warning)
  for (const market of [csv.replace('NASDAQCOM','OTHER'),'DATE,NASDAQCOM\n2026-03-12,.\n2026-03-19,1\n'])
    assert.ok(read('market-brief',{},{market}).missing)
  assert.match(read('market-brief',{}, {market:csv.replaceAll('2026-03','2025-03')}).warning,/19 Mar 2025/)
})

test('Named local prices take precedence. Currency and source changes preclude comparison.', () => {
  const a = {name:'Example',source:'Demo feed',date:'2026-03-12',close:91,currency:'EUR'}
  const b = {...a,date:'2026-03-19',close:93}
  const named = {'market-monitor':{prices:[a,b]}}
  assert.deepEqual(read('market-monitor',named,{market:csv}).data.prices,[a,b])
  for (const diff of [{currency:'USD'},{source:'Other'},{close:null},{date:'2026-03-22'}])
    assert.ok(read('market-monitor',{prices:[a,{...b,...diff}]}).missing)
})

test('Local articles, dated weekly window, missing assumptions and legacy study mapping', () => {
  const articles = [post,{...post,date:'2026-02-31',url:'https://example.org/2'},
    {...post,date:'2027-04-04',url:'https://example.org/3'},{...post,url:'http://example.org/4'}]
  assert.equal(read('research-monitor',{articles}).data.articles.length,1)
  assert.equal(read('signal-filter',{articles}).data.to,'2026-03-19')
  const older = [{...post,date:'2026-02-28'}]
  assert.ok(read('signal-filter',{articles:older}).missing)
  assert.match(read('ai-news-collector',{articles:older}).warning,/28 Feb 2026/)
  assert.ok(read('horizon-impact',{articles}).missing)
  const assumptions = [{name:'Demo',keywords:['Research']}]
  assert.deepEqual(read('horizon-impact',{articles,assumptions}).data.assumptions,assumptions)
  assert.deepEqual(read('ai-research-radar',{articles}).data,
    [{date:post.date,url:post.url,kind:'study',text:post.text}])
})

test('RSS reads browser XML item fields and rejects untrusted links and DTDs', t => {
  // Node has no DOMParser. Replace the browser interface only for this fixture.
  const xml = '<rss><channel><item/></channel></rss>'
  const old = globalThis.DOMParser
  t.after(() => { if (old) globalThis.DOMParser = old; else delete globalThis.DOMParser })
  let calls = 0
  globalThis.DOMParser = class {
    parseFromString(input,mode) {
      calls++
      assert.equal(input,xml)
      assert.equal(mode,'application/xml')
      const items = ['https://arxiv.org/abs/1234','https://openai.com/news/sample','https://example.org/item'].map(link => {
        const fields = {title:'Example',description:'<p>Preview</p>',pubDate:'Tue, 17 Mar 2026 10:30:00 GMT',link}
        return {querySelector:k => ({textContent:fields[k]})}
      })
      return {querySelector:() => null,querySelectorAll:q => q === 'item' ? items : []}
    }
  }
  const feed = {news:xml,papers:xml}
  const {data} = read('ai-news-collector',{},feed)
  assert.deepEqual(data.articles.map(a => a.kind),['vendor','paper'])
  assert.equal(data.articles[0].text,'Preview')
  assert.equal(read('research-monitor',{},feed).data.articles[0].source,'arXiv cs.AI')
  assert.ok(read('ai-news-collector',{}, {news:'<!DOCTYPE rss>'+xml}).missing)
  assert.equal(calls,3)
})

test('Empty feeds report missing data instead of creating examples', () => {
  for (const name of ['qa-job-monitor','cv-job-match','qa-job-fetcher','qa-market-trends','skill-gap-review',
    'market-monitor','market-brief','ai-news-collector','research-monitor','signal-filter','horizon-impact','ai-research-radar'])
    assert.ok(read(name).missing,name)
})
