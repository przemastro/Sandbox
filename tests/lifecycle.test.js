import test from 'node:test';
import assert from 'node:assert/strict';
import {transition,missionControls} from '../dist/mission-state.js';
test('approval, validation, terminal states and replay guards',()=>{
 let state='Ready';
 for(const to of ['Executing','Validating','Awaiting approval','Paused','Awaiting approval','Executing','Validating','Completed'])state=transition(state,to);
 for(const from of [state,'Inconclusive','Failed','Paused'])assert.throws(()=>transition(from,'Executing'));
 assert.throws(()=>transition('Executing','Paused'));
 assert.throws(()=>transition('Ready','Completed'));
});
test('failed save unlocks controls, successful pause prevents execution until manual resume',async()=>{
 globalThis.document={createElement:()=>({setAttribute(){},append(...nodes){this.nodes=nodes}})};
 let bar,paused,locked,error;
 const control=missionControls({panel:{prepend(node){bar=node}},pause(v){paused=v},notice(e){error=e}},v=>locked=v);
 control.begin('Stories');control.validate();
 control.ready('Step 2',false,async()=>{throw Error('offline')});
 const button=bar.nodes[1];await button.onclick();
 assert.equal(error,'offline');assert.equal(locked,false);
 control.ready('Step 2',false,async()=>{});
 await button.onclick();assert.equal(locked,true);assert.equal(paused,true);
 assert.equal(control.begin('Android'),false);
 await button.onclick();assert.equal(locked,false);assert.equal(paused,false);
 assert.equal(control.begin('Android'),true);control.finish('Stopped');
});
