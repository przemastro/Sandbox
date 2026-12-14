import test from 'node:test';
import assert from 'node:assert/strict';
import {capture,comparable,changes,fields,snapshotPanel} from '../dist/execution-snapshot.js';
const doc={repo:'org/qa',path:'docs/test.md',revision:'abc',text:'PRIVATE'};
const run={start:25,name:'Custom workflow',status:'Completed',models:['model'],routes:[{task:'review',mode:'auto',attempts:[{model:'mini',headers:'PRIVATE'}],actual:'model'}],
 context:{project:'org/app',target:'com.app',build:'51',workflow:{id:'demo',repo:'org/flows',revision:'sha',version:'1.2'},
 plan:[{key:'a',question:'PRIVATE'}],evidence:{prompt:'PRIVATE',image:'PRIVATE'},steps:[{name:'a',version:'2',revision:'rev',repo:'org/skills',instructions:'PRIVATE',token:'PRIVATE',
 qaContext:{documents:[doc,doc],lessons:['lesson.md']},decision:'Approved',replan:{from:'a',to:'b',error:'PRIVATE'}}]}};
const snap=capture(run,'r1');
test('allowlisted metadata excludes content and credentials',()=>{
 assert.ok(!JSON.stringify(snap).includes('PRIVATE'));
 assert.equal(snap.documents.length,2);assert.equal(snap.documents[1].revision,'rev');
 assert.equal(snap.routing[0].actual,'model');assert.deepEqual(snap.attempts,['mini']);
 assert.match(fields(snap).get('Step 1'),/Approved · a → b/);
});
test('new build and workflow revision remain comparable',()=>{
 const old={...snap,start:20,build:'50',workflow:{...snap.workflow,revision:'old'}};
 assert.ok(comparable(snap,old));
 assert.deepEqual(changes(snap,old).map(r=>r[0]),['Build','Workflow']);
 assert.deepEqual(changes(snap,old)[0],['Build','50','51']);
});
test('different project, target, type, workflow or newer date never match',()=>{
 for(const delta of [{project:'x'},{target:'x'},{mission:'x'},{workflow:{...snap.workflow,id:'x'}},{workflow:{...snap.workflow,repo:'x'}},{start:26}]){
  assert.ok(!comparable(snap,{...snap,start:20,...delta}));
 }
});
test('partial records do not infer missing configuration',()=>{
 const partial=capture({name:'Old',start:10},'old',true);
 assert.equal(partial.build,null);assert.ok(partial.legacy);
 assert.ok(!comparable({...partial,start:20},partial));
 assert.doesNotThrow(()=>fields(partial));
});
test('stable comparison independent of document order',()=>{
 assert.deepEqual(changes(snap,{...snap,documents:[...snap.documents].reverse()}),[]);
 assert.ok(changes(snap,{...snap,steps:[]}).some(([key])=>key==='Step 1'));
});
test('history panel provides comparison and JSON export',()=>{
 globalThis.document={createElement:()=>({dataset:{},children:[],append(...items){this.children.push(...items)}})};
 const panel=snapshotPanel(snap,{...snap,start:20,build:'50'});
 assert.match(panel.children[0].textContent,/1 change/);
 assert.equal(panel.children.at(-1).textContent,'Export snapshot JSON');
});
