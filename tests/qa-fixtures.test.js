import test from 'node:test';
import assert from 'node:assert/strict';
import {qaFixture} from '../dist/qa-fixtures.js';
test('unrecognized IDs, changed signatures and extra capabilities cannot use reviewed probes',()=>{
 const m={id:'story-analysis',input:'stories',output:'story-review',capabilities:[]};
 for(const change of [{id:'constructor'},{output:'text'},{input:'files'},{capabilities:['android']}]){
  assert.equal(qaFixture({...m,...change}),undefined);
 }
 const [sample,check]=qaFixture(m);
 assert.equal(check({}),false);
 sample.length=0;
 assert.equal(qaFixture(m)[0].length,1);
});
