import test from 'node:test';
import assert from 'node:assert/strict';
import {optionsFor,deferredDevice,allowManualDrafts,askPlan} from '../dist/replan.js';
import {transition} from '../dist/mission-state.js';
const skill={key:'a',id:'a',input:'text',output:'rows',version:'1',sha:'rev',capabilities:[]};
const mobile={...skill,key:'phone',id:'phone',input:'rows',capabilities:['android']};
const catalog=new Map([skill,{...skill,key:'b',id:'b'},mobile,{...skill,key:'wrong',input:'other'},{...skill,key:'unsafe',capabilities:['android']},{...skill,key:'bad',requiresSkills:[{id:'missing'}]}].map(m=>[m.key,m]));
const plan=['json','a','gate','phone'].map(key=>({key}));
const env={android:false,target:'app'};
test('only same-contract local skills can replace a failed step',()=>{
 const options=optionsFor(plan,catalog,1,env);
 assert.deepEqual(options.map(o=>o.replacement.key),['a','b']);
 assert.equal(JSON.parse(options[1].signature)[2].key,'gate');
 assert.equal(plan[1].key,'a');
 for(const i of [0,2,3])assert.deepEqual(optionsFor(plan,catalog,i,env),[]);
});
test('downstream requirements prevent incompatible substitution',()=>{
 const map=new Map(catalog);map.set('phone',{...mobile,requiresSkills:[{id:'a'}]});
 assert.equal(optionsFor(plan,map,1,env).length,1);
});
test('bounded retries exclude previously failed skills',()=>{
 const r={step:2,replan:{from:'a'}};
 assert.deepEqual(optionsFor(plan,catalog,1,env,[r]).map(o=>o.replacement.key),['b']);
 assert.deepEqual(optionsFor(plan,catalog,1,env,[r,r]),[]);
});
test('disconnected bridge allows only steps before device boundary',()=>{
 assert.equal(deferredDevice(plan,catalog,0,env),4);
 assert.equal(deferredDevice(plan,catalog,3,env),null);
 assert.equal(deferredDevice(plan,catalog,0,{android:true,target:'app'}),null);
 assert.equal(deferredDevice(plan,catalog,0,{}),null);
 assert.equal(deferredDevice([...plan,{key:'missing'}],catalog,0,env),null);
});
test('manual draft requires an independent downstream contract',()=>{
 const skills=[{}, {name:'generate'},null,{},{}];
 assert.ok(allowManualDrafts(skills));
 skills[4].requiresSkills=[{id:'generate'}];assert.ok(!allowManualDrafts(skills));
});
test('replanning cannot complete without execution and validation',()=>{
 assert.equal(transition('Executing','Replanning'),'Replanning');
 for(const s of ['Blocked','Stopped','Executing'])assert.equal(transition('Replanning',s),s);
 assert.throws(()=>transition('Replanning','Completed'));
});
test('decision requires explicit acceptance, cancel and stop do not execute',async()=>{
 globalThis.document={createElement:()=>({style:{}})};
 const panel={replaceChildren(){this.nodes=[]},append(...nodes){this.nodes.push(...nodes)},scrollIntoView(){}};
 const stop=new AbortController();
 const ask=()=>askPlan(panel,'title','msg',[['Approve','yes']],stop.signal);
 let result=ask();panel.nodes.at(-1).onclick();assert.equal(await result,null);
 result=ask();panel.nodes[2].onclick();assert.equal(await result,'yes');
 result=ask();stop.abort();await assert.rejects(result,/Stopped/);assert.ok(panel.hidden);
});
