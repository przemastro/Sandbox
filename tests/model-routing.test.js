import {database} from './db-helper.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {selectModel} from '../dist/model-selection.js';
const small='gpt-4.1-mini',large='gpt-4.1';
const base={missionId:'test',task:'load-stories',mode:'auto',provider:'openai',stories:['A simple story'],skill:'summarize'};
const pick=(extra={})=>{const input={...base,...extra};return selectModel(input,input.stories.length,input.stories.join('').length)};
test('automatic complexity and thresholds',()=>{
 assert.equal(pick().model,small);
 for(const extra of [{skillComplexity:'high'},{stories:['Jeżeli A, w przeciwnym razie B']},{stories:['a','b','c','d']},{qaContext:{text:'A'.repeat(5990)}},{task:'maintenance-evaluation'},{applicationMap:{screens:['a'.repeat(6000)]}}])assert.equal(pick(extra).model,large);
});
test('manual respects model, rejects unknown models',()=>{
 assert.equal(pick({mode:'manual',model:small,skillComplexity:'high'}).model,small);
 assert.ok(pick({mode:'manual',model:'unknown'}).error);
});
test('quality and economy stay pinned',()=>{
 assert.equal(pick({mode:'economy',skillComplexity:'high'}).model,small);
 assert.equal(pick({mode:'quality'}).model,large);
});
test('capabilities checked even in manual mode',()=>{
 assert.ok(pick({mode:'manual',model:large,modelCapabilities:['vision']}).error);
 assert.equal(pick({modelCapabilities:['tool_use','structured_outputs']}).model,small);
});
test('skill hints constrain upgrades',()=>{
 assert.equal(pick({mode:'resilient',routeHints:{fallback:'disabled'}}).fallback,undefined);
 assert.equal(pick({mode:'resilient',routeHints:{cost_tier:'low'},skillComplexity:'high'}).model,small);
 assert.equal(pick({routeHints:{preferred_model:large}}).model,large);
});
const source=readFileSync(new URL('../worker/budget.js',import.meta.url),'utf8')+'\n'+readFileSync(new URL('../worker/model-router.js',import.meta.url),'utf8');
async function simulate(statuses,extra={},db=database()){
 const models=[];
 const provider=async(url,args)=>{
  const body=JSON.parse(args.body); models.push(body.model);
  const status=statuses.shift();
  if(status!==200)return Response.json({error:{code:'test'}},{status});
  return Response.json({model:body.model+'-snapshot',choices:[{message:{content:JSON.stringify({items:['ok']})}}],usage:{prompt_tokens:2,completion_tokens:1,total_tokens:3}});
 };
 const handle=Function('fetch','selectModel',source+'\nreturn modelTask;')(provider,selectModel);
 const req=new Request('https://test.invalid/api/model-task',{method:'POST',headers:{origin:'https://test.invalid','oai-authenticated-user-id':'test'},body:JSON.stringify({...base,mode:'resilient',...extra})});
 const response=await handle(req,{DB:db,OPENAI_API_KEY:'fake'});
 return {models,status:response.status,body:await response.json()};
}
test('fallback only on explicit temporary server errors, retains actual model and tokens',async()=>{
 for(const status of [502,503,504]){
  const {models,body}=await simulate([status,200]);
  assert.deepEqual(models,[small,large]);assert.equal(body.routing.actual,large+'-snapshot');
  assert.equal(body.routing.attempts[0].status,status);assert.equal(body.usage.total,3);
 }
});
test('no fallback for credentials, rate limit, invalid or refused requests',async()=>{
 for(const status of [400,401,403,422,429])assert.deepEqual((await simulate([status,200])).models,[small]);
});
test('only one upgrade and never in default or pinned modes',async()=>{
 assert.deepEqual((await simulate([503,503,200])).models,[small,large]);
 for(const mode of ['auto','economy','quality','manual'])assert.equal((await simulate([503,200],{mode,model:small})).models.length,1);
});
test('incompatible capability prevents any provider request',async()=>{
 const result=await simulate([200],{modelCapabilities:['vision']});
 assert.equal(result.status,422);assert.deepEqual(result.models,[]);
});
test('budget refusal prevents the first API call',async()=>{
 const db=database();
 await db.prepare('INSERT INTO qa_limits(owner,daily) VALUES(?,?)').bind('test',0).run();
 const r=await simulate([200],{},db);assert.equal(r.status,409);assert.deepEqual(r.models,[]);
});
test('fallback must obtain its own budget reservation',async()=>{
 const db=database();
 await db.prepare('INSERT INTO qa_limits(owner,monthly) VALUES(?,?)').bind('test',100000).run();
 const r=await simulate([503,200],{},db);assert.equal(r.status,409);assert.deepEqual(r.models,[small]);
});
async function train(db,extra={},failures=0){
 for(const mode of ['economy','quality']){
  for(let i=0;i<5;i++)await simulate([mode==='economy'&&i<failures?503:200],{...extra,mode},db);
 }
}
test('adaptive routing uses valid responses and per-attempt failures, never sends probes',async()=>{
 const db=database();await train(db,{},2);
 const result=await simulate([200],{mode:'auto'},db);
 assert.deepEqual(result.models,[large]);assert.match(result.body.reason,/History → gpt-4.1 · fewer/);
 assert.match(result.body.reason,/3\/5 valid, 2 failed/);
 assert.deepEqual((await simulate([200],{mode:'economy'},db)).models,[small]);
 assert.deepEqual((await simulate([200],{routeHints:{cost_tier:'low'}},db)).models,[small]);
 assert.deepEqual((await simulate([200],{skill:'other'},db)).models,[small]);
 assert.deepEqual((await simulate([200],{task:'execution-report'},db)).models,[small]);
 assert.deepEqual((await simulate([200],{mode:'manual',model:small},db)).models,[small]);
 const row=await db.prepare('SELECT * FROM qa_route_samples LIMIT 1').bind().first();
 assert.equal(row.profile.length,64);assert.doesNotMatch(JSON.stringify(row),/summarize|simple story|fake/);
});
test('equal validity and lower measured cost can select mini for a long input',async()=>{
 const db=database(),story={stories:['a'.repeat(6500)]};
 await train(db,story);
 const result=await simulate([200],story,db);
 assert.deepEqual(result.models,[small]);assert.match(result.body.reason,/lower cost per valid/);
 assert.deepEqual((await simulate([200],{...story,skillComplexity:'high'},db)).models,[large]);
 assert.deepEqual((await simulate([200],{...story,routeHints:{preferred_model:large}},db)).models,[large]);
 await db.prepare('UPDATE qa_route_samples SET created=0').bind().run();
 assert.deepEqual((await simulate([200],story,db)).models,[large]);
});
test('fallback attempts are separate, credentials and rate limits are excluded',async()=>{
 const db=database();
 for(const status of [401,403,429])await simulate([status],{},db);
 await simulate([503,200],{},db);
 const rows=(await db.prepare('SELECT model,success,amount FROM qa_route_samples ORDER BY id').bind().all()).results;
 assert.deepEqual(rows.map(r=>[r.model,r.success,r.amount]),[[small,0,null],[large,1,120]]);
 const result=await simulate([200],{},db);
 assert.match(result.body.reason,/Learning/);
});
test('budget still blocks a learned upgrade, missing metrics table keeps baseline',async()=>{
 const db=database();await train(db,{},2);
 await db.prepare("INSERT INTO qa_limits(owner,daily) VALUES('test',0)").bind().run();
 assert.deepEqual((await simulate([200],{},db)).models,[]);
 const fresh=database();await fresh.prepare('DROP TABLE qa_route_samples').bind().run();
 const r=await simulate([200],{},fresh);
 assert.deepEqual(r.models,[small]);assert.match(r.body.reason,/history unavailable/);
});
test('invalid content counts as a billed failure, limited to latest 20 per owner',async()=>{
 const db=database();
 const api=Function('fetch','selectModel',source+';return {modelTask,routingStats}')(
  async()=>Response.json({choices:[{message:{content:'{}'}}],usage:{prompt_tokens:2,completion_tokens:1,total_tokens:3}}),selectModel);
 const req=new Request('https://test.invalid/api/model-task',{method:'POST',headers:{origin:'https://test.invalid','oai-authenticated-user-id':'test'},body:JSON.stringify(base)});
 assert.equal((await api.modelTask(req,{DB:db,OPENAI_API_KEY:'fake'})).status,422);
 const row=await db.prepare('SELECT * FROM qa_route_samples').bind().first();
 assert.equal(row.success,0);assert.equal(row.amount,24);
 assert.equal((await api.routingStats(db,'other',row.profile,small)).n,0);
 for(let i=0;i<20;i++)await simulate([200],{},db);
 const stats=await api.routingStats(db,'test',row.profile,small);
 assert.equal(stats.n,20);assert.equal(stats.failed,0);
});
test('Mission Chat instructs both planners to answer in English for any input language',()=>{
 for(const file of ['../dist/device-ai.js','../worker/model-router.js']){
  const prompt=readFileSync(new URL(file,import.meta.url),'utf8').split('\n').find(l=>l.includes("'mission-chat':'"));
  assert.match(prompt,/Always write answer, clarification, missingFact and operation actions in English regardless of the user language/);
 }
});
