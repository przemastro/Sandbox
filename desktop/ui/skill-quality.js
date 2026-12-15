// The judge's prose is advisory. Only checks on recorded inputs can open the review gate.
const lines=text=>typeof text==='string'?text.split(/\r?\n/).map(s=>s.trim()).filter(s=>s&&!s.startsWith('#')):[];
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function inspectOutput(task,c,output){
 if(task==='prepare-gherkin'){
  const actual=lines(output);
  if(!/^Scenario: .+/.test(actual[0])||!['Given','When','Then'].every(k=>actual.some(s=>s.startsWith(k+' '))))return 'Invalid Gherkin';
  if(!same(actual,lines(c.expected)))return 'Different from reviewed scenario';
  return '';
 }
 const [name,...steps]=lines(c.input);
 if(!name?.startsWith('Scenario:')||!Array.isArray(output)||output.length!==steps.length||!steps.some(s=>s.startsWith('Then ')))return 'Incomplete plan';
 let assertion=false;
 for(const [i,s] of steps.entries()){
  const entry=output[i],actions=entry?.actions;
  if(!/^(Given|When|Then|And|But) .+/.test(s)||entry?.step!==s||!Array.isArray(actions)||!actions.length||actions.length>20)return 'Missing or changed step '+(i+1);
  if(/^Then /.test(s))assertion=true;
  if(/^(Given|When) /.test(s))assertion=false;
  for(const a of actions){
   if(!['tap','visible','absent','type','scroll'].includes(a?.op)||typeof a.label!=='string'||!a.label.trim()||a.label.length>500)return 'Blocked or invalid action at step '+(i+1);
   if(assertion&&!['visible','absent'].includes(a.op))return 'Unsafe assertion at step '+(i+1);
  }
  if(assertion&&c.reference?.[i]?.actions?.some(old=>['visible','absent'].includes(old.op)&&!actions.some(a=>a.op===old.op&&a.label===old.label)))return 'Recorded assertion removed';
 }
 return '';
}
function canonical(plan){
 return Array.isArray(plan)?plan.map(e=>[e?.step,e?.actions?.map(a=>[a.op,a.label])]):null;
}
export function qualityVerdict(e){
 const {cases,task}=e,base=e[e.baseline],candidate=e[e.candidate];
 const checks=cases.map((c,i)=>{
  const before=inspectOutput(task,c,base?.[i]),after=inspectOutput(task,c,candidate?.[i]);
  const changed=task==='execute-android'&&c.role==='control'&&!after&&(!same(canonical(c.reference),canonical(candidate[i]))||!same(canonical(base?.[i]),canonical(candidate[i])));
  const regression=!!after&&(!before||c.role==='control');
  const improved=c.role==='issue'&&!!before&&!after;
  return {run:c.run,role:c.role,before:before||'Pass',after:after||'Pass',changed,regression,improved};
 });
 const reasons=[];
 if(!Array.isArray(base)||!Array.isArray(candidate)||base.length!==cases.length||candidate.length!==cases.length)reasons.push('Incomplete replay outputs');
 if(!e.build)reasons.push('Missing application build');
 if(!e.models?.[0]||e.models[0]!==e.models[1])reasons.push('Different or unreported replay models');
 if(!cases.some(c=>c.role==='control'))reasons.push('No independent passing control');
 if(!cases.some(c=>c.role==='issue'))reasons.push('No recorded issue');
 if(checks.some(c=>c.changed))reasons.push('Passing Android control changed');
 if(checks.some(c=>c.after!=='Pass'))reasons.push('Candidate failed a check');
 if(!checks.some(c=>c.improved))reasons.push('No reproducible improvement');
 if(e.conflicts)reasons.push('Conflicting recorded results');
 const regressions=checks.filter(c=>c.regression).length;
 return {status:regressions?'Regression':reasons.length?'Inconclusive':'Ready for review',reasons,regressions,checks,
  baselinePass:checks.filter(c=>c.before==='Pass').length,candidatePass:checks.filter(c=>c.after==='Pass').length};
}
export function replayCases(entry,attempts,task){
 const {name,repo,revision}=entry.skill;
 const seen=new Map(),issues=[],controls=[];
 let conflicts=0;
 for(const a of [entry,...attempts.slice().reverse().filter(a=>a!==entry)]){
  if((a.data.project||a.repo)!==(entry.data.project||entry.repo)||a.data.target!==entry.data.target||a.data.build!==entry.data.build||(!entry.data.build&&a!==entry))continue;
  const source=a.data.skills?.[task]||a.skill;
  if(source?.revision!==revision||source.repo!==repo||source.name!==name)continue;
  for(const [i,r] of (a.data.records||[]).entries()){
   const android=task==='execute-android',input=android?r.scenario:r.story;
   if(!input?.trim()||!r.scenario||!['Pass','Fail'].includes(r.result))continue;
   if(!android&&(!r.generated||r.result!=='Pass'))continue;
   const role=(android?r.result==='Fail':r.generated!==r.scenario)?'issue':'control';
   const key=lines(input).join('\n');
   const record={run:a.data.id,input,expected:r.scenario,observed:r.note,role,reference:android?a.data.plan?.[i]:undefined};
   if(seen.has(key)){
    const old=seen.get(key);
    if(old.role!==role||old.expected!==record.expected)conflicts++;
    continue;
   }
   seen.set(key,record);(role==='issue'?issues:controls).push(record);
  }
 }
 return {cases:[...issues.slice(0,3),...controls.slice(0,3)],conflicts};
}
export function compareRevisions(entry,attempts){
 const skill=entry.skill;
 if(!skill||!entry.data.build)return null;
 const matches=a=>a.skill?.repo===skill.repo&&a.skill.name===skill.name&&a.data.target===entry.data.target&&a.data.build===entry.data.build&&(a.data.project||a.repo)===(entry.data.project||entry.repo);
 const previous=attempts.slice(0,attempts.indexOf(entry)).reverse().find(a=>matches(a)&&a.skill.revision!==skill.revision);
 if(!previous)return null;
 const collect=revision=>{
  const results=new Map();
  for(const a of attempts.slice(0,attempts.indexOf(entry)+1)){
   if(!matches(a)||a.skill.revision!==revision)continue;
   for(const r of a.data.records||[]){
    if(!['Pass','Fail'].includes(r.result)||!r.scenario)continue;
    const k=lines(r.scenario).join('\n'),old=results.get(k);
    results.set(k,old&&old!==r.result?'Mixed':r.result);
   }
  }
  return results;
 };
 const before=collect(previous.skill.revision),after=collect(skill.revision);
 const shared=[...after].filter(([key])=>before.has(key)).map(([scenario,result])=>({scenario,before:before.get(scenario),after:result}));
 return {previous:previous.skill.revision,current:skill.revision,shared,regressions:shared.filter(r=>r.before==='Pass'&&r.after==='Fail').length,improved:shared.filter(r=>r.before==='Fail'&&r.after==='Pass').length,mixed:shared.filter(r=>[r.before,r.after].includes('Mixed')).length};
}
