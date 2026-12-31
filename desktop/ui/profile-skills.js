import {pinFor,pins,matchesDigest} from './skill-pins.js'
import {skillSource} from './assistant-plan.js'
import {sourceGithubToken} from './source-config.js'
import {githubRequest} from './network-policy.js'
import {invoke} from './runtime.js'
import {requireRunning} from './safety-stop.js'
import {validateAll,passed,label} from './skill-validator.js'
import {sourceAllowed} from './source-gate.js'
import {check} from './quarantine.js'

export const titles={
 'google-chat-draft':'Prepare a Google Chat message for manual delivery',
 'gmail-draft':'Prepare one plain text Gmail message for local review',
 'agent-regression':'Find answer regressions and compare p95 latency against a baseline',
 'agent-workflow':'Compare observed tool calls with the required sequence',
 'agent-evaluation':'Check answers against reference text and count empty responses',
 'qa-it-report':'Compare IT and QA counters, shares and trends on Just Join IT',
 'document-fields':'List unique template fields',
 'document-draft':'Fill a template and flag missing values',
 'article-review':'Review an article, its claims, methods and supporting evidence',
 'critical-briefing':'Compare articles and trace shared sources for a critical briefing',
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
 const {revision,blobs,digest}=pinFor(name)
 const sources=await Promise.all(filenames.map(async (file,i)=>{
  if(!files)return download(ref.repository,blobs[i],signal)
  const item=files.find(f=>f.name===file)
  if(!item||item.size>150000)throw Error('Select SKILL.md, runtime.json and run.js together.')
  return item.text()
 }))
 guard(signal,enabled)
 if(!await matchesDigest(sources,digest))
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
 await validateAll([skill],read,(src,data,device,timeout)=>execute(src,data,undefined,AbortSignal.any([signal,timeout])))
 guard(signal,enabled)
 if(!passed(skill))throw Error(label(skill))
 const example=name==='test-plan-designer'?{files:[{name:'Login',text:'A user can sign in.'}]}:JSON.parse(doc.match(/^```json\r?\n([\s\S]*?)\r?\n```/m)[1])
 return {skill,example,review:sources.join('\n\n'),async run(data,abort){
  guard(abort,enabled)
  if(!sourceAllowed(id,name,skill))throw Error('Source unavailable')
  check([skill])
  const result=await execute(code,data,undefined,abort)
  guard(abort,enabled)
  if(!sourceAllowed(id,name,skill))throw Error('Source unavailable')
  check([skill])
  const text=output==='text'?result:JSON.stringify(result,null,2)
   if(typeof text!=='string'||!text.trim()||text.length>128000)throw Error('Invalid result format.')
   return text
 }}
}
