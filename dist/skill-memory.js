import {read,skillTree} from './runtime.js';
import {projectRepository} from './source-config.js';

export function previousRuns(storage,target,build,repo,current){
 if(!target||!build||!repo)return [];
 const rows=[];
 for(let i=0;i<storage.length;i++){
  const key=storage.key(i);
  if(!key?.startsWith('qa-run-history:')||key==='qa-run-history:'+current)continue;
  try{
   const r=JSON.parse(storage.getItem(key)),c=r.context;
   if(c.target!==target||c.build!==build||(c.project||c.applicationRepository)!==repo)continue;
   if(!['Completed','Failed','Pass','Fail'].includes(r.status))continue;
   const evidence=Array.isArray(c.evidence)?c.evidence:[],results=evidence.map(e=>e.result);
   rows.push({time:r.start,flow:String(r.name).slice(0,80),status:r.status,pass:results.filter(x=>x==='Pass').length,fail:results.filter(x=>x==='Fail').length,
    failures:evidence.filter(e=>e.result==='Fail').slice(0,2).map(e=>String(e.scenario||'').split('\n')[0].slice(0,120))});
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
 let unavailable=false;
 try{
  const entries=tree??(await skillTree({name:repo,ref:revision})).tree.tree;
  const paths=entries.filter(e=>e.type==='blob'&&e.path.startsWith(base)&&/^[\w.-]+\.md$/.test(e.path.slice(base.length))).map(e=>e.path).sort().reverse().slice(0,6);
  const loaded=await Promise.allSettled(paths.map(async path=>({path,text:(await readFile(repo,revision,path)).trim().slice(0,600)})));
  unavailable=loaded.some(r=>r.status==='rejected');
  lessons.push(...loaded.flatMap(r=>r.status==='fulfilled'&&r.value.text?[r.value]:[]).sort((a,b)=>rank(b.text)-rank(a.text)).slice(0,2));
 }catch{unavailable=true}
 const context={skill:name,repo,revision,documents,lessons,runs:runs.slice(0,3)};
 for(const list of [context.runs,documents,lessons])while(list.length&&JSON.stringify(context).length>6000)list.pop();
 const audit={documents:documents.map(({text,...ref})=>ref),lessons:lessons.map(l=>l.path),runs:context.runs.length,unavailable};
 return {context,audit,label:'QA · '+documents.length+' docs · '+lessons.length+' lessons · '+context.runs.length+' runs'+(unavailable?' · lessons incomplete':'')};
}

export async function localMemory(skill,docs,target,current,query){
 let runs=[];
 try{runs=previousRuns(localStorage,target,sessionStorage.getItem('qa-installed-build:'+target),projectRepository(document.getElementById('app-url').value),current)}catch{}
 return memoryFor(skill,{docs,runs,query});
}
