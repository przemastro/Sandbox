// Device-local planning consent. Execution still requires a separate approval.
const key='qa.mission-chat.trust.v1';
export function identity(skill){
 return JSON.stringify([skill.id,skill.revision,skill.version??null,!!skill.isolated]);
}
export function approvals(){
 const rows=JSON.parse(localStorage.getItem(key)||'[]');
 if(!Array.isArray(rows))throw Error('Reset skill approvals to continue.');
 return new Set(rows);
}
export function grant(skills){
 const ids=new Set(skills.map(s=>s.id));
 const saved=[...approvals()].filter(row=>!ids.has(JSON.parse(row)[0]));
 localStorage.setItem(key,JSON.stringify([...new Set([...saved,...skills.map(identity)])]));
}
export function pending(skills){
 const saved=approvals();
 return skills.filter(s=>!saved.has(identity(s)));
}
export function reset(){localStorage.removeItem(key)}
export function review(area,skills,done){
 const make=(tag,text)=>{const node=document.createElement(tag);node.textContent=text;return node};
 const header=make('strong','Review skills before planning');
 const note=make('p','Allow these descriptions to be shared with the planning model on this browser. A new repository commit requires review again. Execution is approved separately.');
 const list=make('div','');
 list.style.overflowWrap='anywhere';
 for(const s of skills){
  const row=make('details','');
  row.append(make('summary',s.id+' · '+(s.version||'workflow')+' · '+s.revision.slice(0,10)),
   make('p',s.isolated?'Isolated skill':'Workflow adapter'),make('p',s.description));
  const link=make('a','Inspect source at this commit');
  link.href='https://github.com/'+s.id.split('/').slice(0,2).join('/')+'/tree/'+s.revision+'/skills/'+s.id.split('/').pop();
  link.target='_blank';link.rel='noopener noreferrer';row.append(link);list.append(row);
 }
 const allow=make('button','Allow listed revisions'),cancel=make('button','Cancel');
 allow.type=cancel.type='button';allow.className='primary';cancel.className='secondary';
 allow.onclick=()=>done(true);cancel.onclick=()=>done(false);
 const actions=make('div','');actions.className='review-actions';actions.append(allow,cancel);
 area.replaceChildren(header,note,list,actions);
}
