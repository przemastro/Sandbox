import {lessonPath} from './lesson-policy.js';
// Select excerpts within the serialized mission budget. Never modify catalogue or inventory.
export async function qaContext(base,sources,read){
 const audit=[], excerpts=[];
 const terms=[...new Set(base.prompt.toLowerCase().match(/[\p{L}\p{N}_-]{3,}/gu)||[])].slice(0,40);
 const pack=()=>JSON.stringify({...base,qaKnowledge:excerpts});
 const docs=sources.filter(s=>['knowledge','both'].includes(s.kind));
 const loaded=await Promise.allSettled(docs.map(async s=>{
  if(lessonPath(s.path))throw Error('Use lesson review.');
  const sha=await read(s.name,s.ref);
  const text=await read(s.name,sha,s.path);
  if(!text.trim()||text.length>262144)throw Error('invalid size');
  return {sha,text};
 }));
 let remaining=6000;
 loaded.forEach((result,i)=>{
  const {name,path}=docs[i],item={repo:name,path,status:'unavailable'};
  audit.push(item);
  if(result.status!=='fulfilled')return;
  const {sha,text}=result.value;
  item.revision=sha;
  const limit=Math.min(2000,Math.floor(remaining/(loaded.length-i)));
  let start=0,best=0;
  for(let offset=0;offset<text.length;offset+=500){
   const part=text.slice(offset,offset+500).toLowerCase();
   const score=terms.filter(t=>part.includes(t)).length;
   if(score>best){best=score;start=Math.max(0,offset-100)}
  }
  start=Math.min(start,Math.max(0,text.length-limit));
  let fragment=text.slice(start,start+limit);
  while(fragment){
   excerpts.push({repo:name,path,revision:sha,start,text:fragment});
   if(pack().length<=96000){
    item.status=fragment.length===text.length?'full':'excerpt';
    item.start=start;item.characters=fragment.length;remaining-=fragment.length;return;
   }
   excerpts.pop();fragment=fragment.slice(0,Math.floor(fragment.length/2));
  }
  item.status='skipped (limit)';
 });
 return {record:excerpts.length?pack():JSON.stringify(base),audit};
}
