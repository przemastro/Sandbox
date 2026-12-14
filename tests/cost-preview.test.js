import './device-fixture.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {projectCost,compareBudget,chatJobs,cost,rememberUsage,costPanel} from '../dist/cost-preview.js';
import {readFileSync} from 'node:fs';
const route={provider:'openai',mode:'auto'},job={task:'prepare-gherkin',records:['simple']};
const quote=(mode='auto')=>projectCost([job],{...route,mode});
test('estimator and server ledger use identical uncached rates',()=>{
 const ledger=Function(readFileSync(new URL('../worker/budget.js',import.meta.url),'utf8')+';return budgetCost')();
 for(const model of ['gpt-4.1-mini','gpt-4.1'])assert.equal(cost(model,1200,324),ledger(model,1200,0,324)/1e7);
});
test('manual cost changes with routing, high complexity and QA context',()=>{
 assert.ok(quote('quality').high>quote('economy').high);
 for(const skill of [{complexity:'high'},{context:{data:'a'.repeat(6500)}}])assert.equal(projectCost([{...job,skill}],route).lines[0].model,'gpt-4.1');
 assert.equal(quote('resilient').fallback>0,true);assert.equal(quote().fallback,0);
});
test('one Android plan covers multiple scenarios in a single request',()=>{
 const jobs=chatJobs([{index:3,skill:{}}],[],['a','b','c','d']);
 const price=projectCost(jobs,route);assert.equal(price.lines.length,1);assert.equal(price.lines[0].count,4);assert.equal(price.lines[0].model,'gpt-4.1');
});
test('no billed model operations for local Mission Chat steps',()=>{
 const q=projectCost(chatJobs([{isolated:true},{index:0},{index:4}],[],[]),route);
 assert.equal(q.high,0);assert.equal(compareBudget(q,[{name:'daily',limit:0,spent:0}]).risk,'none');
});
test('exploration includes one to six observations',()=>{
 const job=chatJobs([{inspect:true,skill:{}}],[],[])[0];
 const q=projectCost([job],route),once=projectCost([{...job,repeat:1}],route);
 assert.equal(q.low,once.low);assert.equal(q.high,once.high*6);
});
test('select tightest limit and distinguish reservation risk from cost',()=>{
 const q=quote(),check=limit=>compareBudget(q,[{name:'daily',spent:0,limit:null},{name:'monthly',spent:0,limit},{name:'mission',spent:0.1,limit:10}]);
 assert.equal(check(0).risk,'short');assert.equal(check((q.low+q.high)/2).risk,'range');
 assert.equal(check((q.peak+q.high)/2).risk,'hold');assert.equal(check(1).risk,'none');
 assert.equal(check(0).tight.name,'monthly');assert.equal(check(0).spent,0.1);
});
test('median after three samples, no prompt or responses stored',()=>{
 let data='{}';globalThis.localStorage={getItem:()=>data,setItem:(k,v)=>{data=v}};
 for(const output of [2000,110,120])rememberUsage({...job,stories:job.records},{usage:{output},routing:{attempts:[{model:'gpt-4.1-mini'}]}});
 assert.equal(data.includes('simple'),false);assert.equal(projectCost([job],route,JSON.parse(data)).lines[0].output,120);
});
test('preview reads only budget and does not transmit input',async()=>{
 const urls=[];globalThis.fetch=async(url,options)=>{urls.push(url);assert.equal(options.body,undefined);return {ok:true,json:async()=>({scopes:[]})}};
 const node=()=>({append(){},replaceChildren(){}});
 globalThis.document={createElement:node,getElementById:()=>null};
 costPanel(node(),[job],'example-id');assert.deepEqual(urls,[]);
});
test('adaptive range covers both models while low cost stays pinned',()=>{
 assert.equal(quote().high,quote('quality').high);
 assert.equal(quote().low,quote('economy').low);
 const low=projectCost([{...job,skill:{routing:{cost_tier:'low'}}}],route);
 assert.equal(low.high,quote('economy').high);
 assert.equal(low.lines[0].adaptive,false);
});
