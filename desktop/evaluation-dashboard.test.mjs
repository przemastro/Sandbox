import test from 'node:test'
import assert from 'node:assert/strict'
import {summary,paired,cohort,trend,readDashboard} from './ui/evaluation-dashboard.js'

function run(n){
 return {run:String(n).repeat(32),at:'2026-12-31T12:00:00Z',
  evaluator:{candidate:'writer'+n,candidate_digest:'m'+n,judge:'j',judge_digest:'jd',policy:'v1'},
  cases:['home','qa','career'].map((profile,i)=>({
   id:profile,profile,key:String(i).repeat(64),ms:100+i,status:i?'PASS':'FAIL',
   thresholds:{deepeval_relevance:0.9,ragas_faithfulness:0.95,llm_judge:1},
   scores:{deepeval_relevance:1,ragas_faithfulness:1,llm_judge:i?1:0}
  }))}
}
const validate=runs=>readDashboard({schema:'asqo-dashboard-v1',runs})
test('unscored cases never inflate pass rate or latency',()=>{
 const rows=run(1).cases
 rows.push({status:'ERROR',ms:999},{status:'BLOCKED'})
 const s=summary(rows)
 assert.equal(s.rate,2/3)
 assert.equal(s.total,5)
 assert.equal(s.p95,102)
 assert.equal(summary([]).rate,null)
 assert.equal(summary([]).p95,null)
})
test('same case ID alone is insufficient and profiles are filterable',()=>{
 const [a,b]=validate([run(1),run(2)])
 assert.equal(paired(a,b,'home').length,1)
 b.cases[0].key='c'.repeat(64)
 b.cases[1].revision='different'
 b.cases[2].thresholds.llm_judge=0.6
 assert.equal(paired(a,b).length,0)
 for(const field of ['judge_digest','policy']){
  const c=run(3)
  c.evaluator[field]='different'
  assert.equal(paired(a,c).length,0)
 }
})
test('multi-model table uses intersection and history leaves gaps',()=>{
 const [a,b,c,d]=validate([1,2,3,4].map(run))
 b.cases.shift()
 c.cases.pop()
 d.evaluator.candidate_digest=a.evaluator.candidate_digest
 d.cases[0].status='ERROR'
 const runs=[a,b,c,d]
 const group=cohort(runs,a,b)
 assert.deepEqual(group.map(r=>r.stats.done),[1,1,1])
 assert.deepEqual(trend(runs,a,null,a.cases).map(p=>p.a),[null,2/3])
})
test('invalid input, inconsistent verdicts and malformed metrics are rejected',()=>{
 const a=run(1)
 assert.throws(()=>validate([a,a]))
 for(const value of [2,-1,null,NaN,'0.5',0.1]){
  a.cases[1].scores.llm_judge=value
  assert.throws(()=>validate([a]))
 }
 assert.throws(()=>validate([{...run(2),run:'<script>'}]))
})
test('legacy reports can be inspected without claiming comparability',()=>{
 const a=run(1)
 const [legacy]=readDashboard({...a,schema:'asqo-semantic-v1',cases:a.cases.map(c=>({...c,metrics:c}))})
 assert.equal(summary(legacy.cases).done,3)
 assert.deepEqual(paired(legacy,run(2)),[])
})

test('advanced reports validate failure codes and separate scripted from live decisions',()=>{
 const make=(n,mode='ollama')=>{
  const r=run(n)
  r.evaluator=null
  r.requested=mode==='ollama'?'model'+n:'scripted'
  r.advanced={seed:42,repeat:2,mode,digest:mode==='ollama'?'digest'+n:null}
  r.cases=r.cases.map(({scores,thresholds,...c})=>({...c,failures:c.status==='FAIL'?['memory']:[]}))
  return r
 }
 const [a,b,c]=validate([make(1),make(2),make(3,'scripted')])
 assert.equal(paired(a,b).length,3)
 assert.equal(paired(a,c).length,0)
 assert.equal(trend([a,b,c],a,null,a.cases).length,1)
 for(const value of [[],['unknown'],null]){
  a.cases[0].failures=value
  assert.throws(()=>validate([a]))
 }
})

import {telemetryStats,degradation} from './ui/evaluation-dashboard.js'
test('nearest ranks, incomplete token coverage and invalid trace imports',()=>{
 const a=run(1)
 const calls=Array.from({length:100},(_,i)=>({ms:100-i,kind:'judge',input:4,output:1,error:false}))
 delete calls[2].input
 a.cases[0].telemetry={ms:500,span:'a'.repeat(16),trace:'2'.repeat(32),calls}
 validate([a])
 const stats=telemetryStats(a.cases).find(t=>t.kind==='judge')
 assert.deepEqual(stats.ranks,[50,95,99])
 assert.equal(stats.input,null)
 assert.equal(stats.output,100)
 calls[0].output=-1
 assert.throws(()=>validate([a]))
})
test('quality warnings require compatible prior cases and skip other weights',()=>{
 const current=run(1),older=run(2)
 older.at='2026-12-30T12:00:00Z'
 older.cases[0].status='PASS'
 const runs=[current,older]
 assert.equal(degradation(runs,current),null)
 older.evaluator.candidate_digest=current.evaluator.candidate_digest
 assert.deepEqual(degradation(runs,current).drops,['Pass rate −33.3 pp'])
 assert.deepEqual(degradation(runs,current,'career').drops,[])
 assert.equal(degradation(runs,older),null)
 older.cases[1].scores.llm_judge=1
 current.cases[1].scores.llm_judge=.95
 assert.deepEqual(degradation(runs,current,'qa').drops,['LLM judge −5.0 pp'])
})

import {ranking} from './ui/evaluation-dashboard.js'
test('ranking favors pass rate then lower P95 on the same assistant tasks',()=>{
 const [a,b,c]=validate([1,2,3].map(run))
 b.cases[0].status='PASS'
 c.cases[0].status='PASS'
 c.cases[0].ms=1
 const group=cohort([a,b,c],a,b,'home')
 assert.deepEqual(ranking(group).map(item=>item.run),[c,b,a])
})
