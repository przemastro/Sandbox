import test from 'node:test';
import assert from 'node:assert/strict';
import {discoverChatSkills} from '../dist/chat-skills.js';
import {validate} from '../dist/skill-validator.js';

test('exploration uses the dedicated Android adapter and rejects permission drift',async()=>{
 const name='exploratory-tester';
 const tree={tree:['SKILL.md','runtime.json','run.js'].map(file=>({path:'skills/'+name+'/'+file,type:'blob'}))};
 const read=async(r,v,p)=>p.endsWith('.md')?'name: '+name:p.endsWith('.js')?'async function run(){}':
  JSON.stringify({id:name,input:'selected-app',output:'application-map',entry:'run.js',runtime:'isolated-js-v1',version:'1.0.0',capabilities:['android']});
 const [entry]=await discoverChatSkills('org/skills','rev',tree,null,read);
 assert.equal(entry.id,'org/skills/'+name);
 assert(!entry.isolated);
 const result=await validate(entry,read,()=>assert.fail(),null);
 assert.equal(result.status,'FAIL');
 assert.match(result.reason,/permissions/);
});
test('synthetic exploration contracts reject empty output',async()=>{
 for(const [input,output] of [['application-map','navigation-graph'],['navigation-graph','coverage-review'],
 ['coverage-review','route-review'],['route-review','exploration-report'],['map-pair','map-diff']]){
  const m={id:'example',input,output,version:'1.0.0',runtime:'isolated-js-v1',entry:'run.js',capabilities:[]};
  const read=async(r,v,p)=>p.endsWith('.md')?'name: example':p.endsWith('.js')?'async function run(){}':JSON.stringify(m);
  const result=await validate({...m,id:'org/skills/example',isolated:true},read,()=>({}),null);
  assert.equal(result.status,'FAIL',input);
  assert.match(result.reason,/Synthetic/);
 }
});
