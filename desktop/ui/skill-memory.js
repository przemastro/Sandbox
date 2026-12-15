import {inspectLesson} from './lesson-policy.js';
import {read,skillTree} from './runtime.js';
import {projectRepository,validRepo} from './source-config.js';

const pinned=v=>typeof v==='string'&&/^[a-f0-9]{40}$/i.test(v);
const validSkill=(name,repo,rev)=>typeof name==='string'&&/^[a-z0-9_][\w.-]{0,127}$/i.test(name)&&validRepo(repo)&&pinned(rev);
export function historySummary(record,target,build,repo){
 const c=record?.context;
 if(!target||!build||!repo||c?.target!==target||c.build!==build||(c.project||c.applicationRepository)!==repo)return null;
 if(!['Completed','Failed','Pass','Fail'].includes(record.status))return null;
 const outcomes=Array.isArray(c.evidence)?c.evidence:[];
 const steps=Array.isArray(c.steps)?c.steps:[];
 return {status:record.status,pass:outcomes.filter(e=>e?.result==='Pass').length,fail:outcomes.filter(e=>e?.result==='Fail').length,
  steps:steps.filter(s=>s&&validSkill(s.name,s.repo,s.revision)).map(({name,repo,revision})=>({name,repo,revision}))};
}
export function counts({status,pass,fail}){return {status,pass,fail}}
export function previousRuns(storage,target,build,repo,current,skill){
 if(!target||!build||!repo)return [];
 const rows=[];
 for(let i=0;i<storage.length;i++){
  const key=storage.key(i);
  if(!key?.startsWith('qa-run-history:')||key==='qa-run-history:'+current)continue;
  try{
   const r=JSON.parse(storage.getItem(key)),summary=historySummary(r,target,build,repo);
   if(!summary||!summary.steps.some(s=>s.repo===skill?.repo&&s.name===(skill.name||skill.id)&&s.revision===(skill.revision||skill.sha)))continue;
   rows.push({time:Number(r.start)||0,...counts(summary),steps:summary.steps});
  }catch{}
 }
 return rows.sort((a,b)=>b.time-a.time).slice(0,3);
}

export async function memoryFor(skill,{docs=[],runs=[],query='',tree,readFile=read}={}){
 const name=skill.name||skill.id,repo=skill.repo,revision=skill.revision||skill.sha;
 const words=[...new Set((name+' '+query).toLowerCase().match(/[\p{L}\p{N}]{4,}/gu)||[])].slice(0,32);
 function rank(text){const lower=text.toLowerCase();return words.filter(w=>lower.includes(w)).length}
 const documents=docs.map(d=>{
  const parts=String(d.text).match(/[\s\S]{1,600}/g)||[];
  const text=parts.map(text=>({text,score:rank(text)})).sort((a,b)=>b.score-a.score)[0]?.text||'';
  return {repo:d.repo||d.name,path:d.path,revision:d.revision||d.sha,text};
 }).filter(d=>d.text).sort((a,b)=>rank(b.text)-rank(a.text)).slice(0,2);
 const lessons=[],base='skills/'+name+'/lessons/';
 let unavailable=false,held=0;
 try{
  if(!validSkill(name,repo,revision))throw Error("Unpinned lesson source");
  const entries=tree??(await skillTree({name:repo,ref:revision})).tree.tree;
  const paths=entries.filter(e=>e.type==='blob'&&e.path.startsWith(base)&&/^[\w.-]+\.md$/.test(e.path.slice(base.length))).map(e=>e.path).sort().reverse().slice(0,6);
  const loaded=await Promise.allSettled(paths.map(async path=>{
   const full=await readFile(repo,revision,path);
   if(!await inspectLesson({repo,name,revision,path},full)){held++;return null}
   return {path,text:full.trim().slice(0,600)};
  }));
  unavailable=loaded.some(r=>r.status==='rejected');
  lessons.push(...loaded.flatMap(r=>r.status==='fulfilled'&&r.value?.text?[r.value]:[]).sort((a,b)=>rank(b.text)-rank(a.text)).slice(0,2));
 }catch{unavailable=true}
 const matching=runs.filter(r=>Array.isArray(r?.steps)&&r.steps.some(s=>s?.repo===repo&&s.name===name&&s.revision===revision)
  &&['Completed','Failed','Pass','Fail'].includes(r.status)&&[r.pass,r.fail].every(n=>Number.isSafeInteger(n)&&n>=0));
 const context={skill:name,repo,revision,documents,lessons,runs:matching.slice(0,3).map(counts)};
 for(const list of [context.runs,documents,lessons])while(list.length&&JSON.stringify(context).length>6000)list.pop();
 const audit={documents:documents.map(({text,...ref})=>ref),lessons:lessons.map(l=>l.path),runs:context.runs.length,unavailable,held};
 return {context,audit,label:'QA · '+documents.length+' docs · '+lessons.length+' lessons · '+context.runs.length+' runs'+(held?' · '+held+' held in Maintenance':'')+(unavailable?' · some lessons blocked or unavailable':'')};
}

export async function localMemory(skill,docs,target,current,query){
 let runs=[];
 try{runs=previousRuns(localStorage,target,sessionStorage.getItem('qa-installed-build:'+target),projectRepository(document.getElementById('app-url').value),current,skill)}catch{}
 return memoryFor(skill,{docs,runs,query});
}
