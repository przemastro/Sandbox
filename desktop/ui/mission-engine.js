// Fixed approved plan. Resume only at an existing step, never replay a side effect.
export function* missionSteps(plan,signal,start=0){
 if(!Array.isArray(plan)||!plan.length||!Number.isInteger(start)||start<0||start>=plan.length)throw Error('Missing mission steps or invalid checkpoint.');
 const approved=plan.slice();
 for(let i=start;i<approved.length;i++){
  signal.throwIfAborted();
  if(plan.length!==approved.length||plan[i]!==approved[i])throw Error('Mission changed. Review the plan again.');
  yield [i,approved[i]];
 }
}
export function completion(states,expected=states.length){
 if(states.includes('Failed'))return 'Failed';
 if(states.includes('Stopped'))return 'Stopped';
 if(states.includes('Blocked'))return 'Blocked';
 return expected>0&&states.length===expected&&Array.from(states).every(s=>s==='Done')?'Completed':'Inconclusive';
}
export function suiteVerdict(rows,expected=rows?.length){
 return completion((rows||[]).map(r=>r?.result==='Pass'?'Done':r?.result==='Fail'?'Failed':'Inconclusive'),expected);
}
export function suiteBatch(rows,results){
 if(!Array.isArray(results)||results.length!==rows.length||results.some(r=>!['Pass','Fail','Inconclusive'].includes(r?.result)))throw Error('Incomplete execution results.');
 return {results:results.map(({result,note},i)=>({...(rows[i].lines?{scenario:rows[i].lines.join('\n')}:{}),title:rows[i].file+' · '+rows[i].name,result,note}))};
}
export function browserCheck(view,heading,previous){
 if(!heading.trim())throw Error('Enter an expected heading.');
 const fresh=view?.id&&view.id!==previous&&Array.isArray(view.headings);
 const match=fresh&&view.headings.some(h=>h.trim().replace(/\s+/g,' ')===heading.trim().replace(/\s+/g,' '));
 return {scenario:'Visible heading · '+heading,result:!fresh?'Inconclusive':match?'Pass':'Fail',note:!fresh?'Fresh capture unavailable':match?'Heading matched':'Heading absent from the first 20 visible headings'};
}
