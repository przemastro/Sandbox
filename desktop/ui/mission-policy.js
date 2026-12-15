import {inspectOutput} from './skill-quality.js';

// Supplemental label filter. A UI label cannot prove what a control does.
export function restricted(label){
 const text=String(label||'').normalize('NFKD').replace(/[\p{M}\p{Cf}]/gu,'').toLowerCase().replace(/ł/g,'l');
 return /(?:^|[^a-z])(?:delete|remove|erase|wipe|reset|uninstall|pay|buy|purchase|transfer|send|publish|allow|grant|usun|skasuj|wyczysc|zresetuj|odinstaluj|zaplac|kup|przelej|wyslij|opublikuj|zezwol|przyznaj)(?![a-z])/.test(text);
}
export function authorizeSuite(scenarios,plans){
 if(!Array.isArray(scenarios)||!scenarios.length||!Array.isArray(plans)||plans.length!==scenarios.length)
  throw Error('Mission policy: suite size mismatch.');
 let count=0;
 if(scenarios.length>30)throw Error('Mission policy: maximum 30 scenarios per suite.');
 const bound=scenarios.map((input,i)=>{
  if(typeof input!=='string'||input.length>32768)throw Error('Mission policy: maximum 32768 characters per scenario.');
  const issue=inspectOutput('android',{input},plans[i]);
  if(issue)throw Error('Mission policy: scenario '+(i+1)+' · '+issue);
  return plans[i].map(({step,actions})=>({step,actions:actions.map(({op,label})=>{
   if(++count>100)throw Error('Mission policy: maximum 100 actions per suite.');
   if(op==='tap'&&restricted(label))throw Error('Mission policy: sensitive action blocked.');
   if(op==='scroll'&&!['up','down'].includes(label))throw Error('Mission policy: invalid scroll direction.');
   return {op,label};
  })}));
 });
 if(JSON.stringify(bound).length>262144)throw Error('Mission policy: plan exceeds 262144 characters.');
 return bound;
}
