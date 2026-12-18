// Device actions remain under the dedicated adapters and their approval gates.
export async function discoverChatSkills(repo,revision,tree,workflow,read){
 const builtins=new Set(['app-inspector','exploratory-tester',...(workflow?.steps||[]).map(s=>s.use)]);
 const paths=new Set(tree.tree.filter(e=>e.type==='blob').map(e=>e.path));
 const entries=await Promise.allSettled([...paths].filter(p=>/^skills\/[\w.-]+\/SKILL\.md$/.test(p)).map(async path=>{
  const name=path.split('/')[1],base='skills/'+name+'/',id=repo+'/'+name;
  if(!paths.has(base+'runtime.json')||!paths.has(base+'run.js'))return;
  const text=await read(repo,revision,path);
  const description=text.slice(0,1200);
  if(builtins.has(name))return {id,revision,description};
  const m=JSON.parse(await read(repo,revision,base+'runtime.json'));
  if(m.id!==name||m.runtime!=='isolated-js-v1'||m.entry!=='run.js'||!Array.isArray(m.capabilities)||m.capabilities.length||
    ![m.input,m.output,m.version].every(v=>typeof v==='string'&&v.trim())||
    !text.split(/\r?\n/).includes('name: '+name))return;
  return {id,revision,description,...(m.requiresSkills===undefined?{}:{requiresSkills:m.requiresSkills}),isolated:true,input:m.input,output:m.output,version:m.version};
 }));
 return entries.flatMap(r=>r.status==='fulfilled'&&r.value?[r.value]:[]);
}
export function validateChatChain(steps){
 if(!steps.length)throw Error('Empty plan.');
 let previous;
 for(const step of steps){
  if(step.isolated&&previous&&previous.output!==step.input)throw Error(step.skill.name+' needs '+step.input+', received '+previous.output);
  if(previous?.isolated&&!step.isolated)throw Error('A custom skill cannot trigger a privileged adapter. Start a separate mission.');
  previous=step;
 }
}
export function initialInput(type,plan,manual){
 if(['prompt','text','string'].includes(type))return plan.prompt;
 if(type==='stories'&&plan.stories.length)return plan.stories;
 if(['gherkin','scenarios'].includes(type)&&plan.featureRows.length)return plan.featureRows.map(r=>r.lines.join('\n'));
 if(type==='none')return null;
 if(!manual?.trim())throw Error('Enter JSON input for '+type);
 return JSON.parse(manual);
}
export async function executeIsolated(step,value,signal,invoke,context){
 const result=await invoke(step.code,value,undefined,signal,context);
 const text=JSON.stringify(result,null,2);
 if(text===undefined||text.length>128000)throw Error('Expected JSON output up to 128,000 characters.');
 return {value:JSON.parse(text),text:typeof result==='string'?result:text};
}
