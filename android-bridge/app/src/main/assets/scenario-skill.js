async function run(scenarios,device,plans) {
 const pause=ms=>device('pause',ms);
 const rows=[];
 for(const [index,scenario] of scenarios.entries()){
  const lines=scenario.split(/\r?\n/).map(s=>s.trim()).filter(s=>s&&!s.startsWith('#'));
  const [title,...steps]=lines;
  const plan=plans?.[index];
  if(!title.startsWith('Scenario:')||!Array.isArray(plan)||plan.length!==steps.length)
   throw Error('Plan does not cover every line of '+title);
  let assertion=false;
  for(const [i,step] of steps.entries()){
   const entry=plan[i];
   if(!/^(Given|When|Then|And|But) /.test(step)||entry.step!==step||!Array.isArray(entry.actions)||!entry.actions.length||entry.actions.length>20)
    throw Error('Invalid plan for '+step);
   if(/^Then /.test(step))assertion=true;
   else if(/^(Given|When) /.test(step))assertion=false;
   for(const {op,label} of entry.actions){
    if(!['tap','visible','absent','type','scroll','blocked'].includes(op)||typeof label!=='string'||!label.trim()||label.length>500||
       (assertion&&!['visible','absent','blocked'].includes(op)))throw Error('Invalid action for '+step);
   }
  }
  if(!steps.some(s=>s.startsWith('Then ')))throw Error('Missing assertion in '+title);
 }
 for(const [index,plan] of plans.entries()){
  let current='',observed=[],result='Pass';
  const notes=[];
  try{
   for(const entry of plan){
    current=entry.step;
    for(const {op,label} of entry.actions){
     if(op==='blocked')throw Error(label);
     if(op==='scroll'||op==='type'){
      await device(op,label);await pause(400);continue;
     }
     let matched=[];
     for(let attempt=0;attempt<5;attempt++){
      observed=await device('inspect');
      matched=observed.filter(node=>[node.text,node.description,node.viewId].includes(label));
      if(op==='absent'?matched.length===0:matched.length>0)break;
      await pause(250);
     }
     if(op==='absent'&&matched.length)throw Error('Still visible: '+label);
     if(op!=='absent'&&!matched.length)throw Error('Missing: '+label);
     if(op==='tap'){await device('tap',label);await pause(450)}
    }
    notes.push(current+' ✓');
   }
  }catch(e){
   result='Fail';notes.push(current+' — '+e.message,'Visible: '+observed.map(n=>n.text||n.description||n.viewId).filter(Boolean).join(' | ').slice(0,1200));
  }
  await device('evidence',index);
  rows.push({result,note:notes.join('\n'),at:new Date().toISOString()});
 }
 return rows;
}
