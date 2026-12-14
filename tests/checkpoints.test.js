import {records} from './device-fixture.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from './db-helper.js';
import {readFileSync} from 'node:fs';
import {readWithRetry} from '../dist/retry.js';
import {seal,unseal,checkScope,scopeFor} from '../dist/checkpoints.js';
const api=Function(readFileSync(new URL('../worker/checkpoints.js',import.meta.url),'utf8')+';return checkpointAPI')();
const origin='https://test.invalid',id=crypto.randomUUID(),key=btoa('a'.repeat(32));
const call=(db,data,user='tester',from=origin)=>api(new Request(origin+'/api/checkpoint?id='+id,{method:data?'POST':'GET',headers:{origin:from,'content-type':'application/json','oai-authenticated-user-id':user},body:data?JSON.stringify(data):undefined}),{DB:db});
test('encrypted round trip preserves step, Polish content and mission identity',async()=>{
 const data={id,nextIndex:3,value:['Zażółć'],token:'private',image:'large',instructions:'ignored'};
 const payload=await seal(id,key,data);
 assert.ok(!payload.includes('private'));
 assert.deepEqual(await unseal(id,key,payload),{id,nextIndex:3,value:['Zażółć']});
 await assert.rejects(unseal(crypto.randomUUID(),key,payload));
 await assert.rejects(unseal(id,btoa('b'.repeat(32)),payload));
});
test('oversized state fails before upload',async()=>assert.rejects(seal(id,key,{value:'a'.repeat(900000)})));
test('simultaneous writes and stale replays cannot override newer checkpoint',async()=>{
 const db=database();
 assert.equal((await call(db,{revision:0,payload:'first'})).status,200);
 const results=await Promise.all(['next','other'].map(payload=>call(db,{revision:1,payload})));
 assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
 assert.equal((await (await call(db)).json()).revision,2);
 assert.equal((await call(db,{revision:0,payload:'old'})).status,409);
});
test('discard prevents stale revisions from reviving an ended mission',async()=>{
 const db=database();
 await call(db,{revision:0,payload:'abc'});await call(db,{revision:1,payload:''});
 assert.equal((await call(db,{revision:2,payload:'again'})).status,409);
 assert.equal((await (await call(db)).json()).payload,'');
});
test('checkpoint access restricted by owner and origin',async()=>{
 const db=database();await call(db,{revision:0,payload:'one'});
 assert.equal((await call(db,null,'other')).status,404);
 assert.equal((await call(db,null,'')).status,401);
 assert.equal((await call(db,{revision:1,payload:'other'},'tester','https://other.invalid')).status,403);
});
test('changed build, package or commit blocks restoration',()=>{
 let build='1';globalThis.sessionStorage={getItem:()=>build};globalThis.document={getElementById:()=>({value:'org/repo'})};
 const bridge={target:{value:'app'},sources:()=>[]};
 const scope=scopeFor(bridge,['v1']);
 checkScope(scope,scopeFor(bridge,['v1']));
 assert.throws(()=>checkScope(scope,scopeFor(bridge,['v2'])));
 build='2';assert.throws(()=>checkScope(scope,scopeFor(bridge,['v1'])));
 build='1';bridge.target.value='another';assert.throws(()=>checkScope(scope,scopeFor(bridge,['v1'])));
});
test('two delayed retries recover temporary failures',async()=>{
 const waits=[],statuses=[503,502,200];
 assert.equal((await readWithRetry('url',{},async()=>new Response(null,{status:statuses.shift()}),ms=>waits.push(ms))).status,200);
 assert.deepEqual(waits,[400,1200]);
});
test('no retries for writes, access failures or persistent rate limits',async()=>{
 for(const [method,status] of [['POST',503],['PUT',500],['GET',403],['GET',404],['GET',429]]){
  let count=0;await readWithRetry('url',{method},async()=>{count++;return new Response(null,{status})},()=>{});
  assert.equal(count,1);
 }
});
test('aborted retry never sends a second request',async()=>{
 const ctrl=new AbortController();let n=0;
 await assert.rejects(readWithRetry('url',{signal:ctrl.signal},async()=>{n++;throw new TypeError('network')},()=>ctrl.abort()));
 assert.equal(n,1);
});
test('bounded retries for network failure',async()=>{
 let n=0;await assert.rejects(readWithRetry('url',{},async()=>{n++;throw new TypeError('network')},()=>{}));assert.equal(n,3);
});
test('new browser view resumes stored step, rejects pending Android replay, then clears',async()=>{
 const {recovery}=await import('../dist/checkpoints.js');
 records.clear();globalThis.fetch=()=>assert.fail('remote checkpoint');
 const node=()=>({style:{},children:[],get childElementCount(){return this.children.length},append(...a){this.children.push(...a)},replaceChildren(){this.children=[]}});
 globalThis.document={createElement:node};
 globalThis.localStorage=Object.create({getItem(k){return this[k]||null},setItem(k,v){this[k]=v},removeItem(k){delete this[k]}});
 const before=recovery('stories',()=>{});
 await before.save(id,{step:2,rows:[{text:'abc'}]},3);
 let restored;
 const view=()=>recovery('stories',data=>{restored=data});
 const click=panel=>panel.children[1].children[0].children[1].onclick();
 before.pause(true);assert.equal(await view().auto(),false);assert.equal(restored,undefined);
 const after=view();await click(after.panel);
 assert.equal(restored.step,2);assert.equal(restored.rows[0].text,'abc');
 await after.save(id,{step:3,devicePending:true},4);
 restored=null;const interrupted=view();await click(interrupted.panel);
 assert.equal(restored,null);assert.match(interrupted.panel.children[0].textContent,/interrupted/);
 await after.clear(id);assert.equal(view().panel.hidden,true);
});
test('automatic restoration requires one safe checkpoint and matching configuration',async()=>{
 const {recovery}=await import('../dist/checkpoints.js');
 records.clear();globalThis.fetch=()=>assert.fail('remote checkpoint');
 const node=()=>({style:{},children:[],get childElementCount(){return this.children.length},append(...a){this.children.push(...a)},replaceChildren(){this.children=[]}});
 globalThis.document={createElement:node};
 globalThis.localStorage=Object.create({getItem(k){return this[k]||null},setItem(k,v){this[k]=v},removeItem(k){delete this[k]}});
 const before=recovery('stories',()=>{});
 let restored=0;
 const view=(scope='same')=>recovery('stories',(data,auto)=>{
  checkScope(data.scope,scope);assert.equal(auto,true);restored++;
 });
 const base={runId:id,scope:'same',step:1};
 for(const flag of ['devicePending','modelPending']){
  await before.save(id,{...base,[flag]:true},2);
  assert.equal(await view().auto(),false);
 }
 await before.save(id,base,2);
 assert.equal(await view('changed').auto(),false);
 assert.equal(restored,0);
 const fresh=view();assert.equal(await fresh.auto(),true);
 assert.equal(await fresh.auto(),false);
 const other=crypto.randomUUID();
 await before.save(other,{...base,runId:other},2);
 assert.equal(await view().auto(),false);assert.equal(restored,1);
});
