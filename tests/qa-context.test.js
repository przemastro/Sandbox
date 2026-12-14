import test from 'node:test';
import assert from 'node:assert/strict';
import {qaContext} from '../dist/qa-context.js';
const base={prompt:'logowanie',catalogue:[{id:'one'}]},doc={name:'a/b',kind:'knowledge',path:'qa.md',ref:'main'};
const read=async(name,ref,path)=>path?'x'.repeat(4000)+' logowanie':'a'.repeat(40);
test('disabled and skills-only keep original request',async()=>{
 for(const docs of [[],[{...doc,kind:'skills'}]])assert.deepEqual(await qaContext(base,docs,read),{record:JSON.stringify(base),audit:[]});
});
test('select relevant excerpt and pin revision',async()=>{
 const {record,audit}=await qaContext(base,[doc],read);
 assert.equal(audit[0].revision,'a'.repeat(40));assert.equal(audit[0].status,'excerpt');
 assert.ok(JSON.parse(record).qaKnowledge[0].text.includes('logowanie'));
 assert.deepEqual(JSON.parse(record).catalogue,base.catalogue);
});
test('failed source does not block combined source',async()=>{
 const {audit}=await qaContext(base,[doc,{...doc,name:'a/c',kind:'both'}],async name=>{if(name===doc.name)throw Error();return 'ok'});
 assert.deepEqual(audit.map(a=>a.status),['unavailable','full']);
});
test('limit total context',async()=>{
 const {audit}=await qaContext(base,Array(6).fill(doc),read);
 assert.equal(audit.reduce((n,a)=>n+a.characters,0),6000);
});
test('preserve full request at capacity',async()=>{
 const large={prompt:'x'.repeat(95987)};
 const {record,audit}=await qaContext(large,[doc],read);
 assert.equal(record.length,96000);assert.equal(audit[0].status,'skipped (limit)');
});
