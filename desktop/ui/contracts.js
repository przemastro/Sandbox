// Dependencies are required predecessors, never permission to execute extra code.
export function dependencies(skill,prior){
 const deps=skill.requiresSkills??[];
 if(!Array.isArray(deps))return ['Invalid requiresSkills list'];
 const errors=[];
 for(const d of deps){
  if(!d||typeof d.id!=='string'||!d.id.trim()||Object.keys(d).some(k=>!['id','repo','version'].includes(k))||
    [d.repo,d.version].some(v=>v!==undefined&&(typeof v!=='string'||!v.trim()))){
   errors.push('Invalid dependency declaration');continue;
  }
  const matches=prior.filter(m=>(m.id||m.name)===d.id&&(!d.repo||m.repo===d.repo));
  if(!matches.length)errors.push('Add '+(d.repo?d.repo+'/':'')+d.id+(d.version?' v'+d.version:'')+' before this step');
  else if(new Set(matches.map(m=>m.repo)).size>1)errors.push('Specify repo for '+d.id);
  else if(d.version&&matches.at(-1).version!==d.version)errors.push(d.id+' requires v'+d.version+', found '+matches.at(-1).version);
 }
 return errors;
}
export function preflight(blocks,catalog,{android=false,scenarioType,start=0}={}){
 let type;
 const errors=[],prior=[],devices=[];
 for(const [i,b] of blocks.entries()){
  const issue=msg=>errors.push((i+1)+' · '+b.key+' · '+msg);
  if(['gherkin','json'].includes(b.key)){type='@'+b.key;continue}
  if(b.key==='gate'){
   if(!type)issue('Approval needs a preceding step');
   if(b.input&&b.input!==type)issue('Expected '+b.input+', received '+type);
   type=b.output||type;continue;
  }
  const m=catalog.get(b.key);
  if(!m){issue('Skill unavailable');type=undefined;continue}
  if(![m.version,m.input,m.output].every(v=>typeof v==='string'&&v.trim()))issue('Missing version or data type');
  if(b.revision&&b.revision!==m.sha)issue('Revision changed. Reload workflow');
  if(b.version&&b.version!==m.version)issue('Requires v'+b.version+', found '+m.version);
  if(m.missingFiles?.length)issue('Missing '+m.missingFiles.join(', '));
  dependencies(m,prior).forEach(issue);
  const cap=JSON.stringify(m.capabilities);
  if(!['[]','["android"]','["android-exploration"]'].includes(cap))issue('Unsupported permissions');
  if(cap!=='[]'&&i>=start){
   devices.push(i+1);
   if(!android)issue('Connect Android adapter and select a target');
  }
  if(cap!=='["android-exploration"]'){
   const compatible=type==='@gherkin'?(cap==='["android"]'||m.input===scenarioType||/gherkin|scenario/i.test(m.input)):type==='@json'||type===m.input;
   if(!compatible)issue('Expected '+m.input+', received '+(type||'no input'));
  }
  prior.push(m);type=m.output;
 }
 return {errors,devices};
}
export function alternative(original,doc){
 const a=original?.steps,b=doc?.steps;
 if(!Array.isArray(a)||!Array.isArray(b)||!a?.length||!b?.length||a[0]?.input!==b[0]?.input||a.at(-1)?.output!==b.at(-1)?.output)return false;
 const gates=steps=>steps.filter(s=>s.use==='orchestrator.approval-gate').map(s=>[s.input,s.output]);
 return JSON.stringify(gates(a))===JSON.stringify(gates(b));
}
