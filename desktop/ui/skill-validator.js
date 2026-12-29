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
 if(m.id==='ai-research-radar'&&m.input==='radar-sources'&&m.output==='text'){
  return [[{date:'2026-01-02',url:'https://example.org/check',kind:'vendor',text:'Test ASQO'}],
   value=>typeof value==='string'&&value.includes('Deklaracje dostawców')&&value.includes('Test ASQO')&&value.includes('https://example.org/check')]
 }
 const name='Synthetic QA',steps=['Given Home','When Home','Then Home'];
 const scenario='Scenario: '+name+'\n'+steps.join('\n');
 const files=[{file:'sample.md',text:name+'\n'+steps.join('\n'),name}];
 const pkg='qa.synthetic.demo';
 const matches=v=>Array.isArray(v)&&v.length===1&&typeof v[0]==='string'&&v[0].includes('Scenario: '+name)&&steps.every(x=>v[0].includes(x));
 switch(m.input+'>'+m.output){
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
 const contract=s.isolated?s:name==='app-inspector'?{input:'selected-app',output:'application-map'}:workflow?.steps?.[index];
 const caps=s.isolated?[]:name==='app-inspector'?['android-exploration']:index===0?['story-repository-read']:index===3?['android']:[];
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
