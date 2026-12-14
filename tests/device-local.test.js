import test from 'node:test';
import assert from 'node:assert/strict';
import {records} from './device-fixture.js';
import {checkpoint} from '../dist/device-store.js';
import {balance,reserve,deviceRequest} from '../dist/device-ai.js';
import {resolveReplay,storyRevisions} from '../dist/replay.js';
test('local checkpoint stale write and tombstone protection',()=>{
 const row={};checkpoint(row,{revision:0,payload:'a'});
 assert.throws(()=>checkpoint(row,{revision:0,payload:'b'}),/changed/);
 checkpoint(row,{revision:1,payload:''});assert.throws(()=>checkpoint(row,{revision:2,payload:'a'}),/changed/);
});
test('local budget starts paused, enforces zero and counts pending holds',()=>{
 const row={},args={model:'gpt-4.1-mini',max_completion_tokens:3000};
 assert.throws(()=>reserve(row,'r',args),/limits/);
 row.limits=[0,null,null];assert.throws(()=>reserve(row,'r',args),/exceeded/);
 row.limits=[null,null,null];const hold=reserve(row,'r',args);assert.equal(balance(row,'r').pending,hold.amount/1e7);
 assert.equal(balance(row,'other').scopes[0].spent,0);
});
test('budget and feedback never require network',async()=>{
 globalThis.fetch=()=>assert.fail('unexpected network request');
 records.clear();
 const result=await deviceRequest('/api/budget',{method:'POST',body:JSON.stringify({mission:'1',daily:'2',monthly:'3'})});
 assert.deepEqual((await result.json()).scopes.map(s=>s.limit),[1,2,3]);
 const saved=await deviceRequest('/api/budget');assert.ok((await saved.json()).configured);
});
const device={project:'org/app',target:'app',route:'openai/auto',build:'v1'};
const m={key:'org/skills/a',input:'text',output:'rows',version:'1',sha:'1'.repeat(40),capabilities:[]};
const fresh={...m,version:'2',sha:'2'.repeat(40)};
const record={snapshot:{...device,plan:[{key:'json'},{key:m.key,revision:m.sha,version:m.version},{key:'gate'}]},replay:{route:device.route,blocks:[{key:'json'},{key:m.key,contractIn:'text',contractOut:'rows',capabilities:[]},{key:'gate',question:'Approve?'}]}};
const resolve=(mode,updates=[],d=device,current=fresh)=>resolveReplay(record,new Map([[m.key,current]]),new Map([[m.key,m]]),mode,updates,d);
test('three replay modes retain gates and report drift',()=>{
 assert.equal(resolve('exact').blocks[1].revision,m.sha);
 assert.equal(resolve('latest').blocks[1].revision,fresh.sha);
 const r=resolve('selective',[1]);assert.equal(r.drift.length,1);assert.equal(r.blocks[2].question,'Approve?');
 assert.equal(resolve('selective').blocks[1].revision,m.sha);
});
test('exact replay rejects build and model changes, updates reject capability escalation',()=>{
 assert.throws(()=>resolve('exact',[],{...device,build:'v2'}),/blocked/);
 assert.throws(()=>resolve('exact',[],{...device,route:'manual'}),/blocked/);
 assert.throws(()=>resolve('latest',[],device,{...fresh,capabilities:['android']}),/Permissions/);
 assert.throws(()=>resolve('latest',[],device,{...fresh,input:'other'}),/contract/);
});
test('story replay pins all but selected steps and approval',()=>{
 const step={repo:'org/skills',revision:m.sha};
 const s={plan:Array(5).fill(step),workflow:step};
 assert.deepEqual(storyRevisions(s,'selective',[3],[{name:step.repo}]).map(x=>x?.sha||null),[m.sha,m.sha,null,null,m.sha]);
 assert.throws(()=>storyRevisions(s,'exact',[],[]),/source/);
});
