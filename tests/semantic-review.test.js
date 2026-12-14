import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {selectModel} from '../dist/model-selection.js';
import {quickCheck,assess} from '../dist/criteria.js';
import {database} from './db-helper.js';
const source=['budget','model-router'].map(name=>readFileSync(new URL('../worker/'+name+'.js',import.meta.url),'utf8')).join('\n');
const origin='https://test.invalid';
const pair={story:'Kryteria akceptacji:\n- Pokaż „Zapisz”\n- Limit to 25 zł',scenario:'Scenario: Test\nGiven a form\nWhen ready\nThen Pokaż „Zapisz”'};
const criterion={index:0,criterion:'Pokaż „Zapisz”',verdict:'covered',evidence:'Then Pokaż „Zapisz”',reason:'Label verified'};
function setup(){
 const DB=database(),env={DB,OPENAI_API_KEY:'fake'};
 let count=0;
 const provider=async(url,args)=>{
  count++;
  const body=JSON.parse(args.body);
  return Response.json({model:body.model,choices:[{message:{content:JSON.stringify(output)}}],usage:{prompt_tokens:2,completion_tokens:1,total_tokens:3}});
 };
 let output;
 const {modelTask,qualityFeedback}=Function('fetch','selectModel',source+';return {modelTask,qualityFeedback}')(provider,selectModel);
 const req=(data,owner='qa',site=origin)=>new Request(origin+'/api',{method:'POST',headers:{origin:site,'content-type':'application/json','oai-authenticated-user-id':owner},body:JSON.stringify(data)});
 return {DB,count:()=>count,rate:(id,accepted,owner,site)=>qualityFeedback(req({id,accepted},owner,site),env),
 call:(checks,extra={})=>{
  output=checks?{checks}:{items:[pair.scenario]};
  return modelTask(req({mode:'auto',task:checks?'semantic-review':'prepare-gherkin',provider:'openai',skill:'draft',stories:[checks?JSON.stringify(pair):pair.story],missionId:'quality',...extra}),env);
 }};
}
test('local checks detect missing numbers and labels and vague assertions',()=>{
 assert.match(quickCheck(pair.story,pair.scenario).join(),/25/);
 assert.equal(quickCheck(pair.story,pair.scenario+'\nAnd limit 25 zł').length,0);
 assert.match(quickCheck(pair.story,'Then OK').join(),/Zapisz.*Vague/);
});
test('review cites evidence, catches omitted clauses and rejects fabricated coverage',async()=>{
 const api=setup();
 const data=await (await api.call([criterion])).json();
 assert.equal(data.checks[1].criterion,'Limit to 25 zł');assert.equal(data.checks[1].verdict,'unclear');
 for(const patch of [{evidence:'Given a form'},{criterion:'invented'},{index:1},{evidence:'Then false'}]){
  assert.equal((await api.call([{...criterion,...patch}])).status,422);
 }
 assert.equal((await api.call([criterion],{stories:['bad JSON']})).status,400);
 assert.equal(api.count(),5);
});
test('paid review respects spending limits and disabled calls',async()=>{
 const api=setup();
 await api.DB.prepare("INSERT INTO qa_limits(owner,daily) VALUES('qa',0)").bind().run();
 assert.equal((await api.call([criterion])).status,409);assert.equal(api.count(),0);
});
test('only the owner can rate, once per output, without new provider calls',async()=>{
 const api=setup(),{reviewId}=await (await api.call()).json();
 assert.ok(reviewId);
 assert.equal((await api.rate(reviewId,false,'other')).status,409);
 assert.equal((await api.rate(reviewId,false,'qa','https://other.invalid')).status,403);
 assert.equal((await api.rate(reviewId,false)).status,200);
 assert.equal((await api.rate(reviewId,true)).status,409);
 assert.equal(api.count(),1);
});
test('human rejection of well-formed drafts influences selection',async()=>{
 const api=setup();
 for(const mode of ['economy','quality']){
  for(let i=0;i<5;i++){
   const {reviewId}=await (await api.call(null,{mode})).json();
   if(i<3)assert.equal((await api.rate(reviewId,mode==='quality'||i===2)).status,200);
  }
 }
 const data=await (await api.call()).json();
 assert.equal(data.routing.selected,'gpt-4.1');assert.match(data.reason,/1\/3 human accepted/);
});
test('review binds results to current draft and accounts usage',async()=>{
 const rows=[{text:pair.story,scenario:pair.scenario}],events=[];
 await assess(rows,events,{decision:async(task,skill,records,calls)=>{
  assert.deepEqual(JSON.parse(records[0]),pair);calls.push({usage:{total:9}});return {checks:[criterion]};
 }},null,'mission');
 rows[0].scenario='edited';
 assert.notEqual(rows[0].assessment.scenario,rows[0].scenario);assert.equal(events[0].usage.total,9);
});
test('the review panel shows gaps, invalidates edits and never auto-starts paid review',async()=>{
 const {qualityPanel}=await import('../dist/criteria.js');
 const node=()=>({children:[],append(...x){this.children.push(...x)},replaceChildren(...x){this.children=x}});
 const slots={'#criteria-0':node(),'#quality-actions':node()};
 globalThis.document={createElement:node,getElementById:()=>null};
 globalThis.fetch=async url=>{assert.match(url,/^\/api\/budget/);return Response.json({scopes:[]})};
 const rows=[{text:pair.story,scenario:pair.scenario,assessment:{scenario:pair.scenario,checks:[criterion,{...criterion,verdict:'missing'}]}}];
 let paid=0;
 const update=qualityPanel({querySelector:id=>slots[id]},rows,{reviewId:'id',originals:[pair.scenario]},'qa-panel',()=>paid++,()=>{});
 assert.match(slots['#criteria-0'].children[1].textContent,/1 of 2/);
 rows[0].scenario+='\nAnd limit 25';update(0);
 assert.match(slots['#criteria-0'].children[1].textContent,/no longer apply/);
 assert.equal(paid,0);
});
