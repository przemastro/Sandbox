import {test} from 'node:test';
import assert from 'node:assert/strict';
import {clearProjectTokens,setProjectToken,findingWriteToken} from '../dist/source-config.js';
import {capture,comparable,changes} from '../dist/execution-snapshot.js';
import {balance} from '../dist/device-ai.js';
test('locking clears project write access',async()=>{
 setProjectToken('example/app','fake');
 assert.equal(await findingWriteToken('example/app'),'fake');
 clearProjectTokens();
 await assert.rejects(findingWriteToken('example/app'),/Unlock/);
});
test('baseline permits a different build only for the same project and target',()=>{
 const run={name:'Map Application',start:2,context:{project:'a/b',target:'app',build:'20'}};
 const a=capture(run,'two'),b={...a,start:1,build:'19'};
 assert.ok(comparable(a,b));assert.deepEqual(changes(a,b),[['Build','19','20']]);
 assert.ok(!comparable(a,{...b,target:'other'}));
});
test('fresh mission starts with independent spend and shared daily usage',()=>{
 const s=balance({limits:[2500000,10000000,50000000],usage:[{mission:'other',day:'2026-12-13',amount:10000000}]},'new','2026-12-13');
 assert.deepEqual(s.scopes.map(r=>r.spent),[0,1,1]);
 assert.ok(s.configured);
});
