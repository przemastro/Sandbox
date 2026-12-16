import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resource} from './policy.cjs';
import {revision,files} from './ui/snapshot.js';
import {repo,authorize} from './ui/offline.js';
import {read,skillTree} from './ui/runtime.js';
import {discoverChatSkills} from './ui/chat-skills.js';
import {validateAll,passed} from './ui/skill-validator.js';
import {decide} from './ui/quarantine.js';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
test('local protocol allows only UI assets',()=>{
 assert.equal(resource('qaapp://desktop/index.html#run'),'index.html');
 for(const url of ['https://api.github.com','file:///etc/hosts','qaapp://desktop/main.cjs','qaapp://desktop/%2e%2e%2fmain.js','qaapp://desktop:345/index.html','qaapp://other/index.html','qaapp://desktop/server/index.js'])assert.equal(resource(url),null);
});
test('all local imports and page assets are packaged',()=>{
 for(const file of readdirSync('ui').filter(f=>/\.(js|html)$/.test(f))){
 const text=readFileSync('ui/'+file,'utf8');
 for(const [,path] of text.matchAll(/(?:from\s*|import\(\s*|new Worker\(new URL\()['"]\.\/([\w-]+\.js)['"]/g))assert.ok(existsSync('ui/'+path),path);
 if(file==='index.html')for(const [,path] of text.matchAll(/(?:src|href)="([\w./-]+\.(?:js|css|svg|png))"/g))assert.ok(existsSync('ui/'+path),path);
 }
});
test('offline revision and isolated frame hash match packaged content',()=>{
 assert.equal(createHash('sha256').update(JSON.stringify(files)).digest('hex').slice(0,40),revision);
 const frame=readFileSync('ui/runtime.js','utf8').split('<script>')[1].split('<\\/script>')[0];
 assert.equal(createHash('sha256').update(frame).digest('base64'),readFileSync('frame.hash','utf8'));
});
test('offline sources fail closed',async()=>{
 await assert.rejects(read('external/repo',revision));
 await assert.rejects(read(repo,'HEAD'));
 await assert.rejects(read(repo,revision,'../main.cjs'));
});
test('demo needs PASS and manual approval, revocation blocks it',async()=>{
 const mem=new Map();
 globalThis.localStorage={getItem:k=>mem.get(k),setItem:(k,v)=>mem.set(k,v)};
 const {tree}=await skillTree({name:repo,ref:revision});
 const [s]=await discoverChatSkills(repo,revision,tree,null,read);
 const m={repo,sha:revision,id:'normalize-text',version:'1.0.0'};
 assert.throws(()=>authorize(m));
 assert.throws(()=>decide(s,'approved'));
 const run=(await import('data:text/javascript,'+encodeURIComponent(files['skills/normalize-text/run.js']+'\nexport {run}'))).run;
 await validateAll([s],read,(_code,input)=>run(input));
 assert.ok(passed(s));assert.throws(()=>authorize(m));
 decide(s,'approved');authorize(m);
 decide(s,'inactive');assert.throws(()=>authorize(m));decide(s,'approved');authorize(m);
 assert.equal(await run('  Test   QA  '),'Test QA');
 assert.throws(()=>authorize({...m,version:'2.0.0'}));
 decide(s,'held');assert.throws(()=>authorize(m));
});
