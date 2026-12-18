import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {loadRepositoryResources} from '../dist/source-loader.js';

const rev='f'.repeat(40);
const source={url:'https://github.com/demo/skills',ref:'master'};
const paths=Array.from({length:28},(_,i)=>'skills/case-'+i+'/SKILL.md');
const catalog='catalog_version: 1\nskills:\n'+paths.map((path,i)=>
 '  - id: case-'+i+'\n    version: 1.0.0\n    path: '+path+'\n').join('');
const body=path=>'Źródło '+path;
const entry=path=>{
 const text=body(path),size=Buffer.byteLength(text);
 return {type:'blob',path,size,sha:createHash('sha1').update('blob '+size+'\0').update(text).digest('hex')};
};
function mock(t,mode){
 const tree=[entry('catalog.yaml'),...paths.map(entry)];
 if(mode==='missing')tree.pop();
 let active=0,peak=0,rest=0;
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  if(url.startsWith('https://api.github.com/')){
   rest++;
   if(url.includes('/commits/'))return Response.json({sha:rev,commit:{tree:{sha:rev}}});
   if(url.includes('/trees/'))return Response.json({tree});
   return Response.json({type:'file',content:Buffer.from(catalog).toString('base64'),encoding:'base64'});
  }
  const prefix='https://raw.githubusercontent.com/demo/skills/'+rev+'/';
  assert(url.startsWith(prefix));
  assert.equal(options.credentials,'omit');
  assert.equal(options.redirect,'error');
  const path=url.slice(prefix.length);
  peak=Math.max(peak,++active);
  await new Promise(resolve=>setTimeout(resolve,path===paths[0]?5:1));
  active--;
  return new Response(mode==='drift'&&path===paths[0]?'changed':body(path));
 });
 return ()=>({peak,rest});
}
test('large catalogs bound requests, retain order and verify UTF-8 bytes',async t=>{
 const stats=mock(t);
 const result=await loadRepositoryResources(source);
 assert.deepEqual(result.files.slice(1).map(x=>x.path),paths);
 assert.deepEqual(stats(),{peak:6,rest:3});
});
test('reject altered pinned data',async t=>{
 mock(t,'drift');
 await assert.rejects(loadRepositoryResources(source),/blob mismatch/);
});
test('reject missing tree paths before batch reads',async t=>{
 const stats=mock(t,'missing');
 await assert.rejects(loadRepositoryResources(source),/Missing catalog file/);
 assert.equal(stats().peak,0);
});
