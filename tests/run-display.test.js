import test from 'node:test';
import assert from 'node:assert/strict';
import {historyLabel,stepDetails} from '../dist/run-display.js';
const map={name:'Map Application',status:'completed',context:{evidence:{coverage:{partial:true}}}};
test('partial completion has a separate filter label',()=>{
 assert.equal(historyLabel(map),'Partial Coverage');
 assert.equal(historyLabel({...map,context:{}}),'Completed');
 assert.equal(historyLabel({...map,status:'failed'}),'Failed');
 assert.equal(historyLabel({...map,status:'Inconclusive'}),'Inconclusive');
 assert.equal(historyLabel({...map,name:'Test User Stories'}),'Completed');
});
const event={index:1,requested:true,model:'mini',usage:{input:31,output:7}};
test('all step calls including retries count once',()=>{
 const r=stepDetails([event,{...event,index:3},{...event,model:'large'}],1);
 assert.equal(r.models,'mini, large');
 assert.equal(r.tokens,'Tokens · 62 input · 14 output · 76 total');
});
test('unreported usage is flagged and manual review has no fabricated model',()=>{
 assert.match(stepDetails([event,{...event,usage:null}],1).tokens,/partial/);
 assert.equal(stepDetails([event],2).tokens,'');
 assert.equal(stepDetails([{...event,index:undefined,name:'Acceptance criteria review'}],2).models,'mini');
});
