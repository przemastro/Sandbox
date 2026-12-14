import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectOutput,qualityVerdict,replayCases,compareRevisions} from '../dist/skill-quality.js';
const g='prepare-gherkin',a='execute-android';
const story='Scenario: login\nGiven start\nWhen submit\nThen success';
const good='Scenario: logout\nGiven account\nWhen exit\nThen closed';
const bad=story.replace('success','failure');
const evidence=()=>({task:g,models:['m','m'],build:'1',baseline:'Y',candidate:'X',Y:[bad,good],X:[story,good],cases:[{role:'issue',expected:story},{role:'control',expected:good}]});
const plan=s=>s.split('\n').slice(1).map(step=>({step,actions:[{op:step.startsWith('When')?'tap':'visible',label:step.split(' ')[1]}]}));
const skill={name:'skill',repo:'org/skills',revision:'r1'};
const attempt=(id,result='Pass',scenario=story)=>({repo:'org/app',skill:{...skill},data:{id,build:'1',target:'app',records:[{result,scenario,story:scenario,generated:scenario}]}});
test('corrected draft gains a pass and preserves the control, with blinded labels',()=>{
 const q=qualityVerdict(evidence());assert.equal(q.status,'Ready for review');assert.equal(q.baselinePass,1);assert.equal(q.candidatePass,2);
});
test('positive AI opinion cannot overrule lost control',()=>{
 const e=evidence();e.X[1]=bad;e.assessment='Excellent';assert.equal(qualityVerdict(e).status,'Regression');
});
test('unreproduced problem, missing control, mismatched model or build cannot pass',()=>{
 for(const patch of [{Y:[story,good]},{cases:evidence().cases.slice(0,1)},{models:['a','b']},{build:null},{conflicts:1}]){
  assert.equal(qualityVerdict({...evidence(),...patch}).status,'Inconclusive');
 }
});
test('preserve assertions and block malformed Android actions',()=>{
 const c={input:story,reference:plan(story)};
 assert.equal(inspectOutput(a,c,plan(story)),'');
 for(const op of ['tap','type','scroll','blocked','absent']){
  const p=plan(story);p[2].actions[0].op=op;assert.ok(inspectOutput(a,c,p));
 }
 assert.ok(inspectOutput(a,c,plan(story).slice(1)));
});
test('a change to a previously passing Android control requires investigation',()=>{
 const p=plan(good);p[1].actions[0].label='changed';
 const q=qualityVerdict({...evidence(),task:a,cases:[{role:'issue',input:story},{role:'control',input:good,reference:plan(good)}],X:[plan(story),p],Y:[[],plan(good)]});
 assert.equal(q.status,'Inconclusive');assert.ok(q.checks[1].changed);
});
test('valid plans alone do not prove a device fix',()=>{
 const q=qualityVerdict({...evidence(),task:a,cases:[{role:'issue',input:story},{role:'control',input:good,reference:plan(good)}],X:[plan(story),plan(good)],Y:[plan(story),plan(good)]});
 assert.equal(q.status,'Inconclusive');
});
test('deduplicate identical inputs and detect inconsistent evidence',()=>{
 const first=attempt('1','Fail');const set=replayCases(first,[attempt('2','Fail'),attempt('3'),attempt('4','Pass',good)],a);
 assert.equal(set.conflicts,1);assert.equal(set.cases.length,2);
});
test('exclude other builds, apps, repos and revisions',()=>{
 const first=attempt('a','Fail'),others=Array.from({length:5},(_,i)=>attempt(i,'Pass',good));
 others[0].data.build='2';others[1].data.target='other';others[2].skill.revision='r2';others[3].repo='org/other';others[4].skill.repo='org/other';
 assert.equal(replayCases(first,others,a).cases.length,1);
});
test('device history compares shared scenarios and marks mixed outcomes',()=>{
 const previous=attempt('old'),current=attempt('now','Fail');current.skill.revision='r2';
 assert.equal(compareRevisions(current,[previous,current]).regressions,1);
 const repeated=attempt('again','Fail');assert.equal(compareRevisions(current,[previous,repeated,current]).mixed,1);
 current.data.build='other';assert.equal(compareRevisions(current,[previous,current]),null);
});
test('bound replay to 3 issues and 3 controls',()=>{
 const inputs=Array.from({length:12},(_,i)=>attempt(i,i%2?'Pass':'Fail',story+i));
 assert.equal(replayCases(inputs[0],inputs,a).cases.length,6);
});
