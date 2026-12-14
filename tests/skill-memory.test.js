import test from 'node:test';
import assert from 'node:assert/strict';
import {memoryFor,previousRuns} from '../dist/skill-memory.js';
import {executeIsolated} from '../dist/chat-skills.js';
const skill={name:'login',repo:'org/test',revision:'a'.repeat(40)};
const entries=paths=>paths.map(path=>({path,type:'blob'}));
const path='skills/login/lessons/1.md';
test('only lessons for current skill at pinned revision',async()=>{
 const calls=[];
 const {context,audit}=await memoryFor(skill,{tree:entries([path,'skills/other/lessons/2.md','skills/login/lessons/../else.md','skills/login/lessons/test.js']),readFile:async(...a)=>{calls.push(a);return 'lesson text'}});
 assert.deepEqual(calls,[[skill.repo,skill.revision,path]]);
 assert.equal(context.lessons[0].text,'lesson text');assert.deepEqual(audit.lessons,[path]);assert.ok(!JSON.stringify(audit).includes('lesson text'));
});
test('failed lesson does not block others',async()=>{
 const {context,audit}=await memoryFor(skill,{tree:entries([path,path.replace('1','2')]),readFile:async(r,s,p)=>{if(p===path)throw Error();return 'other'}});
 assert.equal(context.lessons.length,1);assert.equal(audit.unavailable,true);
});
test('relevant documents and limited payload',async()=>{
 const {context}=await memoryFor(skill,{tree:[],docs:[{text:'x'.repeat(1200)+'login'}],runs:[{flow:'x'.repeat(8000)}]});
 assert.equal(context.documents[0].text,'login');assert.ok(JSON.stringify(context).length<=6000);
});
test('scope history by project, build, target and skip active run',()=>{
 const data=[{},{project:'other'},{build:'2'},{target:'other'},{}].map((c,i)=>JSON.stringify({name:'run'+i,start:i,status:'Failed',context:{project:'repo',build:'1',target:'app',evidence:[{result:'Fail',scenario:'Scenario: check\nGiven private'}],...c}}));
 const storage={length:data.length,key:i=>'qa-run-history:'+i,getItem:k=>data[k.split(':')[1]]};
 const runs=previousRuns(storage,'app','1','repo','4');
 assert.equal(runs.length,1);assert.equal(runs[0].flow,'run0');assert.deepEqual(runs[0].failures,['Scenario: check']);
 assert.deepEqual(previousRuns(storage,'app',null,'repo'),[]);
});
test('isolated skill gets separate context and unchanged inputs',async()=>{
 const context={lessons:[{text:'a'}]};
 const {value}=await executeIsolated({code:'test'},'abc',null,async(code,arg,device,signal,memory)=>{
 assert.equal(arg,'abc');assert.equal(device,undefined);return memory.lessons[0].text;
 },context);
 assert.equal(value,'a');
});
