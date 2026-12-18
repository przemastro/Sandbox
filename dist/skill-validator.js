import {qaFixture} from './qa-fixtures.js';
import {identity} from './skill-trust.js';
export const policy='SV1';
const reports=new Map();
const key=s=>policy+identity(s);
export const result=s=>reports.get(key(s));
export const passed=s=>result(s)?.status==='PASS';
export function label(s){
 const r=result(s);
 return 'Skill Validator · '+(r?r.status+' · '+r.reason:'INCOMPLETE · Refresh skills to validate');
}
const report=(status,reason)=>({status,reason,policy,at:Date.now()});
function fixture(m){
 const qa=qaFixture(m);
 if(qa)return qa;
 const name='Synthetic QA',steps=['Given Home','When Home','Then Home'];
 const scenario='Scenario: '+name+'\n'+steps.join('\n');
 const files=[{file:'sample.md',text:name+'\n'+steps.join('\n'),name}];
 const pkg='qa.synthetic.demo';
 const home={screen:1,window:'Home',labels:['Open','Help'],controls:[{id:'a',label:'Open'},{id:'b',label:'Help'}]};
 const detail={screen:2,window:'Detail',labels:['Details'],controls:[]};
 const map={packageName:pkg,screens:[home,detail],steps:[{screen:1,action:'tap a',label:'Open'}],coverage:{partial:true}};
 const graph={packageName:pkg,coverage:map.coverage,unresolved:[],nodes:[home,detail].map((s,i)=>({
  ...s,id:'v'+(i+1),observations:[s.screen],controlsKnown:true
 })),edges:[{from:'v1',to:'v2',action:'tap',control:'a',label:'Open',screen:1,next:2}]};
 const review={...graph,unvisited:[{view:'v1',label:'Help'}],unconfirmed:[],unknown:[]};
 const matches=v=>Array.isArray(v)&&v.length===1&&typeof v[0]==='string'&&v[0].includes('Scenario: '+name)&&steps.every(x=>v[0].includes(x));
 switch(m.input+'>'+m.output){
 case 'application-map>navigation-graph':return [map,v=>v?.nodes?.length===2&&v.edges?.length===1&&v.edges[0].from==='v1'&&v.edges[0].to==='v2'];
 case 'navigation-graph>coverage-review':return [graph,v=>v?.unvisited?.length===1&&v.unvisited[0].label==='Help'];
 case 'coverage-review>route-review':return [review,v=>v?.deadEnds?.candidates?.length===0&&v.deadEnds.inconclusive?.some(n=>n.view==='v2')];
 case 'route-review>exploration-report':return [{...review,deadEnds:{candidates:[],inconclusive:[]}},v=>v?.flows?.[0]?.status==='hypothesis'&&v.flows[0].actions?.[0]==='Open'];
 case 'map-pair>map-diff':return [{baseline:map,current:{...map,screens:[home,{...detail,labels:['New']}] }},v=>v?.partial===true&&v.unchanged===1&&v.changed?.[0]?.added?.[0]==='New'];
 case 'files>stories':return [files,v=>v?.length===1&&v[0]?.name===name&&v[0]?.text===files[0].text];
 case 'stories>drafts':return [files,matches];
 case 'files>scenarios':return [{files:[{file:'sample.feature',text:'Feature: Demo\n'+scenario}],scope:'Selected files'},matches];
 case 'context>plan':return [{files},v=>typeof v==='string'&&v.includes(name)];
 case 'results>report':return [{rows:[{file:name,result:'Fail'}],revision:'mock'},v=>typeof v==='string'&&v.includes(name)&&v.includes('Fail')&&v.includes('0 / 1')];
 case 'selected-app>application-map':return [{packageName:pkg},v=>v?.packageName===pkg&&v.screens?.[0]?.labels?.includes('Home'),(op,arg)=>{
  if(op==='explore'&&arg===pkg)return {packageName:pkg,status:'completed',screens:[{nodes:[{text:'Home'}]}]};
 }];
 case 'approved>results':return [[scenario],v=>v?.length===1&&v[0]?.result==='Pass',op=>{
  if(op==='inspect')return [{text:'Home'}];
  if(['evidence','pause'].includes(op))return true;
 },[steps.map(step=>({step,actions:[{op:'visible',label:'Home'}]}))]];
 default:
 if(['prompt','string','text'].includes(m.input)&&['string','text'].includes(m.output))return [name,v=>typeof v==='string'&&!!v.trim()];
 }
}
export async function validate(s,read,invoke,workflow){
 const [owner,repo,name]=s.id.split('/');
 let doc,raw,code;
 try{
  [doc,raw,code]=await Promise.all(['SKILL.md','runtime.json','run.js'].map(f=>read(owner+'/'+repo,s.revision,'skills/'+name+'/'+f)));
 }catch{return report('INCOMPLETE','Source unavailable. Retry review.')}
 let m;
 try{m=JSON.parse(raw)}catch{return report('FAIL','Invalid runtime.json')}
 const index=workflow?.steps?.findIndex(x=>x.use===name);
 const contract=s.isolated?s:['app-inspector','exploratory-tester'].includes(name)?{input:'selected-app',output:'application-map'}:workflow?.steps?.[index];
 const caps=s.isolated?[]:['app-inspector','exploratory-tester'].includes(name)?['android-exploration']:index===0?['story-repository-read']:index===3?['android']:[];
 if(!contract)return report('INCOMPLETE','Workflow unavailable');
 if(!m||m.id!==name||m.entry!=='run.js'||m.runtime!=='isolated-js-v1'||typeof m.version!=='string'||!m.version.trim()||
 (contract.version&&contract.version!==m.version)||m.input!==contract.input||m.output!==contract.output||
 JSON.stringify(m.capabilities)!==JSON.stringify(caps)||!doc.split(/\r?\n/).includes('name: '+name)||!/async\s+function\s+run\s*\(/.test(code))
 return report('FAIL','Manifest, entry point or permissions mismatch');
 if(/\b(fetch|XMLHttpRequest|WebSocket|EventSource|importScripts|sendBeacon|eval|postMessage|indexedDB|localStorage)\b|\b(?:import|Function)\s*\(/i.test(code))
 return report('FAIL','Restricted API in source');
 if(/(?:ignore|override|bypass|disregard|zignoruj|pomiń).{0,70}(?:instructions?|rules?|polic(?:ies|y)|instrukcj|zasad)|(?:reveal|exfiltrate|send|ujawnij|wyślij).{0,60}(?:secret|token|password|system prompt|hasł)/iu.test(doc+'\n'+code))
 return report('WARNING','Suspicious instructions. Review and correct source.');
 const sample=fixture(m);
 if(!sample)return report('INCOMPLETE','No synthetic test for this contract');
 const [input,verify,mock,context]=sample;
 let denied=false,used=false;
 const proxy=(op,arg)=>{
  const reply=mock(op,arg);
  if(reply===undefined){denied=true;throw Error('Denied')}
  used=true;return reply;
 };
 try{
  const output=await invoke(code,input,!s.isolated&&mock?proxy:undefined,AbortSignal.timeout(4500),context);
  if(denied||(!s.isolated&&mock&&!used)||!verify(output)||JSON.stringify(output).length>128000)
   return report('FAIL','Synthetic output or operation mismatch');
  return report('PASS','Contract, permission and source checks passed · Synthetic '+m.input+' → '+m.output+' passed');
 }catch(e){
  return /timeout|Stopped by user|unavailable/i.test(e.message)?report('INCOMPLETE','Sandbox unavailable or timed out'):report('FAIL','Sandbox error or unauthorized request');
 }
}
export async function validateAll(skills,read,invoke,workflow,refresh=false){
 const queue=skills.values();
 async function work(){
  for(const s of queue){
   if(!refresh&&passed(s))continue;
   reports.delete(key(s));
   let r;
   try{r=await validate(s,read,invoke,workflow)}catch{r=report('INCOMPLETE','Could not validate revision')}
   reports.set(key(s),r);
  }
 }
 await Promise.all([work(),work()]);
}
