import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
test('Android returns use the installed shell without network, ordinary navigation stays online',async()=>{
 const handlers={};let requests=0;
 const self={location:new URL('https://example.test/service-worker.js'),addEventListener:(name,fn)=>handlers[name]=fn};
 vm.runInNewContext(readFileSync('dist/service-worker.js','utf8'),{self,URL,Response,caches:{open:async()=>({match:async key=>key.url||key})},fetch:async()=>{requests++;return 'online'}});
 function visit(path,mode='navigate',destination='document'){
  let result;
  handlers.fetch({request:{mode,destination,method:'GET',url:'https://example.test/'+path},respondWith:p=>result=p});
  return result;
 }
 for(const key of ['scenarioResult','mapResult'])assert.equal(await visit('?'+key+'=test'),'./index.html');
 assert.equal(await visit('workflow.js','cors','script'),'https://example.test/workflow.js');
 assert.equal(requests,0);
 assert.equal(await visit(''),'online');
 assert.equal(visit('api/budget'),undefined);
});
