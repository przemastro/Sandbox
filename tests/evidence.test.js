import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {assertionPlan,suiteVerdict,verifyRow,verifyReport} from '../dist/evidence.js';
import {runOnPhone} from '../dist/scenario-run.js';
const steps=['Given form','When submit','Then "Saved" is visible','And "Error" is absent'];
const scenarios=[['Scenario: Save',...steps].join('\n')];
const plans=[steps.map((step,i)=>({step,actions:[{op:['type','tap','visible','absent'][i],label:['private input','Save','Saved','Error'][i]}]}))];
const run={scenarios,id:'42',target:'app',assertions:assertionPlan(scenarios,plans)};
const row={result:'Pass',at:new Date().toISOString(),note:steps.map(s=>s+' ✓').join('\n')};
const screen={packageName:'app',capturedAt:Date.parse(row.at)+500,width:300,height:500,originX:0,originY:0,nodes:[{text:'Saved',bounds:[1,2,80,40]}]};
const check=(patch={},view=screen,plan=run.assertions[0],image=true)=>verifyRow({...row,...patch},plan,image,run,true,view);
test('corroborated pass needs matching trace, assertion plan, image and final screen',()=>{
 assert.equal(check().result,'Pass');assert.doesNotMatch(JSON.stringify(run.assertions),/private input/);
 for(const variant of [check({note:'Pass'}),check({at:''}),check({},null),check({},screen,null),check({},screen,undefined,false),check({result:'Unknown'})])assert.equal(variant.result,'Inconclusive');
});
test('offscreen, stale, wrong target, contradictory and empty views cannot corroborate a pass',()=>{
 for(const patch of [{nodes:[]},{packageName:'other'},{capturedAt:0},{nodes:[{text:'Saved',bounds:[1,510,100,550]}]},{nodes:[...screen.nodes,{text:'Error',bounds:[5,5,50,20]}]}])assert.equal(check({},{...screen,...patch}).result,'Inconclusive');
});
test('omitted, inverted and substituted assertions are flagged',()=>{
 for(const action of [{op:'absent',label:'Saved'},{op:'visible',label:'Save'},{op:'tap',label:'Saved'}]){
  const altered=structuredClone(plans);altered[0][2].actions=[action];
  assert.equal(check({},screen,assertionPlan(scenarios,altered)[0]).result,'Inconclusive');
 }
});
test('failure is preserved, inconclusive is neither a failure nor success',()=>{
 const failed=check({result:'Fail'},null);
 assert.equal(failed.result,'Fail');
 assert.equal(suiteVerdict([check(),check({},null)]),'Inconclusive');
 assert.equal(suiteVerdict([check({},null),failed]),'Failed');
 assert.equal(suiteVerdict([check()]),'Completed');
});
test('recovery cannot use an unrelated current screen or a different device result',async()=>{
 const report={runId:'42',packageName:'app',rows:[row]},commands=[];
 const bridge={command:async op=>{commands.push(op);return {image:''}}};
 const [result]=await verifyReport(bridge,run,report,[],true);
 assert.equal(result.result,'Inconclusive');assert.deepEqual(commands,['scenario-result']);
 await assert.rejects(verifyReport(bridge,run,{...report,runId:'other'}),/different run/);
});
test('actual packaged scenario skill trace is verified without replaying device actions',async()=>{
 const js=readFileSync('android-bridge/app/src/main/assets/scenario-skill.js','utf8');
 const skill=Function(js+';return run')();
 const calls=[];
 globalThis.window={dispatchEvent(){}};
 globalThis.document={hidden:false,createElement:()=>({getContext:()=>({drawImage(){},getImageData(){return {data:Uint8Array.of(0,0,0,255,255,255,255,255)}}})})};
 globalThis.Image=class{naturalWidth=300;naturalHeight=500;async decode(){}};
 const store=new Map();globalThis.localStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
 let result;
 const bridge={target:{value:'app'},connected:()=>true,report:()=>null,command:async(op,args)=>{
  calls.push(op);
  if(op==='select-app')return {packageName:'app'};
  if(op==='run-scenarios'){
   const rows=await skill(args.scenarios,async cmd=>cmd==='inspect'?[{text:'Save'},{text:'Saved'}]:true,args.plans);
   result={runId:args.runId,packageName:'app',status:'completed',rows};return;
  }
  if(op==='inspect')return {...screen,capturedAt:Date.now()};
  if(op==='scenario-result')return args.image===0?{image:'data:image/jpeg;base64,AAAA'}:result;
 }};
 const [out]=await runOnPhone(bridge,js,scenarios,[],new AbortController().signal,plans,'app');
 assert.equal(out.result,'Pass',out.note);assert.equal(calls.filter(c=>c==='run-scenarios').length,1);assert.equal(store.size,0);
});
test('earlier scenarios must have their own trace and image and disclose limited evidence',()=>{
 const early=verifyRow(row,run.assertions[0],true,run,false,null);
 assert.equal(early.result,'Pass');assert.match(early.note,/no live recheck/);
 assert.equal(verifyRow(row,run.assertions[0],false,run,false,screen).result,'Inconclusive');
});
