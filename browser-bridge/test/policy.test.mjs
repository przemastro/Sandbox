import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../bridge.js',import.meta.url),'utf8');
const url='https://qa-orchestrator.blithekelp.chatgpt.site/';
const owner={tab:{id:3},frameId:0,url};
const id=crypto.randomUUID();
function fixture(){
 const run={id,owner:3,tab:9,url:'https://example.org/',captures:[],actions:[]};
 const event={addListener(){}};
 const chrome={storage:{session:{get:async()=>({'browser-run':run})}},
  runtime:{getManifest:()=>({version:'2.9.0'}),onMessageExternal:event},
  action:{onClicked:event},tabs:{onRemoved:event}};
 return vm.runInNewContext(source+'\nexchange',{chrome,URL});
}
test('only the top-level orchestrator can send commands',async()=>{
 const send=fixture();
 assert.equal((await send({type:'ping'},owner)).version,'2.9.0');
 for(const sender of [{...owner,frameId:1},{...owner,url:'https://example.org/'},{}])
  await assert.rejects(send({type:'ping'},sender),/Invalid QA/);
});
test('rejects unknown fields, wrong types and unsupported commands',async()=>{
 const send=fixture();
 for(const msg of [{type:'click',id,index:-1,captureId:id},{type:'tap',id},{type:'focus',id,extra:true},{type:'open',id,manual:false,url}])
  await assert.rejects(send(msg,owner),/command/);
});
test('opening a new tab cannot take over another tab or silently change its target',async()=>{
 const send=fixture();
 const open={type:'open',id,url:'https://example.org/',manual:true};
 assert.equal((await send(open,owner)).opened,true);
 await assert.rejects(send({...open,id:crypto.randomUUID()},{...owner,tab:{id:5}}),/owns/);
 await assert.rejects(send({...open,url:'https://example.org/other'},owner),/target changed/);
 await assert.rejects(send({type:'click',id,index:0,captureId:id},owner),/Capture/);
});
