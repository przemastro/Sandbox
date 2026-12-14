import {registerHooks} from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
test('Sources reviews selected revisions without a mission and invalidates on source changes',async()=>{
 const nodes={},handlers={},db=new Map();
 function element(){return {value:'',children:[],append(...items){this.children.push(...items)},replaceChildren(...items){this.children=items}}}
 globalThis.document={createElement:element,getElementById:id=>nodes[id]??=element()};
 globalThis.window={addEventListener:(key,f)=>handlers[key]=f};
 globalThis.localStorage={getItem:k=>db.get(k),setItem:(k,v)=>db.set(k,v)};
 const actions=['approved','held','rejected'].map(decision=>({dataset:{decision}}));
 document.getElementById('sr-area').querySelectorAll=()=>actions;
 const hooks=registerHooks({load(url,c,next){
  if(url.endsWith('/runtime.js'))return {shortCircuit:true,format:'module',source:'export const skillTree=async()=>({sha:"abc",tree:{}}),read=async(r,v,p)=>p.endsWith(".md")?"name: a":p.endsWith(".js")?"async function run(x){return x}":JSON.stringify({id:"a",runtime:"isolated-js-v1",entry:"run.js",capabilities:[],version:"1",input:"prompt",output:"text"}),invoke=async(c,x)=>x'};
  if(url.endsWith('/skill-registry.js'))return {shortCircuit:true,format:'module',source:'export const indexSkills=async s=>({skills:[{id:s.name+"/a",revision:"abc",description:"test",isolated:true,input:"prompt",output:"text"}]})'};
  return next(url,c);
 }});
 const {sourceReview}=await import('../dist/source-review.js');hooks.deregister();
 sourceReview(()=>[{name:'org/app',kind:'skills'},{name:'org/other',kind:'skills'},{name:'org/docs',kind:'knowledge'}],()=>null);
 await nodes['sr-open'].onclick();
 const list=nodes['sr-list'];assert.equal(list.children.length,2);
 const tick=list.children[0].children[0].children[0];tick.checked=true;tick.onchange();
 assert.equal(db.size,0);assert.equal(actions[0].disabled,false);
 actions[0].onclick();assert.match(nodes['sr-summary'].textContent,/1 unreviewed · 1 quarantined · 1 approved/);
 nodes['sr-filter'].value='new';nodes['sr-filter'].oninput();assert.equal(list.children.length,1);
 handlers['mission-sources-changed']();assert.equal(nodes['sr-area'].hidden,true);
});
