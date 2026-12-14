import test from 'node:test';
import assert from 'node:assert/strict';
import {partition,check,decide} from '../dist/quarantine.js';
import {shortlist} from '../dist/skill-registry.js';
const db=new Map();
globalThis.localStorage={getItem:k=>db.get(k),setItem:(k,v)=>db.set(k,v)};
const a={id:'org/repo/a',revision:'abc',version:'1',isolated:true,input:'prompt',output:'text'};
const b={...a,id:'org/repo/b'};
import {validateAll} from '../dist/skill-validator.js';
await validateAll([a,b,{...a,id:'org/repo/c'}],async(r,v,p)=>{
 const id=p.split('/')[1];
 return p.endsWith('.md')?'name: '+id:p.endsWith('.js')?'async function run(x){return x}':JSON.stringify({id,version:'1',runtime:'isolated-js-v1',entry:'run.js',capabilities:[],input:'prompt',output:'text'});
},async(c,x)=>x);
test('only the approved revision is eligible, including after reload',async()=>{
 db.clear();decide(a,'approved');
 const fresh=await import('../dist/quarantine.js?reload');
 assert.deepEqual(fresh.partition([a,b]).approved,[a]);
 for(const diff of [{revision:'def'},{version:'2'},{isolated:false},{id:'other/repo/a'}]){
  assert.throws(()=>fresh.check([{...a,...diff}]),/quarantine/);
 }
});
test('rejection and revocation block stale plans',()=>{
 db.clear();decide(a,'approved');check([a]);
 for(const status of ['held','rejected']){
  decide(a,status);assert.throws(()=>check([a]));
 }
});
test('an approved dependent cannot pull a quarantined dependency into planning',()=>{
 db.clear();const dependent={...b,requiresSkills:[{id:'a',repo:'org/repo'}]};
 decide(dependent,'approved');
 assert.deepEqual(shortlist(partition([a,dependent]).approved,'plan'),[]);
 decide(a,'approved');assert.deepEqual(shortlist(partition([a,dependent]).approved,'org/repo/b'),[a,dependent]);
});
test('bulk review distinguishes reviewed quarantine, approvals, rejection and new commits',async()=>{
 const {decideMany,reviewStates}=await import('../dist/quarantine.js');
 db.clear();
 const c={...a,id:'org/repo/c'};
 const skills=[a,b,c];
 assert.deepEqual(reviewStates(skills).map(r=>r.reviewed),[false,false,false]);
 decideMany([a,b],'approved');
 assert.deepEqual(partition(skills).approved,[a,b]);
 decideMany([b,c],'held');
 assert.deepEqual(reviewStates(skills).map(r=>r.reviewed),[true,true,true]);
 assert.deepEqual(partition(skills).held,[b,c]);
 assert.throws(()=>check([b]));
 decideMany([b,c],'rejected');
 assert.deepEqual(partition(skills).rejected,[b,c]);
 const next={...a,revision:'new'};
 assert.deepEqual(reviewStates([next]),[{skill:next,reviewed:false,updated:true,status:'held'}]);
 assert.throws(()=>check([next]));
});
