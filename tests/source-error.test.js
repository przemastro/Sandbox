import test from 'node:test';
import assert from 'node:assert/strict';
import {sourceError} from '../dist/runtime.js';
test('403 alone does not establish a quota failure',async()=>{
 const e=await sourceError(new Response('',{status:403}),'repo');
 assert.match(e.message,/Access denied/);assert.doesNotMatch(e.message,/rate limit/);
});
test('quota exhausted includes local retry time',async()=>{
 const e=await sourceError(new Response('',{status:403,headers:{'x-ratelimit-remaining':'0','x-ratelimit-reset':String(Math.ceil(Date.now()/1000)+600)}}),'repo');
 assert.match(e.message,/rate limit reached · Retry after/);
});
test('source requests authenticate only GitHub REST, show remaining quota, and stop using the token on lock',async()=>{
 const {read,skillTree}=await import('../dist/runtime.js');
 const {setUnlockedGithubToken,clearProjectTokens}=await import('../dist/source-config.js');
 const seen=[],node={},sha='f'.repeat(40);
 globalThis.document={getElementById:()=>node};
 globalThis.fetch=async (url,options)=>{
  seen.push({url,options});
  return new Response(JSON.stringify({sha,tree:[]}),{headers:{'x-ratelimit-remaining':'4999','x-ratelimit-limit':'5000','x-ratelimit-reset':'2000000000'}});
 };
 setUnlockedGithubToken('test-only');
 await skillTree({name:'org/test',ref:'main'});
 assert.equal(seen.length,2);
 for(const {url,options} of seen){
  assert.equal(new URL(url).origin,'https://api.github.com');
  assert.equal(options.headers.Authorization,'Bearer test-only');
  assert.equal(options.redirect,'error');
 }
 assert.match(node.textContent,/Vault token.*4999\/5000 remaining.*Reset/);
 assert.ok(!node.textContent.includes('test-only'));
 await read('org/test',sha,'README.md');
 assert.equal(seen.at(-1).options.headers?.Authorization,undefined);
 clearProjectTokens();await read('org/test','main');
 assert.equal(seen.at(-1).options.headers.Authorization,undefined);
 assert.match(node.textContent,/Anonymous/);
});
