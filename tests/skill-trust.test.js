import test from 'node:test';
import assert from 'node:assert/strict';
import {pending,grant,reset} from '../dist/skill-trust.js';
const data=new Map();
globalThis.localStorage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
const first={id:'org/source/check',revision:'a',version:'1',isolated:true};
test('review commit changes, version changes, source changes and adapter changes',()=>{
 reset();grant([first]);assert.deepEqual(pending([first]),[]);
 for(const delta of [{revision:'b'},{version:'2'},{id:'other/source/check'},{isolated:false}]){
  const next={...first,...delta};assert.deepEqual(pending([next]),[next]);
 }
});
test('reapproval invalidates old revision, reset revokes local grants',()=>{
 const next={...first,revision:'b'};
 grant([first]);grant([next]);assert.deepEqual(pending([first,next]),[first]);
 reset();assert.deepEqual(pending([next]),[next]);
});
