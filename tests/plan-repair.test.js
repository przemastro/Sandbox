import test from 'node:test';
import assert from 'node:assert/strict';
import {records} from './device-fixture.js';
import {deviceRequest} from '../dist/device-ai.js';
const story="Scenario: Krótsza trasa z Żywca na Szyndzielnię\n    Given widzę formularz planowania trasy w aplikacji Szlak\n    When wybieram start „Żywiec” i cel „Szyndzielnia”\n    And pozostawiam trasę bez punktu pośredniego i ustawiam tempo 4 km/h\n    And naciskam „Oblicz trasę”\n    Then widzę dystans 25,1 km i czas 6 godz. 17 min\n    And punkty trasy w kolejności to Żywiec, Łodygowice, Buczkowice, Szczyrk, Klimczok i Szyndzielnia";
const plan=story.split('\n').slice(1).map(step=>({step:step.trim(),actions:[{op:'visible',label:'fixture'}]}));
async function exercise(t,answers){
 records.clear();
 await deviceRequest('/api/budget',{method:'POST',body:JSON.stringify({mission:'1',daily:'2',monthly:'3'})});
 const requests=[];
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  requests.push(JSON.parse(options.body));
  const plans=answers.shift();
  return Response.json({model:'gpt-4.1-mini',usage:{prompt_tokens:100,completion_tokens:50,total_tokens:150},
   choices:[{message:{tool_calls:plans?.calls??[{function:{name:'run_approved_android_suite',arguments:JSON.stringify({plans})}}]}}]});
 });
 const response=await deviceRequest('/api/model-task',{method:'POST',headers:{'x-project-openai-key':'fixture'},body:JSON.stringify({missionId:'qa101',task:'execute-android',skill:'fixture',stories:[story],provider:'openai',mode:'economy'})});
 return {requests,result:await response.json(),status:response.status};
}
test('QA-101 missing And is repaired with original inputs and both costs',async t=>{
 assert.equal(plan.length,6);
 const {requests,result,status}=await exercise(t,[[plan.toSpliced(2,1)],[plan]]);
 assert.equal(status,200,result.error);
 assert.equal(requests.length,2);
 const input=JSON.parse(requests[1].messages[1].content);
 assert.match(input.planValidation,/step 3.*And pozostawiam/);
 assert.deepEqual(input.records,[story]);
 assert.deepEqual(result.plans,[plan]);
 assert.equal(result.usage.total,300);
 assert.equal(result.routing.attempts.length,2);
});
test('repeated mismatch blocks before Android',async t=>{
 const {requests,result,status}=await exercise(t,[[],[plan.toReversed()]]);
 assert.equal(status,422,result.error);
 assert.equal(requests.length,2);
 assert.match(result.error,/step 1.*Given/);
 assert.equal(result.plans,undefined);
});
test('valid suite only charged once',async t=>{
 const {requests,status,result}=await exercise(t,[[plan]]);
 assert.equal(status,200,result.error);
 assert.equal(requests.length,1);
});
const malformed={function:{name:'run_approved_android_suite',arguments:'{"plans":'}};
for(const [calls,pattern] of [
 [[malformed],/Invalid command arguments/],
 [[malformed,malformed],/exactly one/],
 [[{function:{name:'other'}}],/Incorrect command name/]
]){
 test('repair Android tool response '+pattern,async t=>{
  const {requests,result,status}=await exercise(t,[{calls},[plan]]);
  assert.equal(status,200,result.error);
  assert.equal(requests[0].tools[0].function.strict,true);
  assert.match(JSON.parse(requests[1].messages[1].content).planValidation,pattern);
  assert.deepEqual(result.plans,[plan]);
 });
}
test('invalid JSON twice stops before device',async t=>{
 const bad={calls:[malformed]};
 const {requests,status,result}=await exercise(t,[bad,bad]);
 assert.equal(status,422);
 assert.equal(requests.length,2);
 assert.match(result.error,/before device actions.*Invalid command arguments/);
 assert.equal(result.plans,undefined);
});
