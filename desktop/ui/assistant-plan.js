// Display metadata only. Catalogue presence never grants execution permission.
export const catalogue=Object.freeze({
 'app-inspector':'asqo-action-skills',
 'agent-permission-reviewer':'asqo-skills',
 'allure-report-analyzer':'asqo-skills',
 'bug-report-generator':'asqo-skills',
 'dependency-report-reviewer':'asqo-skills',
 'flaky-test-analyzer':'asqo-skills',
 'regression-suite-designer':'asqo-skills',
 'security-checklist-reviewer':'asqo-skills',
 'skill-duplicate-detector':'asqo-skills',
 'skill-gap-detector':'asqo-skills',
 'gherkin-to-playwright':'asqo-action-skills',

 'gherkin-to-appium':'asqo-action-skills',
 'test-plan-designer':'asqo-skills'
})
export const roadmap=[
 ['qa','QA','QA Assistant','Plan tests and review Playwright and Appium results.','QA missions with approved permissions and adapters',['app-inspector','test-plan-designer','gherkin-to-appium','gherkin-to-playwright','flaky-test-analyzer','allure-report-analyzer','regression-suite-designer','bug-report-generator']],
 ['security','SA','Security Assistant','Review audit events and compare device settings.','Local audit log or supplied data',['audit-log-review','device-baseline','agent-permission-reviewer','dependency-report-reviewer','security-checklist-reviewer','threat-intelligence','security-event-monitor','incident-response']],
 ['intelligence','AI','AI Radar','Track AI research and market trends for Horizon 365.','Approved sources and local material',['ai-research-radar','market-brief','ai-news-collector','research-monitor','market-monitor','signal-filter','horizon-impact']],
 ['career','CA','Career Assistant','Review QA jobs, skills, your CV and portfolio.','Job listings and selected documents',['qa-it-report','qa-job-monitor','skill-gap-review','qa-job-fetcher','cv-job-match','qa-market-trends']],
 ['builder','BA','Builder Assistant','Review projects and the skill catalogue.','Local analysis and proposals for review',['project-review','change-proposal','skill-gap-detector','skill-duplicate-detector']],
 ['privacy','PA','Privacy Assistant','Review your digital footprint and app permissions.','Read settings and suggest changes for approval',['permission-review','footprint-review','public-footprint-monitor','breach-monitor','privacy-report','footprint-cleanup']],
 ['home','HA','Home Assistant','Check solar energy use and plan cabin maintenance.','Meter readings and maintenance schedules',['energy-balance','seasonal-check','offgrid-planner','cabin-trip-brief','cabin-readings']],
 ['health','HT','Health Assistant','Set a one-time break reminder.','Only while the app is open · no history',['activity-reminder']],
 ['document','DA','Document Assistant','Fill repeated fields in text templates and flag missing values.','Local templates and approved inputs · no submission',['document-draft','document-fields']],
 ['google','GO','Google Assistant','Review personal Gmail and Google Chat drafts.','Gmail with local confirmation · Chat with manual delivery',['gmail-draft','google-chat-draft']],
 ['evaluation','AE','Agent Evaluation Assistant','Check answers, tool sequences and regressions against recorded cases.','Approved local evaluation data · no live model calls',['agent-evaluation','agent-workflow','agent-regression']],
 ['reviewer','RV','Reviewer','Summarize articles and check claims against the evidence.','Approved local articles and sources only · no live browsing',['article-review','critical-briefing']]
].map(([id,icon,name,goal,scope,skills])=>({id,icon,name,goal,scope,skills,owner:'Local user'}))

// Repository mappings alone do not authorize execution.
export const draftRepos=Object.freeze({
 security:'asqo-security-skills',
 intelligence:'asqo-ai-radar-skills',
 career:'asqo-career-skills',
 builder:'asqo-builder-skills',
 privacy:'asqo-privacy-skills',
 home:'asqo-home-skills',
 health:'asqo-health-skills',
 evaluation:'asqo-agent-evaluation-skills',
 google:'asqo-google-skills',
 document:'Sandbox',
 reviewer:'Sandbox'
})
export function skillSource(id,skill){
 const item=roadmap.find(a=>a.id===id)
 if(!item?.skills.includes(skill))return null
 const repo=catalogue[skill]??draftRepos[id]
 if(!repo)return null
 return {repository:'przemastro/'+repo,path:'skills/'+skill+'/SKILL.md',draft:false,pilot:!['app-inspector','test-plan-designer'].includes(skill)}
}
