import test from 'node:test'
import assert from 'node:assert/strict'
import {defensiveInput as input} from './ui/defensive-sources.js'

const base={own:true,checkedAt:'2026-02-01'}
const alert={id:'a1',kind:'device',trace:'ref1',severity:'medium'}
const events={...base,status:'ok',alerts:[alert]}
const audit=[
  {time:Date.UTC(2026,1,1),area:'vault',decision:'DENY',runId:'ref1'},
  {time:Date.UTC(2026,0,31),area:'skills',decision:'ALLOW',sessionId:'ref2'}
]
const result={subject:'p1',id:'r1',visibility:'public',match:'identifier',intended:false}
const details={source:'example.org',confidence:'high',isNew:true,urgent:true}
const footprint={...base,status:'ok',approved:['p1'],previous:[],results:[{...result,...details}]}
const breach={subject:'p1',source:'example.net',status:'ok',breaches:[{...details,id:'r2',categories:['phone']}]}
const findings=[{...details,id:'r1',kind:'public',intended:false}]
const samples={
  'public-footprint-monitor':footprint,
  'breach-monitor':{...base,approved:['p1'],checks:[breach]},
  'privacy-report':{...base,findings},'footprint-cleanup':{...base,findings},
  'footprint-review':{own:true,fields:[{profile:'p1',field:'label',visibility:'public'}]},
  'permission-review':{apps:[{name:'a1',feature:'f1',granted:['camera'],required:[]}]},
  'device-baseline':{approved:true,settings:[{name:'USB',before:'off',after:'on'}]},
  'audit-log-review':{from:base.checkedAt,to:base.checkedAt,entries:[{date:base.checkedAt,area:'vault',decision:'DENY'}]},
  'incident-response':events,
  'security-event-monitor':{...events,decisions:[{trace:'ref1',decision:'DENY'}]},
  'threat-intelligence':{...base,status:'ok',products:['Editor'],advisories:[{id:'m1',severity:'high',product:'Editor',source:'example.org',published:'2026-01-30'}]},
  'agent-permission-reviewer':{allowed:['read'],requiresApproval:['read'],events:[{op:'read'}]},
  'dependency-report-reviewer':{findings:[{id:'f1',severity:'high',fixedVersion:'2'}]},
  'security-checklist-reviewer':{required:['c1','c2'],checks:[{id:'c1',status:'pass',evidence:['e1']}]}
}
test('all supported adapters accept skill-specific and profile snapshots without mutation',()=>{
  for(const [name,value] of Object.entries(samples)){
    const before=structuredClone(value)
    const result=input(name,value,null)
    assert.ok(result.data,name)
    assert.deepEqual(input(name,{[name]:value},null),result,name)
    assert.deepEqual(value,before)
    assert.ok(input(name,{},null).missing,name)
    assert.ok(input(name,{...value,[name]:null},null).missing,name)
  }
  assert.ok(input('__proto__',base,audit).missing)
})
test('privacy and device consent never comes from a date, an alert or an unrelated authorization',()=>{
  for(const [name,value] of Object.entries(samples)){
    if(value.own)assert.ok(input(name,{...value,own:false},audit).missing,name)
    if(value.checkedAt)assert.ok(input(name,{...value,checkedAt:'2026-02-29'},audit).missing,name)
  }
  assert.ok(input('device-baseline',{...samples['device-baseline'],approved:false},audit).missing)
  assert.ok(input('public-footprint-monitor',{...footprint,approved:['p2']},null).missing)
  assert.ok(input('breach-monitor',{...samples['breach-monitor'],approved:['p2']},null).missing)
})
test('audit adapter uses observed UTC dates and omits unsupported decisions and identifiers',()=>{
  const now=new Date('2026-02-01T22:00Z')
  const rows=[...audit,{...audit[0],decision:'LOCK'},{...audit[0],time:now.getTime()+1}]
  const {data,warning}=input('audit-log-review',{},rows,now)
  assert.equal(data.from,'2026-01-31')
  assert.equal(data.to,'2026-02-01')
  assert.deepEqual(data.entries.map(row=>row.decision),['ALLOW','DENY'])
  assert.doesNotMatch(JSON.stringify(data),/ref1|ref2|runId|sessionId/)
  assert.ok(warning)
  assert.ok(input('audit-log-review',{},[],now).missing)
})
test('alert correlation uses only matching aliases and never forwards audit IDs or unrelated data',()=>{
  const {data}=input('security-event-monitor',events,[...audit,audit[0]])
  assert.deepEqual(data.decisions,[{trace:data.alerts[0].trace,decision:'DENY'}])
  assert.doesNotMatch(JSON.stringify(data),/ref1|ref2|runId|sessionId|vault|skills/)
  assert.ok(input('security-event-monitor',events,null).missing)
  assert.ok(input('security-event-monitor',events,[audit[1]]).warning)
  assert.ok(!('trace' in input('incident-response',events,null).data.alerts[0]))
})
test('privacy reports use explicit risk flags, preserve coverage limits and downgrade name-only matches',()=>{
  const data={...footprint,checks:[breach]}
  const out=input('privacy-report',data,null).data
  assert.deepEqual(out.findings.map(x=>x.kind),['public','breach'])
  assert.doesNotMatch(JSON.stringify(out),/r1|p1|phone/)
  assert.equal(out.findings[1].source,breach.source)
  assert.equal(input('privacy-report',{...data,results:[{...result,...details,match:'name'}]},null).data.findings[0].confidence,'low')
  for(const bad of [{status:'partial'},{results:[result]},{checks:[{...breach,status:'error'}]},{approved:['p2']}]){
    assert.ok(input('privacy-report',{...data,...bad},null).missing)
  }
})
test('reviewers preserve supplied policy, fix details and references without inferring approval',()=>{
  const snapshot={agentPolicy:{allowed:['read'],requiresApproval:['read']},agentEvents:[{op:'read',raw:'omit'}],
    controls:[{id:'c1',status:'pass',evidence:['e1'],raw:'omit'}],requiredControls:['c1','c2'],
    dependencyFindings:[{id:'f1',severity:'high',fixedVersion:'2',raw:'omit'}]}
  for(const name of ['agent-permission-reviewer','dependency-report-reviewer','security-checklist-reviewer']){
    assert.deepEqual(input(name,snapshot,audit).data,samples[name])
    assert.ok(input(name,{},audit).missing)
  }
})
test('unrelated source metadata stays outside skill inputs',()=>{
  for(const [name,value] of Object.entries(samples)){
    const source=structuredClone(value)
    for(const records of Object.values(source))if(Array.isArray(records)){
      for(const row of records)if(typeof row==='object')row.raw='omit'
    }
    source.raw='omit'
    assert.doesNotMatch(JSON.stringify(input(name,source,null)),/omit/)
  }
})
