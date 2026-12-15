export function workflowFiles(tree,repo,sha){
 return tree.tree.filter(e=>e.type==='blob'&&/^workflows\/(?:[\w-]+\/)*[\w.-]+\.json$/.test(e.path))
  .map(({path})=>({repo,sha,path}));
}
export function compileWorkflow(doc,source,catalog,active){
 if(!doc||typeof doc.id!=='string'||!doc.id.trim()||!Array.isArray(doc.steps)||!doc.steps.length)throw Error('Expected workflow id and steps.');
 if(source.path==='workflows/android-stories.json'&&doc.id==='android-stories'){
  if(active?.repo!==source.repo||active.sha!==source.sha||JSON.stringify(active.steps)!==JSON.stringify(doc.steps))throw Error('Open Test user stories and refresh the active workflow revision first.');
  return {stories:true,blocks:[]};
 }
 const blocks=[],ids=new Set();
 let type;
 for(const key of Object.keys(doc))if(!['id','name','version','purpose','description','steps','title'].includes(key))throw Error('Unsupported workflow field: '+key);
 for(const step of doc.steps){
  if(!step||typeof step.id!=='string'||!step.id.trim()||ids.has(step.id)||typeof step.use!=='string')throw Error('Each step needs a unique id and use.');
  ids.add(step.id);
  for(const key of Object.keys(step))if(!['id','use','title','input','output','question','repo','version'].includes(key)&&!(key==='scope'&&step.use==='feature-reader'&&step.scope==='smoke'))throw Error('Unsupported step field: '+key);
  if(![step.input,step.output].every(t=>typeof t==='string'&&t.trim()))throw Error(step.id+' needs input and output types.');
  if(type!==undefined&&type!==step.input)throw Error(step.id+' needs '+step.input+', received '+type);
  if(step.use==='orchestrator.approval-gate'){
   if(!blocks.length)throw Error('Approval needs a preceding step.');
   blocks.push({key:'gate',input:step.input,output:step.output,question:String(step.question||step.title||'Approve this result?')});
  }else{
   const matches=[...catalog.values()].filter(m=>m.id===step.use&&(!step.repo||m.repo===step.repo));
   if(matches.length!==1)throw Error(matches.length?'Specify repo for '+step.use:'Unavailable skill: '+step.use);
   const m=matches[0];
   if(step.version!==undefined&&(!step.version||typeof step.version!=='string'||step.version!==m.version))throw Error(step.use+' requires v'+step.version+', found '+m.version);
   if(m.input!==step.input||m.output!==step.output)throw Error('Contract mismatch: '+step.use);
   if(!blocks.length&&!m.capabilities.includes('android-exploration'))blocks.push({key:m.capabilities.includes('android')?'gherkin':'json'});
   blocks.push({key:m.key,revision:m.sha,version:m.version,...(step.scope?{scope:step.scope}:{})});
  }
  type=step.output;
 }
 return {blocks};
}
