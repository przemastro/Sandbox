import {read} from './runtime.js';
import {readConfig} from './source-config.js';
import {inspectLesson,reviews,decideLesson,revokeLesson} from './lesson-policy.js';

function node(tag,text,style){
 const n=document.createElement(tag);n.textContent=text;if(style)n.className=style;return n;
}
export function confirmLesson(item,local=false){
 const dialog=node('dialog','','lesson-confirm');
 const title=node('h2',local?'Approve for this browser?':'Publish this lesson?');
 const where=node('p',item.repo+' / '+item.path+'\nSkill revision · '+item.revision+'\nSHA-256 · '+item.hash);
 const note=node('p',local?'Up to the first 600 characters may be shared with the skill and model when QA knowledge is enabled.':
  item.evidence+' · Writes a new Markdown file to the default branch. Activation in a mission requires a separate local review.');
 const body=node('pre',item.body);
 const buttons=node('div','','lesson-actions');
 const cancel=node('button','Cancel','secondary'),approve=node('button',local?'Approve locally':'Publish to GitHub','primary');
 cancel.type=approve.type='button';
 cancel.onclick=()=>dialog.close('cancel');approve.onclick=()=>dialog.close('approved');
 buttons.append(cancel,approve);dialog.append(title,where,note,body,buttons);
 document.body.append(dialog);
 return new Promise(resolve=>{
  dialog.onclose=()=>{dialog.remove();resolve(dialog.returnValue==='approved')};
  dialog.showModal();cancel.focus();
 });
}
export function installLessonReview(){
 const panel=document.getElementById('lesson-review');
 const list=document.getElementById('lesson-list'),status=document.getElementById('lesson-status');
 function render(){
  list.replaceChildren();
  let rows;
  try{rows=reviews()}catch{status.textContent='Review storage unavailable. Lessons remain blocked.';return}
  status.textContent=rows.length?rows.filter(r=>r.state==='held').length+' awaiting review · '+rows.length+' recorded':'No lessons discovered. Enable QA knowledge for a mission to check its lessons.';
  for(const row of rows){
   const card=node('article','','lesson-row'),label=node('strong',row.name+' · '+row.state);
   const desc=node('small',row.repo+' @ '+row.revision.slice(0,10)+' · '+row.path);
   const actions=node('div','','lesson-actions'),info=node('p','');
   const review=node('button',row.state==='approved'?'View lesson':'Review text','secondary');
   review.type='button';actions.append(review);
   if(row.state!=='rejected'){
    const reject=node('button',row.state==='approved'?'Revoke approval':'Reject','secondary');
    reject.type='button';reject.onclick=()=>{try{revokeLesson(row)}catch{info.textContent='Could not save your decision.'}};
    actions.append(reject);
   }
   review.onclick=async()=>{
    review.disabled=true;
    try{
     if(!readConfig().some(s=>s.name===row.repo&&s.kind!=='knowledge'))throw Error('Reconnect the original skill repository to review this revision.');
     const body=await read(row.repo,row.revision,row.path);
     await inspectLesson(row,body);
     if(!reviews().some(r=>r.hash===row.hash&&r.path===row.path&&r.repo===row.repo&&r.revision===row.revision&&r.state===row.state))throw Error('Review changed. Open the latest entry.');
     if(row.state==='approved'){info.textContent=body;return}
     if(await confirmLesson({...row,body},true)){
      await decideLesson(row,body,'approved');
      status.textContent='Approved for this revision. Generate a new plan to use the lesson.';
     }
    }catch(error){info.textContent=error.message}
    finally{review.disabled=false}
   };
   card.append(label,desc,actions,info);list.append(card);
  }
 }
 panel.ontoggle=render;
 window.addEventListener('qa-lessons',render);
 window.addEventListener('storage',e=>{if(e.key==='qa-lesson-review-v1'||!e.key)render()});
 render();
}
