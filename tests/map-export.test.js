import test from 'node:test';
import assert from 'node:assert/strict';
import {clearMapResult,navigation} from '../dist/application-map.js';
import {fit,wrap,encodePDF} from '../dist/map-pdf.js';

test('Reset clears only the current return, preserving history and unrelated runs',()=>{
 const key='qa-map-return-result';
 const stores=['current','other','bad'].map(id=>{
  const data=new Map([[key,id==='bad'?'broken':JSON.stringify({run:{runId:id}})],['history','saved']]);
  return {data,getItem:k=>data.get(k),removeItem:k=>data.delete(k)};
 });
 clearMapResult('current',stores);
 assert.deepEqual(stores.map(s=>s.data.has(key)),[false,true,true]);
 assert.ok(stores.every(s=>s.data.get('history')==='saved'));
});
test('PDF keeps full labels and fits landscape and portrait',()=>{
 const labels=Array.from({length:44},(_,i)=>i+'ą'.repeat(123));
 const run={screens:[{labels}]};
 assert.deepEqual(navigation(run,true)[0].labels,labels);
 assert.equal(navigation(run)[0].labels.length,40);
 assert.deepEqual(fit(200,100,0,0,100,100),[0,25,100,50]);
 assert.deepEqual(fit(100,200,0,0,100,100),[25,0,50,100]);
 assert.equal(wrap({measureText:s=>({width:s.length})},labels[0],14).join(''),labels[0]);
});
test('PDF destinations and object offsets survive binary images',async()=>{
 const file=encodePDF([1,0].map(n=>({image:new Blob(['ą']),links:[[1,2,3,4,n]]})),10,10);
 const data=Buffer.from(await file.arrayBuffer()).toString('latin1');
 assert.match(data,/\/Dest \[6 0 R/);
 const offset=Number(data.split('startxref\n')[1].split('\n')[0]);
 assert.equal(data.slice(offset,offset+4),'xref');
 data.slice(offset).split('\n').slice(3,11).forEach((line,i)=>assert.ok(data.slice(Number(line.slice(0,10))).startsWith((i+1)+' 0 obj')));
});
