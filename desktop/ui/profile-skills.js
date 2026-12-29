import {pins} from './skill-pins.js'
import {skillSource} from './assistant-plan.js'
import {sourceGithubToken} from './source-config.js'
import {githubRequest} from './network-policy.js'
import {invoke} from './runtime.js'
import {requireRunning,missionController} from './safety-stop.js'
import {validateAll,passed,label} from './skill-validator.js'
import {decide,check,partition} from './quarantine.js'

export const titles={
 'test-plan-designer':'Design a test plan','gherkin-to-appium':'Gherkin → Appium',
 'audit-log-review':'Review audit events','device-baseline':'Compare device settings',
 'market-brief':'Compare weekly closing values','qa-job-monitor':'Compare QA job listings',
 'skill-gap-review':'Identify skill gaps','project-review':'Check acceptance criteria',
 'change-proposal':'Propose a change','permission-review':'Review permissions',
 'footprint-review':'Review profile visibility','energy-balance':'Calculate the energy balance',
 'seasonal-check':'Plan seasonal maintenance',
 'activity-reminder':'Find available time slots',
 'gherkin-to-playwright':'Convert Gherkin to Playwright','flaky-test-analyzer':'Find flaky tests',
 'allure-report-analyzer':'Review Allure results','regression-suite-designer':'Plan a regression suite',
 'bug-report-generator':'Draft a bug report','agent-permission-reviewer':'Review agent permissions',
 'dependency-report-reviewer':'Review dependency findings','security-checklist-reviewer':'Review the security checklist',
 'threat-intelligence':'Review threat advisories','security-event-monitor':'Review security events',
 'incident-response':'Draft an incident response plan','ai-news-collector':'Collect AI news',
 'research-monitor':'Review research updates','market-monitor':'Check market trends',
 'signal-filter':'Filter signals','horizon-impact':'Assess the impact on Horizon 365',
 'qa-job-fetcher':'Filter QA job listings','cv-job-match':'Compare a CV with job requirements',
 'qa-market-trends':'Review QA market trends','skill-gap-detector':'Find missing skills',
 'skill-duplicate-detector':'Check for duplicate skills','public-footprint-monitor':'Review public exposure',
 'breach-monitor':'Check breach reports','privacy-report':'Draft a privacy report',
 'footprint-cleanup':'Plan privacy improvements','offgrid-planner':'Compare off-grid energy plans',
 'cabin-trip-brief':'Plan a cabin visit','cabin-readings':'Review cabin readings'
}
const filenames=['SKILL.md','runtime.json','run.js']
const guard=(signal,enabled)=>{
 signal.throwIfAborted()
 requireRunning()
 if(!enabled())throw Error('The profile is disabled.')
}
async function download(repo,hash,signal){
 if(!globalThis.desktopHost?.connected)throw Error('Switch to Connected mode or choose local files.')
 const url='https://api.github.com/repos/'+repo+'/git/blobs/'+hash
 const response=await githubRequest(repo,sourceGithubToken(repo),url,{signal})
 if(!response.ok)throw Error('GitHub '+response.status+' · Check access to '+repo+' in Vault or choose local files.')
 const data=await response.json()
 if(data.encoding!=='base64'||data.sha!==hash||data.size>150000)throw Error('Invalid file from GitHub.')
 return new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(data.content),c=>c.charCodeAt(0)))
}
export async function prepareSkill(id,name,files,signal,enabled,execute=invoke){
 guard(signal,enabled)
 const ref=skillSource(id,name)
 if(!ref||!Object.hasOwn(pins,name))throw Error('Skill unavailable for this profile.')
 const {revision,blobs,digest}=pins[name]
 const sources=await Promise.all(filenames.map(async (file,i)=>{
  if(!files)return download(ref.repository,blobs[i],signal)
  const item=files.find(f=>f.name===file)
  if(!item||item.size>150000)throw Error('Select SKILL.md, runtime.json and run.js together.')
  return item.text()
 }))
 guard(signal,enabled)
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(sources)))
 if(Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')!==digest)
  throw Error('Files do not match revision '+revision.slice(0,8)+'.')
 const [doc,manifest,code]=sources
 const {version,input,output}=JSON.parse(manifest)
 const skill={id:ref.repository+'/'+name,revision,isolated:true,version,input,output}
 const read=async(repo,sha,path)=>{
  const index=filenames.findIndex(f=>path==='skills/'+name+'/'+f)
  if(repo!==ref.repository||sha!==revision||index<0)throw Error('Unknown source.')
  return sources[index]
 }
 guard(signal,enabled)
 await validateAll([skill],read,(src,data,device,timeout)=>execute(src,data,undefined,AbortSignal.any([signal,timeout])),undefined,true)
 guard(signal,enabled)
 if(!passed(skill))throw Error(label(skill))
 const example=name==='test-plan-designer'?{files:[{name:'Login',text:'A user can sign in.'}]}:JSON.parse(doc.match(/^```json\r?\n([\s\S]*?)\r?\n```/m)[1])
 return {skill,example,review:sources.join('\n\n'),async run(data,abort){
  guard(abort,enabled)
  check([skill])
  const result=await execute(code,data,undefined,abort)
  guard(abort,enabled)
  check([skill])
  const text=output==='text'?result:JSON.stringify(result,null,2)
   if(typeof text!=='string'||!text.trim()||text.length>128000)throw Error('Invalid result format.')
   return text
 }}
}

export function mountSkills(card,id,enabled){
 const panel=document.createElement('fieldset')
 panel.className='am-skill'
 panel.innerHTML='<legend>Repository skill</legend><small></small><div class="am-actions"><button type="button" class="secondary">Download from GitHub</button><label>or select SKILL.md, runtime.json and run.js <input type="file" multiple></label></div><p role="status"></p><details hidden><summary>Review description and code</summary><pre></pre></details><div class="am-actions"><button type="button" hidden class="secondary">Approve revision</button><button type="button" hidden class="secondary">Insert example</button></div><label>Input (JSON)<textarea rows="7" spellcheck="false" autocomplete="off"></textarea></label>'
 card.querySelector('.am-hint').before(panel)
 const [fetchBtn,approve,example]=panel.querySelectorAll('button')
 const picker=panel.querySelector('input'),input=panel.querySelector('textarea')
 const status=panel.querySelector('[role=status]'),details=panel.querySelector('details')
 let task,ready,loading,locked=false
 const drafts=new Map(),session=new Map()
 function showDecision(){
  const approved=partition([ready.skill]).approved.length>0
  approve.hidden=false
  approve.textContent=approved?'Revoke approval':'Approve revision'
  status.textContent=approved?'Revision approved. Data is processed locally.':'Validation passed. Review the code before approving this revision.'
 }
 async function load(files){
  if(locked||loading)return
  const control=missionController()
  loading=control
  fetchBtn.disabled=picker.disabled=true
  session.delete(task)
  ready=null
  details.hidden=approve.hidden=example.hidden=true
  status.textContent='Verifying files and testing with sample data…'
  try{
   const item=await prepareSkill(id,task,files,AbortSignal.any([control.signal,AbortSignal.timeout(30000)]),enabled)
   if(loading!==control)return
   session.set(task,item)
   ready=item
   details.hidden=example.hidden=false
   details.querySelector('pre').textContent=item.review
   showDecision()
  }catch(e){if(loading===control)status.textContent=e.message}
  finally{if(loading===control){loading=null;fetchBtn.disabled=picker.disabled=false}}
 }
 fetchBtn.onclick=()=>load()
 picker.onchange=()=>{const files=Array.from(picker.files);picker.value='';if(files.length)void load(files)}
 approve.onclick=()=>{
  try{
   requireRunning()
   if(locked||!enabled()||!ready)return
   decide(ready.skill,partition([ready.skill]).approved.length?'held':'approved')
   window.dispatchEvent(new Event('skill-decisions-changed'))
   showDecision()
  }catch(e){status.textContent=e.message}
 }
 example.onclick=()=>{
  if(ready&&(!input.value.trim()||confirm('Replace the current input with the example?')))input.value=JSON.stringify(ready.example,null,2)
 }
 return {
  update(next,disabled){
   locked=disabled
   panel.disabled=disabled
   if(task!==next||disabled&&loading){
    loading?.abort();loading=null
    if(task)drafts.set(task,input.value)
    task=next
    ready=null
    panel.hidden=!Object.hasOwn(pins,task)
    if(panel.hidden)return
    input.value=drafts.get(task)||''
    fetchBtn.disabled=picker.disabled=false
    details.hidden=approve.hidden=example.hidden=true
    details.open=false
    details.querySelector('pre').textContent=''
    panel.querySelector('small').textContent=skillSource(id,task).repository+' · '+task+' @ '+pins[task].revision.slice(0,8)
    status.textContent='Load this skill once per session. The form does not send your input to GitHub.'
    if(session.has(task)){
     ready=session.get(task)
     details.hidden=example.hidden=false
     details.querySelector('pre').textContent=ready.review
     try{showDecision()}catch(e){status.textContent=e.message}
    }
   }
  },
  capture(){
   if(!ready||locked)throw Error('Load and review the skill revision first.')
   showDecision()
   if(!partition([ready.skill]).approved.length)throw Error('Approve the reviewed revision before running it.')
   if(!input.value.trim()||input.value.length>100000)throw Error('Enter JSON or insert the example.')
   const data=JSON.parse(input.value)
   if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Enter a JSON object.')
   const item=ready
   return async signal=>{
    try{return await item.run(data,signal)}
    catch(e){if(!signal.aborted)status.textContent=e.message;throw e}
   }
  }
 }
}
