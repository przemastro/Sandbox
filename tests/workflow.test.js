import test from 'node:test';
import assert from 'node:assert/strict';
import {compileWorkflow,workflowFiles} from '../dist/workflow-catalog.js';
const source={repo:'org/project',sha:'abcd',path:'workflows/demo.json'};
const m={id:'parse',key:'org/project/parse',input:'text',output:'rows',repo:source.repo,sha:source.sha,capabilities:[]};
const catalog=new Map([[m.key,m]]);
const step={id:'one',use:m.id,input:'text',output:'rows'};
const gate={id:'approve',use:'orchestrator.approval-gate',input:'rows',output:'approved'};
const compile=(steps,map=catalog)=>compileWorkflow({id:'demo',steps},source,map);
test('workflow discovery',()=>assert.deepEqual(workflowFiles({tree:['workflows/demo.json','other.json','workflows/data.md'].map(path=>({path,type:'blob'}))},source.repo,source.sha),[source]));
test('variable length and explicit approval',()=>assert.deepEqual(compile([step,gate]).blocks.map(b=>b.key),['json',m.key,'gate']));
test('reject missing skill',()=>assert.throws(()=>compile([step],new Map()),/Unavailable/));
test('reject mismatched data',()=>assert.throws(()=>compile([step,{...gate,input:'bad'}]),/received/));
test('reject ambiguous sources',()=>assert.throws(()=>compile([step],new Map([...catalog,['b',{...m,repo:'b'}]])),/Specify repo/));
test('reject unsupported controls',()=>assert.throws(()=>compile([{...step,when:false}]),/Unsupported/));
test('existing Android workflow keeps its own runner',()=>{
 const doc={
  "id": "android-stories",
  "version": "1.2.0",
  "purpose": "Run structured Android stories with a human gate.",
  "steps": [
    {
      "id": "load",
      "use": "story-loader",
      "title": "Load stories",
      "input": "files",
      "output": "stories"
    },
    {
      "id": "prepare",
      "use": "story-to-gherkin",
      "title": "Prepare Gherkin",
      "input": "stories",
      "output": "drafts"
    },
    {
      "id": "review",
      "use": "orchestrator.approval-gate",
      "title": "Review & approve",
      "input": "drafts",
      "output": "approved"
    },
    {
      "id": "execute",
      "use": "android-scenario-runner",
      "title": "Execute scenarios",
      "input": "approved",
      "output": "results"
    },
    {
      "id": "report",
      "use": "execution-reporter",
      "title": "Execution report",
      "input": "results",
      "output": "report"
    }
  ],
  "exit_conditions": [
    "report available"
  ],
  "stop_conditions": [
    "missing capability",
    "rejected",
    "unverified target"
  ]
}
;
 const file={...source,path:'workflows/android-stories.json'};
 assert.ok(compileWorkflow(doc,file,catalog,{...source,...doc}).stories);
 assert.throws(()=>compileWorkflow(doc,file,catalog,{...doc,...source,sha:'changed'}));
});
