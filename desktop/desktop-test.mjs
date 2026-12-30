import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync as readAsset} from 'node:fs'
const html=readAsset('ui/index.html','utf8')
test('desktop controls resolve to packaged screens',()=>{
 for(const [,id] of readAsset('ui/desktop.js','utf8').matchAll(/\bel\('([\w-]+)'\)/g))
 assert.ok((html+readAsset('ui/desktop.js','utf8')).includes('id="'+id+'"'),id)
 for(const id of ['assistants','audit-panel','budget-form','repos-panel','credentials-panel','history','maintenance'])assert.ok(html.includes('id="'+id+'"'))
 assert.ok(!html.includes('src="pwa.js"'))
})
import {allowedRequest} from './policy.cjs'
test('network profile is explicit and scoped',()=>{
 for(const [url,method,resourceType] of [['https://api.github.com/repos/a/b','GET','xhr']]){
  assert.equal(allowedRequest({url,method,resourceType},false),false)
  assert.equal(allowedRequest({url,method,resourceType},true),true)
 }
 for(const url of ['https://api.github.com.evil.example/repos/a/b','https://api.openai.com/v1/files','http://api.github.com/repos/a/b','https://raw.githubusercontent.com:8443/x'])assert.equal(allowedRequest({url,method:'GET',resourceType:'xhr'},true),false)
})
test('desktop cannot pair with legacy bridges',()=>{
 for(const mode of [false,true,'publish'])assert.equal(allowedRequest({url:'ws://127.0.0.1:47831/bridge',method:'GET',resourceType:'webSocket'},mode),false)
 assert.doesNotMatch(html,/android-pair-code|browser-probe|adb forward/)
 assert.doesNotMatch(readAsset('ui/orchestrator.js','utf8'),/android-bridge-client|browser-runner/)
 for(const name of ['UI Automator','WebDriverAgentRunner','Playwright'])assert.ok(html.includes(name))
})
import {transition} from './ui/mission-state.js'
import {missionSteps,suiteVerdict} from './ui/mission-engine.js'
import {seal,unseal,checkScope} from './ui/checkpoints.js'
import {checkpoint} from './ui/device-store.js'
import * as vault from './ui/credential-vault.js'
import {balance,reserve} from './ui/device-ai.js'
import {selectModel} from './ui/model-selection.js'
import {checkLesson} from './ui/lesson-policy.js'
import {capture} from './ui/execution-snapshot.js'
import {journal} from './ui/security-audit.js'
test('resume cannot replay the prefix or silently change the plan',()=>{
 const plan=['read','approve','execute']
 const it=missionSteps(plan,new AbortController().signal,1)
 assert.deepEqual(it.next().value,[1,'approve'])
 plan[2]='other'
 assert.throws(()=>it.next())
 assert.equal(transition('Paused','Ready'),'Ready')
 assert.throws(()=>transition('Paused','Completed'))
 assert.equal(suiteVerdict([{result:'Pass'}],2),'Inconclusive')
 assert.throws(()=>checkScope('old','new'))
})
test('checkpoint encryption, version conflict and redaction',async()=>{
 const raw=btoa('x'.repeat(32)),row={}
 const payload=await seal('mission',raw,{step:3,token:'private',nested:{apiKey:'private'}})
 assert.deepEqual(await unseal('mission',raw,payload),{step:3,nested:{}})
 await assert.rejects(unseal('different',raw,payload))
 checkpoint(row,{revision:0,payload})
 assert.throws(()=>checkpoint(row,{revision:0,payload}))
})
test('vault authenticates ciphertext',async()=>{
 const salt=crypto.getRandomValues(new Uint8Array(16)),key=await vault.derive('synthetic',salt)
 const record=JSON.parse(await vault.seal(key,salt,{example:'local'}))
 assert.deepEqual(await vault.unseal(key,record),{example:'local'})
 record.data=(record.data[0]==='A'?'B':'A')+record.data.slice(1)
 await assert.rejects(vault.unseal(key,record))
})
test('model route, rolling ledger and stopped budget',()=>{
 const body={model:'gpt-4.1-mini',max_completion_tokens:100,messages:[]}
 assert.equal(selectModel({mode:'economy',provider:'openai'},1,10).model,body.model)
 for(const row of [{},{limits:[0,null,null]},{limits:[null,0,null]},{limits:[null,null,0]}])assert.throws(()=>reserve(row,'a',body),/budget|limits/)
 const row={limits:[2500000,10000000,50000000]}
 reserve(row,'a',body)
 const state=balance(row,'a')
 assert.deepEqual(state.scopes.map(s=>s.limit),[.25,1,5])
 assert.ok(state.pending>0)
 assert.equal(balance(row,'b').scopes[0].spent,0)
})
test('lessons and execution snapshot exclude active content and credentials',()=>{
 checkLesson('Wait for a visible heading.')
 assert.throws(()=>checkLesson('<script>alert(1)</script>'))
 assert.throws(()=>checkLesson('password: secret'))
 const snap=capture({name:'Map',context:{token:'private',steps:[{name:'read',revision:'abc'}]}},'1')
 assert.equal(snap.steps[0].revision,'abc')
 assert.ok(!JSON.stringify(snap).includes('private'))
})
test('security audit filters raw input and supports clearing',async()=>{
 const row={},log=journal(async(k,change)=>change(row))
 log.record('network','request','DENY','invalid-destination',{token:'private'})
 const result=await log.read()
 assert.equal(result.rows.length,1)
 assert.ok(!JSON.stringify(result.rows).includes('private'))
 await log.clear()
 assert.equal((await log.read()).rows.length,0)
})
test('repository writes need separate launch mode',()=>{
 const d={url:'https://api.github.com/repos/a/b/contents/qa/maps/map.json',method:'PUT',resourceType:'xhr'}
 assert.equal(allowedRequest(d,true),false)
 assert.equal(allowedRequest(d,'publish'),true)
 assert.equal(allowedRequest({...d,url:'https://api.github.com/repos/a/b/contents/main.js'},'publish'),false)
})
import {read,skillTree} from './ui/runtime.js'
import {indexSkills} from './ui/skill-registry.js'
import {repo} from './ui/offline.js'
import {revision} from './ui/snapshot.js'
test('local catalogue and connected remote reads remain separate',async()=>{
 const source={name:repo,ref:revision}
 const {tree}=await skillTree(source)
 const row={},store=async(k,fn)=>fn(row)
 const index=()=>indexSkills(source,revision,tree,null,read,store)
 assert.equal((await index()).skills[0].id,repo+'/normalize-text')
 assert.equal((await index()).reused,1)
 const original=globalThis.fetch
 try{
  globalThis.desktopHost={connected:true}
  globalThis.fetch=async(url,options)=>{
   assert.equal(url,'https://raw.githubusercontent.com/a/b/'+revision+'/skills/x/SKILL.md')
   assert.equal(options.credentials,'omit')
   assert.equal(options.redirect,'error')
   return new Response('synthetic')
  }
  assert.equal(await read('a/b',revision,'skills/x/SKILL.md'),'synthetic')
  await assert.rejects(read('a/b',revision,'../file'))
 }finally{delete globalThis.desktopHost;globalThis.fetch=original}
})
test('console routes and audit columns stay aligned',()=>{
 assert.ok(html.includes('href="#audit"'))
 assert.equal((html.split('id="audit-panel"')[1].match(/<th>/g)||[]).length,6)
 assert.match(html,/<tbody id="audit-list">/)
 assert.match(readAsset('ui/orchestrator.js','utf8'),/const ids=.*'audit'/)
 assert.match(readAsset('ui/run-history.js','utf8'),/title.append\(stamp,name,result\)/)
})
test('Sources, Models and Vault are independent destinations',()=>{
 const adapters=html.split('id="adapter-list"')[1].split('</div>\n</section>')[0]
 assert.deepEqual([...adapters.matchAll(/aria-controls="detail-([^"]+)"/g)].map(m=>m[1]),['android','browser','ios'])
 for(const id of ['android','browser','ios']){
  const detail=html.split('id="detail-'+id+'"')[1].split('</tr>')[0]
  assert.ok(detail.includes('id="'+id+'-card"'))
 }
 for(const route of ['sources','models','vault'])assert.equal(html.split('href="#'+route+'"').length,2)
 for(const id of ['sr-search','sr-filter','sr-list','add-repo','repo-dialog'])assert.equal(html.split('id="'+id+'"').length,2)
})
test('one audit destination, one skill review and labelled budget periods',()=>{
 const desk=readAsset('ui/desktop.js','utf8'),chat=readAsset('ui/missions.js','utf8')
 assert.match(desk,/value==='DENY'\?'Blocked · DENY'/)
 assert.doesNotMatch(desk,/shortcut\('Blocked'/)
 assert.doesNotMatch(chat,/quarantine\.panel|review-quarantine/)
 assert.match(chat,/href="#sources"/)
 for(const period of ['mission','daily','monthly']){
  for(const field of ['name="'+period+'"','id="spent-'+period+'"','id="budget-'+period+'"'])assert.equal(html.split(field).length,2)
 }
})
import android from './android.cjs'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
test('Mac SDK without PATH and broken executable fallback',async()=>{
 const paths=android.candidates({},'/Users/test')
 assert.equal(paths[0],'/Users/test/Library/Android/sdk/platform-tools/adb')
 assert.ok(paths.includes('/opt/homebrew/bin/adb'))
 const dir=mkdtempSync(join(tmpdir(),'adb test '))
 try{
  const file=join(dir,'adb')
  writeFileSync(file,'#!/bin/sh\necho Android Debug Bridge version 1.0.41\n',{mode:0o700})
  assert.equal((await android.discover(['/bin/false',file])).file,file)
  await assert.rejects(android.discover([]),/missing/)
 }finally{rmSync(dir,{recursive:true})}
})
const fake=locked=>async args=>{
 const op=args.join(' ')
 if(op==='version')return 'Android Debug Bridge version 1.0.41'
 if(op==='devices -l')return 'x device usb:1 model:Test_Phone\nemulator-5554 offline\ny unauthorized'
 if(op.endsWith('policy'))return 'mKeyguardShowing='+locked
 if(op.endsWith('power'))return 'mWakefulness=Awake'
 if(op.includes('pm list'))return 'package:com.test'
 if(op.includes('exec-out cat'))return '<hierarchy><node/></hierarchy>'
 return ''
}
test('device discovery and authorization',async()=>{
 const {rows}=await android.adapter('list',null,fake(false))
 assert.deepEqual(rows.map(d=>d.state),['device','offline','unauthorized'])
 assert.equal(rows[1].type,'Emulator')
 await assert.rejects(android.adapter('inspect','y',fake(false)),/unavailable/)
 await assert.rejects(android.adapter('shell','x',fake(false)),/Unsupported/)
})
test('authorized locked phone cannot inspect',async()=>{
 assert.deepEqual(await android.adapter('inspect','x',fake(true)),{screen:'Locked',nodes:null,apps:[]})
 assert.deepEqual(await android.adapter('inspect','x',fake(false)),{screen:'Unlocked',nodes:1,apps:['com.test']})
})
import {localMap} from './ui/local-map.js'
test('Missions uses model actions, pauses offline and groups A B A',async t=>{
 const target=Object.assign(new EventTarget(),{dataset:{serial:'X'},value:'pl.asqo.trails'})
 const element=()=>({children:[],append(el){this.children.push(el)},setAttribute(){}})
 const moves=[]
 const storage=new Map()
 const descriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}})
 t.after(()=>{if(descriptor)Object.defineProperty(globalThis,'localStorage',descriptor);else delete globalThis.localStorage})
 let launches=0,background=true
 globalThis.document={createElement:element}
 let approved=false,prompt
 globalThis.confirm=msg=>{prompt=msg;return true}
 Object.defineProperty(navigator,'locks',{configurable:true,value:{request:(_,opts,fn)=>fn(true)}})
 globalThis.desktopHost={connected:false,android:async(op,s,p,move)=>{
  assert.equal(s,'X');assert.equal(p,target.value)
  if(op==='launch')launches++
  if(op==='observe'&&background){background=false;throw Error('Open the selected app on the phone and retry')}
  if(op==='move'){moves.push(move.action);return {ok:true}}
  return {id:moves.length===1?'b':'a',token:'abc',choices:[{id:'1',label:'Trail'}],nodes:4,controls:2}
 }}
 t.after(()=>{delete globalThis.document;delete globalThis.desktopHost;delete globalThis.confirm;delete navigator.locks})
 let panel
 const draw=()=>render({append(el){panel=el}})
 const render=localMap(target,draw,()=>{},async(r,c,s,id,skill)=>{
  assert.equal(skill.instructions,'from Sources')
  return ['tap 1','back','stop'][r.previous.length]
 },async()=>({meta:{repo:'test',name:'app-inspector',version:'1.1.0',revision:'a'.repeat(40),instructions:'from Sources'},
 guard(){if(!approved)throw Error('Quarantined')},execute:(pkg,device)=>device('explore',pkg)}))
 const all=el=>[el,...el.children.flatMap(all)]
 const find=label=>all(panel).find(el=>el.textContent===label)
 draw()
 await find('Start').onclick()
 assert.deepEqual(moves,[])
 assert.ok(find('Paused'))
 desktopHost.connected=true
 await find('Resume').onclick()
 assert.ok(find('Quarantined'))
 assert.equal(prompt,undefined)
 assert.deepEqual(moves,[])
 approved=true
 await find('Resume').onclick()
 assert.match(prompt,/app-inspector v1.1.0 @aaaaaaaaaa/)
 assert.ok(find('2 distinct views · 3 observations'))
 assert.ok(find('View map')&&find('Export JSON')&&find('Export PDF'))
 find('Save map').onclick()
 assert.ok(find('Save map').disabled)
 const [run]=JSON.parse(storage.get('qa-desktop-maps-v1'))
 assert.deepEqual(run.screens.map(s=>s.view),[1,2,1])
 assert.equal(run.steps[1].action,'back')
 find('Reset').onclick()
 assert.ok(find('Saved maps · 1'))
 find('Delete').onclick()
 assert.equal(find('Saved maps · 1'),undefined)
 assert.equal(launches,2)
 assert.deepEqual(moves,['tap 1','back'])
 target.dataset.serial='Y'
 target.dispatchEvent(new Event('change'))
 assert.ok(find('Start'))
})
test('ADB rejects stale or unknown navigation and hides password fields',async()=>{
 const sent=[]
 const adb=async args=>{
  const cmd=args.join(' ')
  if(cmd.endsWith('dumpsys window'))return 'mCurrentFocus=Window{123 u0 com.test/.Main}'
  if(cmd.includes('exec-out cat'))return '<hierarchy>'+['Trail','Delete','private'].map((text,i)=>`<node package="com.test" enabled="true" clickable="true" password="${i===2}" text="${text}" bounds="[0,0][100,80]"/>`).join('')+'</hierarchy>'
  if(cmd.includes('shell input'))sent.push(cmd)
  return fake(false)(args)
 }
 const {token,choices}=await android.adapter('observe','x',adb,'com.test')
 assert.deepEqual(choices,[{id:'0',label:'Trail'}])
 const act=(action,key=token)=>android.adapter('move','x',adb,'com.test',{action,token:key})
 await assert.rejects(act('tap 0','old'),/changed/)
 await assert.rejects(act('tap 1'),/Unavailable/)
 await act('tap 0')
 assert.deepEqual(sent,['-s x shell input tap 50 40'])
})
test('local launch and capture require installed foreground package',async()=>{
 let focus='com.test'
 const adb=async args=>{
  const cmd=args.join(' ')
  if(cmd.endsWith('dumpsys window'))return 'mCurrentFocus=Window{123 u0 '+focus+'/.Main}'
  if(cmd.includes('exec-out cat'))return '<hierarchy><node package="com.test" clickable="true" text="private"/></hierarchy>'
  return fake(false)(args)
 }
 const r=await android.adapter('launch','x',adb,'com.test')
 assert.equal(r.controls,1)
 assert.ok(!JSON.stringify(r).includes('private'))
 await assert.rejects(android.adapter('launch','x',adb,'com.other'),/unavailable/)
 focus='com.other'
 await assert.rejects(android.adapter('capture','x',adb,'com.test'),/selected app/)
})
test('Trails resolves its launcher, then Start reuses the visible app',async()=>{
 const pkg='pl.asqo.trails',starts=[]
 let visible=false
 const adb=async args=>{
  const cmd=args.join(' ')
  if(cmd.includes('pm list'))return 'package:'+pkg
  if(cmd.endsWith('dumpsys window'))return visible?'mCurrentFocus=Window{123 u0 '+pkg+'/.Home}':'mCurrentFocus=null'
  if(cmd.includes('resolve-activity'))return 'priority=0\n'+pkg+'/.Home'
  if(cmd.includes('am start')){starts.push(args);visible=true;return 'Status: ok'}
  if(cmd.includes('exec-out cat'))return '<hierarchy><node package="'+pkg+'"/></hierarchy>'
  return fake(false)(args)
 }
 for(let i=0;i<2;i++)assert.equal((await android.adapter('launch','x',adb,pkg)).nodes,1)
 assert.equal(starts.length,1)
 assert.deepEqual(starts[0].slice(-2),['-n',pkg+'/.Home'])
})
test('unresolved launch preserves Android error and offers manual Start',async()=>{
 const adb=async args=>{
  if(args.includes('resolve-activity'))return 'wrong.app/.Home'
  if(args.includes('start')){
   assert.deepEqual(args.slice(-2),['-p','com.test'])
   return 'Starting: Intent\nError: unable to resolve Intent'
  }
  return fake(false)(args)
 }
 await assert.rejects(android.adapter('launch','x',adb,'com.test'),/unable to resolve Intent.*manually/)
})
test('sidebar contains only shared routes and QA keeps its own links',()=>{
 const links=part=>[...part.matchAll(/href="#([a-z]+)"/g)].map(m=>m[1])
 assert.deepEqual(links(html.split('<nav class="desktop-nav"')[1].split('</nav>')[0]),['assistants','connections','sources','models','vault','audit'])
 assert.deepEqual(links(html.split('id="qa-pages"')[1].split('</div>')[0]),['assistants','history','maintenance'])
})

test('administration has no mission route, replay, task forms or manual dispatch',()=>{
 const read=file=>readAsset('ui/'+file,'utf8')
 assert.doesNotMatch(html,/href="#run"|id="(?:workflow|run|clear-runs)"/)
 assert.doesNotMatch(read('orchestrator.js'),/['"]run['"]|qaTools/)
 assert.match(read('orchestrator.js'),/workflow\(\{administration:true/)
 assert.doesNotMatch(read('assistants.js')+read('routines.js'),/mountSkills|mountReminder|mountReadiness|<select|<textarea|Run task|Check now|Open mission|Automate analysis|location.hash/)
 assert.doesNotMatch(read('run-history.js'),/replayPanel|reviewControls/)
 assert.doesNotMatch(readAsset('main.cjs','utf8'),/#run/)
})

import {projectRepository,setUnlockedGithubToken} from './ui/source-config.js'
import {sourceSelection} from './ui/source-gate.js'
import {bundle,revision as radarRevision} from './ui/radar-bundle.js'
import {readTreeFile} from './ui/runtime.js'
import {sourceReview} from './ui/source-review.js'

test('private Radar URL pins the reviewed commit and loads the catalogue through authenticated GitHub blobs',async t=>{
 const name='przemastro/asqo-ai-radar-skills'
 const source={name,ref:radarRevision,kind:'skills'}
 for(const url of [name,'https://github.com/'+name,'https://github.com/'+name+'.git/']){
  assert.deepEqual(sourceSelection(projectRepository(url),'','skills'),{name,ref:radarRevision})
 }
 assert.equal(sourceSelection(name,'feature/test','skills').ref,'feature/test')
 assert.equal(sourceSelection('owner/other','','skills').ref,'HEAD')
 assert.throws(()=>projectRepository('https://github.com.evil.example/'+name))
 const original=globalThis.desktopHost
 globalThis.desktopHost={connected:true}
 t.after(()=>{globalThis.desktopHost=original;setUnlockedGithubToken('')})
 const entries=Object.keys(bundle).map((path,i)=>({path,mode:'100644',type:'blob',sha:String(i+1).repeat(40)}))
 const root='https://api.github.com/repos/'+name+'/git/'
 const requests=[]
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  requests.push([url,options.headers.Authorization,options.redirect])
  if(!options.headers.Authorization)return new Response('',{status:404})
  if(url===root+'trees/'+radarRevision+'?recursive=1')return Response.json({tree:entries,truncated:false})
  const file=entries.find(f=>url===root+'blobs/'+f.sha)
  if(!file)throw Error('Unexpected request')
  const bytes=Buffer.from(bundle[file.path])
  return Response.json({sha:file.sha,encoding:'base64',size:bytes.length,content:bytes.toString('base64')})
 })
 await assert.rejects(skillTree(source,true),/404.*Vault/)
 setUnlockedGithubToken('fixture')
 const {tree,sha}=await skillTree(source,true)
 const load=(repo,rev,path)=>readTreeFile(repo,rev,tree,path)
 const {skills}=await indexSkills(source,sha,tree,null,load,async()=>null)
 assert.equal(skills[0].id,name+'/ai-research-radar')
 for(const path of Object.keys(bundle))assert.equal(await read(name,sha,path),bundle[path])
 assert.ok(requests.slice(1).every(([url,auth,redirect])=>url.startsWith(root)&&auth==='Bearer fixture'&&redirect==='error'))
 await assert.rejects(load(name,sha,'../private'))
 setUnlockedGithubToken('')
 await assert.rejects(load(name,sha,entries[0].path),/Vault/)
})

test('repository lists start closed and only the selected list stays open on refresh',async t=>{
 class Node {
  constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.value=''}
  append(...items){this.children.push(...items)}
  replaceChildren(){this.children=[]}
  addEventListener(){}
  contains(n){return this.children.includes(n)}
  createTHead(){return this}
  createTBody(){this.rows=[];return this}
  insertRow(){const row=new Node('row');this.rows?.push(row);return row}
  insertCell(){return new Node('cell')}
 }
 const list=new Node('list'),events={}
 const env={document:{createElement:tag=>new Node(tag),getElementById:id=>id==='sr-list'?list:new Node(id)},
  window:{addEventListener:(key,handler)=>{events[key]=handler}},location:{hash:'#sources'},localStorage:{getItem:()=>null}}
 for(const [key,value] of Object.entries(env)){
  const old=Object.getOwnPropertyDescriptor(globalThis,key)
  Object.defineProperty(globalThis,key,{value,configurable:true})
  t.after(()=>old?Object.defineProperty(globalThis,key,old):delete globalThis[key])
 }
 const groups=()=>list.children.filter(n=>n.tag==='details')
 sourceReview(()=>['a','b'].map(id=>({id,name:repo,ref:revision,kind:'skills'})),()=>null,()=>{})
 await new Promise(resolve=>setImmediate(resolve))
 assert.deepEqual(groups().map(n=>n.open),[false,false,false])
 groups()[1].open=true
 groups()[1].ontoggle()
 events.hashchange()
 await new Promise(resolve=>setImmediate(resolve))
 assert.deepEqual(groups().map(n=>n.open),[false,true,false])
})

test('Sources aligns optional source controls with the toolbar and isolates wide tables',()=>{
 const css=readAsset('ui/desktop.css','utf8')
 const view=readAsset('ui/source-review.js','utf8')
 assert.match(css,/\.repo-bar \.remove-source\s*\{grid-column:-2/)
 assert.match(css,/\.repo-bar[^{}]*\{[^{}]*repeat\(2,var\(--command-width\)\)/)
 assert.match(css,/\.repo-bar[^{}]*:is\(input,select,button\)[^{]*\{[^{}]*height:var\(--control-height\)/)
 assert.match(css,/@media\(max-width:900px\)[\s\S]*#sr-search\{grid-column:1\/-1\}/)
 assert.match(view,/remove.className='remove-source'\s+bar.append\(remove\)/)
 assert.match(view,/scroll.className='skills-scroll'\s+scroll.append\(table\)/)
})
