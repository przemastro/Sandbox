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
// Expected output fingerprints for the reviewed, synthetic JSON examples only.
const pilotOutputs=Object.freeze({
  "gherkin-to-appium": "b150cd7915c6a13839619d80b0ae45d6edcc5bc586ef32d5ddad3b29a38701e1",
  "market-brief": "2ba475d4107129188aa4d5d70f5fcbe082f2c83ae648c90fb80724e2892da432",
  "change-proposal": "aea133413c83ae1aa6603e354e0f156344f869d3c596faeb38c7b67afc381518",
  "project-review": "c97690297fbe214ce867983a237f4cbd39ac081da0730e4516d5a7e3205ebd68",
  "qa-job-monitor": "b7793c1674840ca2a2a83042177b9c5eb4aaf4a06cf72d08c65089cdbf8da28e",
  "skill-gap-review": "0fd05061dccde404029c7295b0e168e7a2fe9c0da667c308e579aeadd22d3e36",
  "activity-reminder": "131eca1c251de0e3b23c694bfad3e2aceec47d92ea593d8eba05ec1c4eb21882",
  "habit-review": "7c89f15178e1c0fab5db18f2cac271a7620658e8adb769a50e447f61f45a3cd7",
  "energy-balance": "be4bc67c21aa9b42e806d4f1e12e6939cc96163d21c060e5df065660595bf3df",
  "seasonal-check": "d3f24cbc676f437e78fe778dd8e382d4ffb61d8bfee1fc2c2b75960ddf4ffbf4",
  "footprint-review": "77f38dedf2a7adb84133d51f7bdd88d62c5e5ede4d3a53adef1390a9ae45f223",
  "permission-review": "e1f2a2c6b36516c10c79bb441b96f8181a3418777d07cf9f35858ce9cd8e5acc",
  "audit-log-review": "fb02ceafe6c20901665116644d755d155e68bce1f77b49b3925cd1302f238879",
  "device-baseline": "ee31557597d808334849b01cee8e7d15de8e2de0ddc37fbfd8efd8d833b528ee"
})
function fixture(m,doc){
 if(m.input==='asqo-json'&&m.output==='text'&&m.version==='0.1.0'&&Object.hasOwn(pilotOutputs,m.id)){
  const sample=doc.match(/^```json\r?\n([\s\S]*?)\r?\n```/m)?.[1]
  if(!sample||sample.length>8192)return
  let input
  try{input=JSON.parse(sample)}catch{return}
  if(!input||typeof input!=='object'||Array.isArray(input))return
  return [input,async value=>{
   if(typeof value!=='string'||!value.trim()||value.length>60000)return false
   const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))
   return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('')===pilotOutputs[m.id]
  }]
 }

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
 const sample=fixture(m,doc);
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
  if(denied||(!s.isolated&&mock&&!used)||!(await verify(output))||JSON.stringify(output).length>128000)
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
