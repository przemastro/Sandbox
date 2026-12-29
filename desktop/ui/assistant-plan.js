// Display metadata only. Catalogue presence never grants execution permission.
export const catalogue=Object.freeze({
 'app-inspector':'asqo-action-skills',
 'gherkin-to-appium':'asqo-action-skills',
 'test-plan-designer':'asqo-skills'
})
export const roadmap=[
 ['qa','QA','QA Assistant','Testy, Playwright, Appium i raporty.','Misje QA według zgód i adapterów',['app-inspector','test-plan-designer','gherkin-to-appium']],
 ['security','SA','Security Assistant','Dziennik ASQO. W planie audyt urządzeń.','Odczyt dziennika ASQO',['audit-log-review','device-baseline']],
 ['intelligence','AI','AI Radar','Badania AI, giełdy i sygnały dla Horyzontu 365.','Tylko wklejone materiały · bez sieci',['ai-research-radar','market-brief']],
 ['career','CA','Career Assistant','Oferty QA, rozwój kompetencji, CV i portfolio.','Odczyt ofert i wskazanych dokumentów',['qa-job-monitor','skill-gap-review']],
 ['builder','BA','Builder Assistant','Rozwój ASQO, Trails i Aestilibrum.','Podgląd kodu, zmiany po akceptacji',['project-review','change-proposal']],
 ['privacy','PA','Privacy Assistant','Ślad cyfrowy i przegląd dostępu aplikacji.','Odczyt ustawień, zmiany po zgodzie',['permission-review','footprint-review']],
 ['home','HA','Home Assistant','Domek, fotowoltaika, monitoring i prace sezonowe.','Odczyt pomiarów i planu prac',['energy-balance','seasonal-check']],
 ['health','HT','Health Assistant','Nawyki, ruch, odpoczynek i przypomnienia.','Wybrane wpisy i przypomnienia',['habit-review','activity-reminder']]
].map(([id,icon,name,goal,scope,skills])=>({id,icon,name,goal,scope,skills,owner:'Przemek'}))

// Private specification repositories are display-only and never auto-activated.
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
 return {repository:'przemastro/'+repo,path:'skills/'+skill+'/SKILL.md',draft:id!=='qa'&&skill!=='ai-research-radar',pilot:skill==='ai-research-radar'}
}
