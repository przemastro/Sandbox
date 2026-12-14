import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
test('maintenance panel checks controls before paying and blocks a regression despite favorable assessment',async()=>{
 const story='Scenario: A\nGiven app\nWhen test\nThen ok',control=story.replace(': A',': B');
 const skill={name:'draft',repo:'test/skills',revision:'a'.repeat(40)};
 const entry={repo:'test/app',skill,url:'test',reviewSaved:true,review:'SKILL: fix draft',sources:[],data:{session:'id',id:'one',target:'app',build:'1',records:[{story:'A',scenario:story,generated:'bad',result:'Pass'}]}};
 const node=()=>({children:[],append(...args){this.children.push(...args)},replaceChildren(...args){this.children=args}});
 globalThis.document={createElement:node};globalThis.confirm=()=>true;
 globalThis.localStorage={getItem:()=>JSON.stringify([entry]),setItem(){}};
 const hooks=registerHooks({load(url,ctx,next){
  if(url.endsWith('/runtime.js'))return {shortCircuit:true,format:'module',source:"export const read=async(r,v,p)=>p.endsWith('json')?JSON.stringify({output:'drafts'}):'base'"};
  if(url.endsWith('/history-review.js'))return {shortCircuit:true,format:'module',source:'export const saveKnowledge=async()=>{}'};
  if(url.endsWith('/budget.js'))return {shortCircuit:true,format:'module',source:'export const modelFetch=(url,options)=>fixture(JSON.parse(options.body))'};
  return next(url,ctx);
 }});
 const {maintenance}=await import('../dist/maintenance.js');hooks.deregister();
 let panel;const calls=[];
 globalThis.fixture=body=>{
  calls.push(body);
  const items=body.task==='maintenance-candidate'?['fix']:body.task==='maintenance-evaluation'?['Everything looks great']:body.skill==='base'?['bad',control]:[story,'bad'];
  return {ok:true,json:async()=>({model:'model',items})};
 };
 const init=()=>maintenance({root:{after:p=>panel=p},settings:node(),project:()=>({repo:'test/app'}),write:async()=>({content:{html_url:'saved'}}),modelSettings:()=>({headers:{},body:{}})});
 const flatten=n=>[n,...(n.children||[]).flatMap(flatten)];
 const find=label=>flatten(panel).find(n=>n.textContent===label);
 init();await find('Evaluate proposed skill change').onclick();
 assert.equal(calls.length,0);
 entry.data.records.push({story:'B',scenario:control,generated:control,result:'Pass'});
 init();await find('Evaluate proposed skill change').onclick();
 assert.equal(calls.length,4);assert.deepEqual(calls[1].stories,calls[2].stories);assert.ok(find('Regression'));assert.equal(find('Approve and save lesson').disabled,true);
});
