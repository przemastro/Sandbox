import test from 'node:test';
import assert from 'node:assert/strict';
import {discoverChatSkills,validateChatChain,initialInput,executeIsolated} from '../dist/chat-skills.js';
const revision='a'.repeat(40);
const manifest={id:'review-new',runtime:'isolated-js-v1',entry:'run.js',version:'1.0',input:'prompt',output:'findings',capabilities:[]};
const tree={tree:['SKILL.md','runtime.json','run.js'].map(file=>({type:'blob',path:'skills/review-new/'+file}))};
const discover=(m=manifest,files=tree)=>discoverChatSkills('org/new',revision,files,null,async(repo,sha,path)=>{
 assert.equal(sha,revision);
 return path.endsWith('.md')?'---\nname: review-new\n---\nAnalyze':JSON.stringify(m);
});
test('new skill discovered without preconfigured workflow',async()=>{
 const [s]=await discover();assert.equal(s.id,'org/new/review-new');assert.equal(s.revision,revision);assert.equal(s.isolated,true);
});
test('no device permission, wrong runtime, mismatched id or missing code',async()=>{
 for(const bad of [{capabilities:['android']},{id:'other'},{capabilities:null},{runtime:'other'},{version:''}])assert.deepEqual(await discover({...manifest,...bad}),[]);
 assert.deepEqual(await discover(manifest,{tree:tree.tree.slice(0,2)}),[]);
});
const step={isolated:true,skill:{name:'example'},input:'prompt',output:'findings'};
test('invalid plan and type mismatch rejected before invocation',()=>{
 assert.throws(()=>validateChatChain([]));
 assert.throws(()=>validateChatChain([step,step]),/needs/);
 assert.throws(()=>validateChatChain([step,{index:3}]),/privileged/);
});
test('typed chain passes JSON and has no device callback',async()=>{
 const steps=[step,{...step,input:'findings',output:'report'}];
 validateChatChain(steps);
 let input=initialInput('prompt',{prompt:'check'});
 for(const s of steps){
  const result=await executeIsolated(s,input,null,async(code,arg,device)=>{
   assert.equal(device,undefined);return typeof arg==='string'?[arg]:arg.join('')+' done';
  });
  input=result.value;
 }
 assert.equal(input,'check done');
});
test('manual JSON required for unknown types',()=>{
 assert.throws(()=>initialInput('custom',{}));assert.throws(()=>initialInput('custom',{},'{'));
 assert.deepEqual(initialInput('custom',{},'{"ok":1}'),{ok:1});
});
test('selected inventory used',()=>{
 assert.deepEqual(initialInput('stories',{stories:[{text:'A'}]}),[{text:'A'}]);
 assert.deepEqual(initialInput('gherkin',{featureRows:[{lines:['A','B']}]}),['A\nB']);
});
test('invalid and oversized output blocked',async()=>{
 for(const x of [undefined,'a'.repeat(128001)])await assert.rejects(executeIsolated(step,null,null,async()=>x));
});
