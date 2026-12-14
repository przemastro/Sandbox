import test from 'node:test';
import assert from 'node:assert/strict';
import {parseFeature,validDraft,exportFeature} from '../dist/gherkin.js';
import {compileWorkflow} from '../dist/workflow-catalog.js';
const example='Scenario: Search\nGiven app\nWhen find\nThen list';
test('Android Stories exports to regression without silently adding sanity',()=>{
 const text=exportFeature([example]);
 assert.equal(parseFeature(text,'Regression','x').length,1);
 assert.equal(parseFeature(text,'Sanity','x').length,0);
 assert.equal(parseFeature('Feature: A\n@Smoke\n'+example,'Sanity','x').length,1);
 assert.equal(validDraft(example),true);assert.equal(validDraft(example+'\n'+example),false);
 assert.equal(validDraft(example+'\nThen another'),false);
});
test('only allow explicit smoke narrowing on feature-reader',()=>{
 const m={id:'feature-reader',key:'r',input:'files',output:'scenarios',capabilities:[]};
 const compile=scope=>compileWorkflow({id:'smoke-run',steps:[{id:'read',input:'files',output:'scenarios',use:m.id,scope}]},{path:'smoke-run.json'},new Map([['r',m]]));
 assert.equal(compile('smoke').blocks[1].scope,'smoke');assert.throws(()=>compile('all'));
});
