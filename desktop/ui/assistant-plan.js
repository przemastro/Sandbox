// Display metadata only. Catalogue presence never grants execution permission.
export const catalogue=Object.freeze({
 'app-inspector':'asqo-action-skills',
 'gherkin-to-appium':'asqo-action-skills',
 'test-plan-designer':'asqo-skills'
})
export const roadmap=[
 ['qa','QA','QA Assistant','Plan tests and review Playwright and Appium results.','QA missions with approved permissions and adapters',['app-inspector','test-plan-designer','gherkin-to-appium']],
 ['security','SA','Security Assistant','Review audit events and compare device settings.','Local audit log or supplied data',['audit-log-review','device-baseline']],
 ['intelligence','AI','AI Radar','Track AI research and market trends for Horizon 365.','Pasted material only · offline',['ai-research-radar','market-brief']],
 ['career','CA','Career Assistant','Review QA jobs, skills, your CV and portfolio.','Job listings and selected documents',['qa-job-monitor','skill-gap-review']],
 ['builder','BA','Builder Assistant','Review changes to ASQO, Trails and Aestilibrum.','Code review and proposed changes',['project-review','change-proposal']],
 ['privacy','PA','Privacy Assistant','Review your digital footprint and app permissions.','Read settings and suggest changes for approval',['permission-review','footprint-review']],
 ['home','HA','Home Assistant','Check solar energy use and plan cabin maintenance.','Meter readings and maintenance schedules',['energy-balance','seasonal-check']],
 ['health','HT','Health Assistant','Review habits and plan activity reminders.','Selected entries and reminders',['habit-review','activity-reminder']]
].map(([id,icon,name,goal,scope,skills])=>({id,icon,name,goal,scope,skills,owner:'Local user'}))

// Repository mappings alone do not authorize execution.
export const draftRepos=Object.freeze({
 security:'asqo-security-skills',
 intelligence:'asqo-ai-radar-skills',
 career:'asqo-career-skills',
 builder:'asqo-builder-skills',
 privacy:'asqo-privacy-skills',
 home:'asqo-home-skills',
 health:'asqo-health-skills'
})
export function skillSource(id,skill){
 const item=roadmap.find(a=>a.id===id)
 if(!item?.skills.includes(skill))return null
 const repo=id==='qa'?catalogue[skill]:draftRepos[id]
 if(!repo)return null
 return {repository:'przemastro/'+repo,path:'skills/'+skill+'/SKILL.md',draft:false,pilot:!['app-inspector','test-plan-designer'].includes(skill)}
}
