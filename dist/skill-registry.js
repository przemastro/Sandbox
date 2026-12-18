import {update} from './device-store.js';
import {discoverChatSkills} from './chat-skills.js';

// Reuse metadata only for identical blobs under the same runtime policy.
export async function indexSkills(source,revision,tree,workflow,read,store=update){
 const key='skill-index:v1:'+JSON.stringify([source.name,source.ref]);
 const old=await store(key,row=>row.entries).catch(()=>null);
 const builtin=new Set(['app-inspector','exploratory-tester',...(workflow?.steps||[]).map(s=>s.use)]);
 const groups=new Map(),entries={},skills=[];
 for(const file of tree.tree){
  const match=/^skills\/([\w.-]+)\/(SKILL\.md|runtime\.json|run\.js)$/.exec(file.path);
  if(!match||file.type!=='blob')continue;
  if(!groups.has(match[1]))groups.set(match[1],[]);
  groups.get(match[1]).push(file);
 }
 let reused=0;
 const queue=[...groups].filter(([,files])=>files.length===3).values();
 async function work(){
  for(const [name,files] of queue){
   const id=source.name+'/'+name;
   const fingerprint=JSON.stringify([builtin.has(name),files.map(f=>[f.path,f.sha||revision]).sort()]);
   let skill;
   if(old?.[id]?.fingerprint===fingerprint){
    skill={...old[id].skill,revision};reused++;
   }else{
    [skill]=await discoverChatSkills(source.name,revision,{tree:files},workflow,read);
   }
   if(skill){entries[id]={fingerprint,skill};skills.push(skill)}
  }
 }
 await Promise.all(Array.from({length:6},work));
 const persisted=await store(key,row=>{row.entries=entries;return true}).catch(()=>false);
 return {skills:skills.sort((a,b)=>a.id.localeCompare(b.id)),reused,persisted};
}

const words=text=>new Set(String(text).toLowerCase().match(/[\p{L}\d]+/gu)?.filter(w=>w.length>1));
export function shortlist(all,prompt,limit=16,maxChars=32000){
 const query=words(prompt);
 for(const w of [...query]){
  if(/^przetest|^testuj/.test(w))query.add('test');
  if(/^historyj/.test(w)){query.add('story');query.add('stories')}
  if(/^android/.test(w))query.add('android');
  if(/^scenariusz/.test(w))query.add('gherkin');
 }
 const named=new Map(),ranked=[];
 for(const s of all){
  const name=s.id.split('/').pop();
  if(!named.has(name))named.set(name,[]);
  named.get(name).push(s);
  const title=words(name),desc=words(s.description),types=words([s.input,s.output]);
  let score=prompt.toLowerCase().includes(s.id.toLowerCase())?10000:0;
  if(name.length>2&&prompt.toLowerCase().includes(name.toLowerCase()))score+=100;
  for(const w of query)score+=title.has(w)?12:types.has(w)?5:desc.has(w)?2:0;
  ranked.push({s,score});
 }
 ranked.sort((a,b)=>b.score-a.score||Number(!!a.s.isolated)-Number(!!b.s.isolated)||a.s.id.localeCompare(b.s.id));
 const chosen=new Set();
 let size=2;
 for(const {s,score} of ranked){
  if(chosen.size>=limit)break;
  if(chosen.has(s))continue;
  const batch=new Set(),pending=new Set();
  function include(item){
   if(chosen.has(item)||batch.has(item))return true;
   if(pending.has(item)||pending.size+batch.size+chosen.size>=limit)return false;
   pending.add(item);
   if(!Array.isArray(item.requiresSkills??[]))return false;
   for(const dep of item.requiresSkills??[]){
    const matches=(named.get(dep?.id)||[]).filter(x=>(!dep.repo||x.id===dep.repo+'/'+dep.id)&&(!dep.version||x.version===dep.version));
    if(matches.length!==1||!include(matches[0]))return false;
   }
   pending.delete(item);batch.add(item);return true;
  }
  if(!include(s)){
   if(score>=100)throw Error('Check dependencies or specify a unique repository for '+s.id);
   continue;
  }
  const cost=[...batch].reduce((n,x)=>n+JSON.stringify(x).length+1,0);
  if(size+cost>maxChars){
   if(score>=100)throw Error('Selected skill exceeds catalogue budget: '+s.id);
   continue;
  }
  size+=cost;for(const x of batch)chosen.add(x);
 }
 return [...chosen];
}
