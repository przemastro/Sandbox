import test from 'node:test';
import assert from 'node:assert/strict';
import {missionSteps,completion,suiteVerdict,suiteBatch,browserCheck} from '../dist/mission-engine.js';
import {coverageTracker,mapLimit} from '../dist/coverage.js';
import {exploreScreens} from '../dist/model-exploration.js';
import {providerAdapter} from '../dist/provider-adapter.js';

test('resume skips completed work and stops on unapproved changes or cancellation',()=>{
 const controller=new AbortController(),plan=['a','b','c'];
 const steps=missionSteps(plan,controller.signal,1);
 assert.deepEqual(steps.next().value,[1,'b']);
 plan[2]='x';assert.throws(()=>steps.next(),/changed/);
 controller.abort();assert.throws(()=>Array.from(missionSteps(plan,controller.signal)),/abort/i);
 assert.throws(()=>Array.from(missionSteps(plan,controller.signal,3)),/checkpoint/);
});
test('unfinished, empty and missing results cannot pass',()=>{
 assert.equal(completion([]),'Inconclusive');
 assert.equal(completion(['Done','Running']),'Inconclusive');
 assert.equal(suiteVerdict([{result:'Pass'}],2),'Inconclusive');
 assert.equal(completion(['Done','Failed']),'Failed');
 assert.equal(completion(['Done','Done']),'Completed');
});
test('Gherkin return retains verdict without visual review dependencies',()=>{
 const rows=[{file:'a.feature',name:'Search'}];
 assert.deepEqual(suiteBatch(rows,[{result:'Pass',note:'OK',image:'ignored'}]),{results:[{result:'Pass',note:'OK',title:'a.feature · Search'}]});
 assert.throws(()=>suiteBatch(rows,[]));
});
test('browser smoke requires fresh evidence',()=>{
 const view={id:'2',headings:['QA   Assistant']};
 assert.equal(browserCheck(view,'QA Assistant','1').result,'Pass');
 assert.equal(browserCheck(view,'QA','1').result,'Fail');
 assert.equal(browserCheck(view,'QA Assistant','2').result,'Inconclusive');
});
test('provider has no implicit fallback and requests no response storage',()=>{
 assert.throws(()=>providerAdapter('unknown'));
 assert.equal(providerAdapter('openai').request('test','m','x','y').body.store,false);
});
test('coverage excludes repeated taps and bounds observation count',()=>{
 assert.equal(mapLimit(99),6);assert.equal(mapLimit(18),18);
 const report={screens:[]},tracker=coverageTracker(report),n={text:'Read',id:'1'},screen={nodes:[n]};
 const visit=tracker.observe(screen,[n]);visit.tapped(n);
 assert.deepEqual(tracker.observe(screen,[n]).choices,[]);
 assert.equal(report.coverage.tried,1);
});
function fixture(){
 const run={packageName:'app',steps:[],screens:[]},commands=[];
 const bridge={connected:()=>true,target:{value:'app'},async command(op){
  commands.push(op);return {packageName:'app',window:'Home',nodes:[]};
 }};
 return {run,commands,bridge};
}
test('loop terminates before another paid decision and stores a partial outcome',async()=>{
 const {run,bridge,commands}=fixture(),saved=[];
 await exploreScreens(bridge,run,async()=>'scroll',new AbortController().signal,()=>saved.push(run.screens.length));
 assert.deepEqual(saved,[1,2,3,4]);assert.equal(run.coverage.partial,true);
 assert.equal(commands.filter(x=>x==='scroll').length,3);assert.equal(run.coverage.unique,1);
});
test('inspector can end on the first observation without another command',async()=>{
 const {run,bridge}=fixture();
 await exploreScreens(bridge,run,async()=>'stop',new AbortController().signal,()=>{});
 assert.equal(run.coverage.partial,false);assert.equal(run.screens.length,1);
});
test('checkpoint cancellation prevents another model call',async()=>{
 const {run,bridge}=fixture(),c=new AbortController();
 await assert.rejects(exploreScreens(bridge,run,()=>assert.fail(),c.signal,()=>c.abort()),/abort/i);
});
import {scanRevisions} from '../dist/maintenance-scan.js';
test('maintenance counts separate runs, never duplicate attempts or different builds',()=>{
 const step={repo:'r',name:'s',revision:'a',error:true};
 const run={target:'a',build:'1',steps:[step,step]};
 assert.deepEqual(scanRevisions([run,{...run,build:'2'}]),[]);
 assert.equal(scanRevisions([run,run])[0].count,2);
});
