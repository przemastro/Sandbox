import {manager} from './ui/assistant-core.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {validDraft,parseFeature} from './ui/gherkin.js'
const read=f=>readFileSync(new URL('./ui/'+f+'.js',import.meta.url),'utf8')
test('Desktop map pause, resume, local review and approved sanity export',async()=>{
 const data={},storage={getItem:k=>data[k]??null,setItem:(k,v)=>data[k]=v}
 const history=read('run-history')
 const saveRun=Function('localStorage','sessionStorage','capture','applicationRepo','renderRuns',
 "const prefix='qa-run-history:';"+history.slice(history.indexOf('export function saveRun'),history.indexOf('export function renderRuns')).replace('export ','')+';return saveRun')(storage,storage,()=>({}),()=>null,()=>{})
 let nodes=[],exported
 const document={createElement:tag=>{
  const node={tag,style:{},append(){},setAttribute(){},click(){exported=this.href}}
  nodes.push(node);return node
 }}
 const view={id:'a',token:'1',choices:[{label:'Trails',id:1}]}
 const host={connected:true,android:async()=>view}
 const source=read('local-map').replace(/^import .*$/gm,'').replaceAll('export function','function')
 const localMap=Function('saveRun','localStorage','desktopHost','window','document','confirm','missionController','withPhone','stopped','validDraft','URL','setTimeout',source+';return localMap')(saveRun,storage,host,{addEventListener(){}},document,()=>true,()=>new AbortController(),fn=>fn(),()=>false,validDraft,{createObjectURL:x=>x},()=>{})
 const target={value:'test.app',dataset:{serial:'mock'},addEventListener(){}}
 const draw=()=>{nodes=[];render({append(){}})}
 const button=name=>nodes.find(n=>n.textContent===name)
 let pause=true
 const jobs=manager({},()=>false,()=>{})
 const render=localMap(target,draw,()=>{},async()=>{
  if(pause){pause=false;button('Pause').onclick()}
  return 'stop'
 },async()=>({meta:{revision:'0123456789'},guard(){},execute:async(pkg,fn)=>fn('explore',pkg)}),async records=>{
  assert.match(records[0],/Trails/)
  return ['Scenario: Open\nGiven app\nWhen opened\nThen Trails appears']
 },(task,execute)=>jobs.mission(task,true,execute))
 draw();await button('Start').onclick()
 const key=Object.keys(data)[0]
 assert.equal(JSON.parse(data[key]).status,'Stopped')
 await button('Resume').onclick()
 assert.equal(Object.keys(data).length,1)
 assert.equal(JSON.parse(data[key]).status,'Completed')
 assert(!data[key].includes('Trails'))
 button('Save map').onclick()
 await button('Generate sanity').onclick()
 assert.deepEqual(jobs.history().map(j=>j.status),['cancelled','completed','completed'])
 assert(!exported)
 button('Approve & export .feature').onclick()
 assert.equal(parseFeature(await exported.text(),'sanity','test.feature').length,1)
})