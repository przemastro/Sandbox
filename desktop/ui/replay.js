const builtin=new Set(['gate','json','gherkin']);
export function resolveReplay(record,latest,pinned,mode,updates,device){
 const {snapshot:s,replay}=record;
 if(!replay?.blocks?.length||!['exact','latest','selective'].includes(mode))throw Error('Missing replay configuration');
 const drift=[],catalog=new Map(latest),used=new Map();
 const blocks=replay.blocks.map((block,i)=>{
  if(builtin.has(block.key))return {...block};
  const useLatest=mode==='latest'||mode==='selective'&&updates.includes(i);
  const old=s.plan[i];
  if(old?.key!==block.key)throw Error('Plan mismatch at step '+(i+1));
  const m=useLatest?latest.get(block.key):pinned.get(block.key);
  if(!m||(!useLatest&&(m.sha!==old.revision||m.version!==old.version)))throw Error('Unavailable revision · '+block.key);
  if(used.has(block.key)&&used.get(block.key)!==m.sha)throw Error('Choose a single revision for repeated steps of '+block.key);
  used.set(block.key,m.sha);
  if(JSON.stringify(m.capabilities)!==JSON.stringify(block.capabilities))throw Error('Permissions changed · '+block.key);
  if(m.input!==block.contractIn||m.output!==block.contractOut)throw Error('Data contract changed · '+block.key);
  if(m.sha!==old.revision||m.version!==old.version)drift.push(block.key+' · '+old.version+' @ '+old.revision.slice(0,8)+' → '+m.version+' @ '+m.sha.slice(0,8));
  catalog.set(block.key,m);
  return {...block,revision:m.sha,version:m.version};
 });
 if((s.target||'')!==(device.target||'')||(s.project||'')!==(device.project||''))throw Error('Select the original project and application first.');
 if(s.build!==device.build)drift.push('Build · '+(s.build||'unknown')+' → '+(device.build||'unknown'));
 if(replay.route!==device.route)drift.push('Model routing · '+replay.route+' → '+device.route);
 if(mode==='exact'&&drift.length)throw Error('Exact replay blocked · '+drift.join(' · '));
 return {blocks,catalog,drift};
}
export function replayPanel(record){
 const panel=document.createElement('details'),title=document.createElement('summary');title.textContent='Replay mission';panel.append(title);
 panel.dataset.group='replay-'+record.key;
 const select=document.createElement('select'),choices=document.createElement('div'),action=document.createElement('button'),note=document.createElement('p');
 select.setAttribute('aria-label','Replay mode');
 for(const [key,label] of [['exact','Exact · recorded skills'],['latest','Latest · configured refs'],['selective','Selective · choose updates']])select.add(new Option(label,key));
 record.replay.blocks.forEach((b,i)=>{
  if(builtin.has(b.key))return;
  const label=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.value=i;check.style.width='auto';
  label.append(check,' Update '+(i+1)+' · '+b.key);choices.append(label);
 });
 choices.hidden=true;select.onchange=()=>{choices.hidden=select.value!=='selective';note.textContent=''};
 action.className='primary';action.textContent='Check changes';
 note.textContent='Keep the step order and approvals. Enter inputs again. No automatic execution.';
 action.onclick=()=>{
  const updates=[...choices.querySelectorAll(':checked')].map(e=>Number(e.value));
  if(select.value==='selective'&&!updates.length){note.textContent='Select a skill to update.';return}
  note.textContent='Checking revisions…';action.disabled=select.disabled=true;
  const done=msg=>{action.disabled=select.disabled=false;note.textContent=msg};
  window.dispatchEvent(new CustomEvent('qa-replay',{detail:{record,mode:select.value,updates,done}}));
 };
 panel.append(select,choices,action,note);return panel;
}

export function storyRevisions(snapshot,mode,updates,sources){
 const active=new Set(sources.filter(s=>s.kind!=='knowledge').map(s=>s.name));
 if(snapshot.plan.length!==5||!active.has(snapshot.workflow.repo))throw Error('Missing workflow source or step metadata.');
 return snapshot.plan.map((step,i)=>{
  if(i===2||mode==='latest'||mode==='selective'&&updates.includes(i))return null;
  if(!active.has(step.repo)||!/^([a-f0-9]{40})$/i.test(step.revision||''))throw Error('Missing recorded source at step '+(i+1));
  return {name:step.repo,sha:step.revision};
 });
}
