import {database} from './db-helper.js';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
const {budgetAPI,budgetCost,warsawDay,reserveBudget,settleBudget,budgetState}=Function(readFileSync(new URL('../worker/budget.js',import.meta.url),'utf8')+';return {budgetAPI,budgetCost,warsawDay,reserveBudget,settleBudget,budgetState}')();
const body={model:'gpt-4.1-mini',max_completion_tokens:3000};
async function settings(db,values,owner='a'){
 const origin='https://test.invalid';
 return budgetAPI(new Request(origin+'/api/budget',{method:'POST',headers:{origin,'content-type':'application/json','oai-authenticated-user-id':owner},body:JSON.stringify({mission:null,daily:null,monthly:null,...values})}),{DB:db});
}
test('Warsaw accounting crosses midnight and month in winter and summer',()=>{
 assert.equal(warsawDay(new Date('2026-12-31T23:10:00Z')),'2027-01-01');
 assert.equal(warsawDay(new Date('2026-06-30T22:05:00Z')),'2026-07-01');
});
test('cached, uncached and completion prices',()=>{
 assert.equal(budgetCost('gpt-4.1-mini',100,20,10),500);
 assert.equal(budgetCost('gpt-4.1',100,20,10),2500);
});
test('blank limits disabled, invalid amounts rejected',async()=>{
 const db=database();
 assert.equal((await settings(db,{monthly:'-1'})).status,400);
 assert.equal((await settings(db,{daily:'NaN'})).status,400);
 assert.ok((await (await settings(db,{})).json()).scopes.every(s=>s.status==='off'));
});
test('zero hard stop scoped to owner',async()=>{
 const db=database();await settings(db,{monthly:'0'});
 await assert.rejects(reserveBudget(db,'a','m',body),/monthly/);
 assert.ok(await reserveBudget(db,'b','m',body));
});
test('atomic reservations across missions prevent overspending last daily funds',async()=>{
 const db=database();await settings(db,{daily:'0.006'});
 const results=await Promise.allSettled(['m1','m2'].map(m=>reserveBudget(db,'a',m,body)));
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 assert.equal(results.find(r=>r.status==='rejected').reason.state.scopes[1].status,'warning');
});
test('independent missions, reservation settlement and no double debit',async()=>{
 const db=database();await settings(db,{mission:'0.006'});
 const hold=await reserveBudget(db,'a','m',body);
 await assert.rejects(reserveBudget(db,'a','m',body),/mission/);
 assert.ok(await reserveBudget(db,'a','other',body));
 const usage={prompt_tokens:100,completion_tokens:10};
 await settleBudget(db,'a',hold,usage);await settleBudget(db,'a',hold,usage);
 assert.equal((await budgetState(db,'a','m')).scopes[0].spent,0.000056);
 assert.ok(await reserveBudget(db,'a','m',body));
});
test('no usage leaves hold, changing limits preserves ledger',async()=>{
 const db=database();const hold=await reserveBudget(db,'a','m',body);
 await settleBudget(db,'a',hold,null);
 const state=await (await settings(db,{monthly:'0.001'})).json();
 assert.equal(state.pending,hold.amount/1e7);assert.equal(state.scopes[2].status,'blocked');
});
test('unauthenticated read refused',async()=>assert.equal((await budgetAPI(new Request('https://test.invalid/api/budget'),{DB:database()})).status,401));
