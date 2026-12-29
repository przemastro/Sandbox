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
  "audit-log-review": "19748145f3986c31fd796c282e30573d6ad615fd83270cff6d57c847026b4f49",
  "device-baseline": "f284167bd25e3bd25022fd3be146c6b465fce722900277d0e1b7ac27d85b8474",
  "market-brief": "3344e6122b46d55aaa80c5886c62c392ee3610bfad6cfd483e322b9662b83ea8",
  "qa-job-monitor": "6ac03a5fe3ff5a8a7c966f242cb2f3391c36fc11f9d7fdffc5938f9c081bc9a0",
  "skill-gap-review": "3287f82061d276eacbe677b4a640980e850895b8274e78feaffb6ac35e9f5526",
  "project-review": "7fb57b34960a264aa4371597f2713f1887a8fe65b7324f6a6366634591e0b93d",
  "change-proposal": "e356e3b65f69c7f56c5c67509043ddb67888567645dfcf875cfcc4ca84924a50",
  "permission-review": "bd4d2f1a280221dd869ec7db8fb930931b5f2701cf86cf9a427c322f94d07a1a",
  "footprint-review": "7447d46255103745b7b4d0975d340ec2f3f764c8b9ba685db8ed22e6c75b39d1",
  "energy-balance": "601c7cb26639a905e71a95862dc7645944efb0da8ab35f82ed1f999fbfb6ac34",
  "seasonal-check": "0327abc5ae723321bf212636653db0e63668a8d91862280ed7ea475ade37d7d5",
  "habit-review": "62849f0a4739263d9bea7e13adf28735cd6fb9ab4e7a4f3a450fc2c59614f241",
  "activity-reminder": "e8a85beb99b2c9e502b6123ae397b7df7e5f21122501b8b8c31aa4addbb86247"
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
  return [[{date:'2026-01-02',url:'https://example.org/check',kind:'vendor',text:'ASQO test'}],
   value=>typeof value==='string'&&value.includes('Vendor claims')&&value.includes('ASQO test')&&value.includes('https://example.org/check')]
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
