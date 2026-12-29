import {deviceRequest} from './device-ai.js';
import {costPanel} from './cost-preview.js';

export function quickCheck(story,scenario){
 const lines=scenario.split(/\r?\n/).map(s=>s.trim());
 const body=lines.filter(s=>/^(Given|When|Then|But|And)\s/.test(s)).join(' ');
 const numbers=s=>s.match(/[-+]?\d+(?:[.,]\d+)?%?/g)?.map(n=>n.replace(',','.'))||[];
 const found=new Set(numbers(body));
 const missing=[...new Set(numbers(story.replace(/^\s*(?:AC[- ]?)?\d+[.):]\s+/gim,'')))].filter(n=>!found.has(n));
 const labels=[...story.matchAll(/["„“«`]([^"”“»`\n]{1,90})["”“»`]/g)].map(m=>m[1]).filter(x=>!body.includes(x));
 const warnings=[];
 if(missing.length)warnings.push('Check missing values · '+missing.join(', '));
 if(labels.length)warnings.push('Check missing labels · '+[...new Set(labels)].join(', '));
 if(!lines.some(s=>/^Then\s+\S/.test(s)))warnings.push('Missing Then assertion');
 else if(lines.some(s=>/^Then\s+(?:it works|success|ok|działa|sukces)[.!]?$/i.test(s)))warnings.push('Vague expected result');
 return warnings;
}
const instructions='Compare the expected behavior with actual assertions. Check each acceptance criterion and explain any omissions or contradictions.';
const records=rows=>rows.map(r=>JSON.stringify({story:r.text,scenario:r.scenario}));
export async function assess(rows,events,phone,signal,id){
 const calls=[];let completed=false;
 try{
  const result=await phone.decision('semantic-review',{instructions},records(rows),calls,signal,id);
  if(!Array.isArray(result.checks))throw Error('Missing review results.');
  completed=true;rows.forEach((row,i)=>row.assessment={scenario:row.scenario,checks:result.checks.filter(c=>c.index===i)});
 }finally{
  for(const call of calls)events.push({...call,name:'Acceptance criteria review',state:completed?'Reviewed':'Unconfirmed',time:new Date().toLocaleTimeString('en-GB')});
 }
}
export function qualityPanel(area,rows,event,runId,task,runReview){
 const el=id=>area.querySelector('#'+id);
 function line(host,text,tag='p'){
  const node=document.createElement(tag);node.textContent=text;host.append(node);return node;
 }
 function update(i){
  const r=rows[i],host=el('criteria-'+i);
  host.replaceChildren();
  const warnings=quickCheck(r.text,r.scenario);
  line(host,warnings.length?'Local checks · '+warnings.join(' / '):'Local checks · no obvious value, label or assertion gaps. Verify meaning separately.','small');
  if(!r.assessment)return;
  if(r.assessment.scenario!==r.scenario){line(host,'Edited since AI review · previous findings no longer apply.');return}
  const checks=r.assessment.checks;
  line(host,'AI review · '+checks.filter(c=>c.verdict==='covered').length+' of '+checks.length+' identified criteria matched','strong');
  for(const c of checks){
   const item=document.createElement('details');item.open=c.verdict!=='covered';
   line(item,c.verdict.toUpperCase()+' · '+c.criterion,'summary');
   if(c.evidence)line(item,c.evidence,'pre');
   line(item,c.reason);host.append(item);
  }
 }
 const panel=el('quality-actions');
 line(panel,'Acceptance criteria','strong');
 line(panel,'Optional AI review sends the stories and current drafts to the selected model. Check its findings before approval.','small');
 const estimate=document.createElement('div');panel.append(estimate);
 function preview(){costPanel(estimate,[{task:'semantic-review',skill:{instructions},records:records(rows)}],runId,'Optional review only')}
 function button(label,fn){
  const b=line(panel,label,'button');b.type='button';b.className='secondary';b.onclick=fn;
 }
 button('Review with AI · paid',()=>{if(confirm('Run a paid AI review of the current drafts? Resilient mode may add one fallback.'))task('Reviewing acceptance criteria',runReview)});
 if(event?.reviewId){
  line(panel,'Rate the original drafts as a set. Only your rating affects their quality score. Approval is separate.','small');
  const originals=document.createElement('details');line(originals,'Original model output','summary');
  for(const text of event.originals)line(originals,text,'pre');
  panel.append(originals);
  if(typeof event.accepted==='boolean')line(panel,event.accepted?'Rated · meets criteria':'Rated · needs correction');
  else for(const accepted of [true,false]){
   const label=accepted?'Meets criteria':'Needs correction';
   button(label,()=>{
    if(!confirm('Save final rating for the original model output? '+label))return;
    task('Saving quality rating',async signal=>{
     const response=await deviceRequest('/api/quality-feedback',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:event.reviewId,accepted}),signal});
     const data=await response.json();if(!response.ok)throw Error(data.error||'Rating unavailable.');
     event.accepted=data.accepted;
    });
   });
  }
 }
 rows.forEach((_,i)=>update(i));preview();
 return i=>{update(i);preview()};
}
