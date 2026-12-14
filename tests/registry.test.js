import test from 'node:test';
import assert from 'node:assert/strict';
import {indexSkills,shortlist} from '../dist/skill-registry.js';
const source={name:'org/test',ref:'main'};
function fixture(n){
 const tree=[];
 for(let i=0;i<n;i++)for(const file of ['SKILL.md','runtime.json','run.js'])
 tree.push({type:'blob',path:'skills/item-'+i+'/'+file,sha:'blob-'+i+file});
 return {tree};
}
function env(){
 let row={},reads=0;
 const read=async(r,v,p)=>{
  reads++;const id=p.split('/')[1];
  return p.endsWith('.md')?'name: '+id+'\n'+'sample '.repeat(170):JSON.stringify({id,version:'1',runtime:'isolated-js-v1',entry:'run.js',capabilities:[],input:'prompt',output:'text'});
 };
 return {run:(tree,rev)=>indexSkills(source,rev,tree,null,read,async(k,f)=>f(row)),reads:()=>reads};
}
for(const n of [100,500,1000])test('registry scale '+n,async()=>{
 const {run,reads}=env(),tree=fixture(n);
 const a=await run(tree,'a'),b=await run(tree,'b');
 assert.equal(a.skills.length,n);assert.equal(b.reused,n);assert.equal(reads(),2*n);
 const chosen=shortlist(b.skills,'org/test/item-'+(n-1));
 assert.equal(chosen[0].id,'org/test/item-'+(n-1));assert.equal(chosen[0].revision,'b');
 assert.equal(chosen.length,16);assert.ok(JSON.stringify(chosen).length<=32000);
 console.log(n,JSON.stringify(a.skills).length,JSON.stringify(chosen).length);
});
test('incremental updates remove deleted skills and reread only changed entries',async()=>{
 const {run,reads}=env(),tree=fixture(3);
 await run(tree,'a');tree.tree.splice(6);tree.tree[0].sha='changed';
 const r=await run(tree,'b');assert.equal(r.reused,1);assert.equal(reads(),8);assert.equal(r.skills.length,2);
});
test('cross-repo dependencies precede selected skill, reject version mismatch and cycles',()=>{
 const a={id:'a/b/analyze',requiresSkills:[{id:'parse',repo:'x/y',version:'2'}]},b={id:'x/y/parse',version:'2'};
 assert.deepEqual(shortlist([a,b],'a/b/analyze'),[b,a]);
 b.version='1';assert.throws(()=>shortlist([a,b],'a/b/analyze'));
 b.version='2';b.requiresSkills=[{id:'analyze'}];assert.throws(()=>shortlist([a,b],'a/b/analyze'));
});
test('storage unavailable still validates manifests',async()=>{
 const r=await indexSkills(source,'a',fixture(1),null,async()=>'',async()=>{throw Error()});
 assert.equal(r.persisted,false);assert.deepEqual(r.skills,[]);
});
