import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {database} from './db-helper.js';
import {unseal} from '../dist/checkpoints.js';
import {backgroundPlans} from '../dist/background.js';
const source=readFileSync(new URL('../worker/missions.js',import.meta.url),'utf8');
const response={status:'ready',answer:'private response'};
function fixture(){
 const DB=database(),tasks=[],calls=[];
 const api=Function('modelTask',source+';return missionAPI')(async req=>{
  calls.push(req);
  return Response.json(response);
 });
 const origin='https://example.test';
 function send(body,owner='qa',suffix='',site=origin,signal){
  const headers={origin:site,'content-type':'application/json','oai-authenticated-user-id':owner,'x-project-openai-key':'private-key'};
  const req=new Request(origin+'/api/missions'+suffix,{method:body?'POST':'GET',headers,body:body&&JSON.stringify(body),signal});
  return api(req,{DB},{waitUntil:p=>tasks.push(p)});
 }
 const id=crypto.randomUUID(),key=btoa('a'.repeat(32));
 const job={id,missionId:id,key,action:'enqueue',task:'mission-chat',stories:['private prompt']};
 return {send,id,job,key,DB,calls,tasks};
}
test('detached planning survives client abort, isolates users and encrypts the reply',async()=>{
 const {send,id,job,key,DB,calls,tasks}=fixture();
 const abort=new AbortController();
 assert.equal((await send(job,'')).status,401);
 assert.equal((await send(job,'qa','','https://other.test')).status,403);
 assert.equal((await send({...job,task:'execute-android'})).status,400);
 assert.equal((await send(job,'qa','',undefined,abort.signal)).status,202);
 abort.abort();await Promise.all(tasks);
 assert.equal((await send(job)).status,409);
 assert.equal(calls.length,1);assert.equal(calls[0].signal.aborted,false);
 assert.equal(calls[0].headers.get('x-project-openai-key'),'private-key');
 assert.equal((await calls[0].json()).missionId,id);
 assert.equal((await send(null,'other','?id='+id)).status,404);
 const row=await DB.prepare('SELECT * FROM qa_missions').bind().first();
 assert.equal(row.status,'review');
 assert.doesNotMatch(JSON.stringify(row),/private|YWFhYWFh/);
 assert.deepEqual(await unseal(id,key,row.result),response);
 const claim=()=>send({action:'claim',id});
 assert.deepEqual((await Promise.all([claim(),claim()])).map(r=>r.status).sort(),[200,409]);
 assert.equal((await send({action:'dismiss',id})).status,409);
 assert.equal((await send({action:'complete',id})).status,200);
 assert.equal((await (await send()).json())[0].status,'completed');
 assert.equal((await send({action:'dismiss',id})).status,200);
 assert.deepEqual(await (await send()).json(),[]);
});
test('stale work becomes interrupted without replay and cannot be approved',async()=>{
 const {send,id,DB,calls}=fixture();
 await DB.prepare("INSERT INTO qa_missions VALUES('qa',?,0,0,'planning',NULL)").bind(id).run();
 assert.equal((await (await send()).json())[0].status,'interrupted');
 assert.equal((await send({action:'claim',id})).status,409);
 assert.equal(calls.length,0);
});
test('reopened client can decrypt the proposal before claiming it',async()=>{
 const {send,id,tasks}=fixture();
 const storage=new Map();
 globalThis.localStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
 globalThis.fetch=(url,options)=>send(options.body&&JSON.parse(options.body),'qa',url.slice('/api/missions'.length));
 const node=()=>({children:[],append(a){this.children.push(a)},replaceChildren(){this.children=[]}});
 globalThis.document={createElement:node};
 const nodes={},el=k=>nodes[k]??=node();
 let received;
 const client=()=>backgroundPlans(el,(...args)=>received=args,()=>false);
 await client().enqueue({missionId:id,task:'mission-chat'}, {},{prompt:'test'});
 await Promise.all(tasks);
 const fresh=client();
 el('plan-refresh').onclick();await new Promise(r=>setImmediate(r));
 await el('plan-list').children[0].children[0].onclick();
 assert.deepEqual(received,[{prompt:'test'},response]);
 await fresh.transition(id,'claim');assert.equal(storage.size,0);
});
