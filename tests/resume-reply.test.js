import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../dist/workflow.js',import.meta.url),'utf8');
const body=source.slice(source.indexOf(' async function execute(i,'),source.indexOf(' function previewRoute()'));
for(const index of [1,4])test('recovered story step '+index+' finishes locally without model or device access',async()=>{
 const events=[{index,revision:'abc',usage:{total:42}}];
 const env={requireApproval(meta){assert.equal(meta.revision,'abc')},events,localReply:{index,decision:{items:['Scenario: saved\nGiven x\nWhen y\nThen z']},context:{lesson:'ok'}},verified:[],checks:[],w:{},generation:'',progress:{notice(){}},draw(){},safeScenario:()=>true,
  moduleFor:async(w,i,cb)=>{cb({revision:'abc'});return 'code'},
  invoke:async(code,input,device,signal,context)=>{assert.equal(device,undefined);assert.equal(context.lesson,'ok');return input},
  modelFetch:()=>assert.fail('duplicate billing')};
 const execute=Function(...Object.keys(env),body+';return execute')(...Object.values(env));
 const data=index===1?[{file:'story'}]:{rows:[{note:'passed'}]};
 const result=await execute(index,data,new AbortController().signal);
 if(index===1)assert.equal(result[0].name,'saved');
 else assert.match(result.rows[0].note,/Model assessment/);
 assert.equal(events.length,1);assert.equal(events[0].usage.total,42);
 events[0].revision='different';
 await assert.rejects(execute(index,data,new AbortController().signal),/changed/);
});
