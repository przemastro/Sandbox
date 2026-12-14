import test from 'node:test';
import assert from 'node:assert/strict';
import {preflight,alternative,dependencies} from '../dist/contracts.js';
import {compileWorkflow} from '../dist/workflow-catalog.js';
const a={id:'parse',key:'org/repo/parse',version:'1.0',repo:'org/repo',sha:'abc',input:'text',output:'rows',capabilities:[]};
const b={...a,id:'check',key:'org/repo/check',input:'rows',output:'report',requiresSkills:[{id:'parse',repo:a.repo,version:'1.0'}]};
const catalog=new Map([[a.key,a],[b.key,b]]);
const plan=[{key:'json'},{key:a.key},{key:b.key}];
test('ordered and pinned predecessors',()=>{
 assert.deepEqual(preflight(plan,catalog).errors,[]);
 assert.match(preflight(plan.slice(2),catalog).errors.join(),/before this step/);
 assert.match(dependencies(b,[{...a,version:'2'}]).join(),/found 2/);
 assert.match(dependencies(b,[{...a,repo:'other'}]).join(),/Add/);
});
test('ambiguous and malformed requirements',()=>{
 assert.match(dependencies({requiresSkills:[{id:a.id}]},[a,{...a,repo:'other'}]).join(),/Specify repo/);
 assert.ok(dependencies({requiresSkills:[{id:a.id,range:'*'}]},[a]).length);
});
test('revision drift and missing file',()=>{
 assert.match(preflight([{key:a.key,revision:'old'}],catalog).errors.join(),/Revision/);
 assert.match(preflight(plan,new Map([...catalog,[a.key,{...a,missingFiles:['run.js']}]] )).errors.join(),/run.js/);
});
test('bridge required only for remaining Android actions',()=>{
 const mobile=new Map([[a.key,{...a,capabilities:['android']}]]);
 const steps=[{key:'gherkin'},{key:a.key}];
 assert.match(preflight(steps,mobile).errors.join(),/Android Bridge/);
 assert.deepEqual(preflight(steps,mobile,{android:true}).errors,[]);
 assert.deepEqual(preflight(steps,mobile,{start:2}).errors,[]);
});
test('gate and input mismatch',()=>{
 assert.match(preflight([{key:'gate'}],catalog).errors.join(),/preceding/);
 assert.match(preflight([...plan,{key:a.key}],catalog).errors.join(),/received report/);
});
test('workflow version pin enforced',()=>{
 const doc={id:'test',steps:[{id:'one',use:a.id,input:a.input,output:a.output,version:'2'}]};
 assert.throws(()=>compileWorkflow(doc,{},catalog),/requires v2/);
 doc.steps[0].version='1.0';assert.equal(compileWorkflow(doc,{},catalog).blocks[1].version,'1.0');
});
test('alternative preserves boundary types and approval gates',()=>{
 const gate={use:'orchestrator.approval-gate',input:'rows',output:'rows'};
 const doc={steps:[a,gate,b]};
 assert.ok(alternative(doc,{steps:[{...a,id:'alt'},gate,b]}));
 assert.ok(!alternative(doc,{steps:[a,b]}));
 assert.ok(!alternative(doc,{steps:[a,gate,a]}));
});
