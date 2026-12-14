// One unit is USD 0.0000001. Account totals include in-flight reservations.
const moneyScale=10000000;
function warsawDay(date=new Date()){
 return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Warsaw',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
}
function budgetCost(model,input,cached,output){
 const [normal,hit,completion]=model==='gpt-4.1-mini'?[4,1,16]:[20,5,80];
 return (input-cached)*normal+cached*hit+output*completion;
}
function estimateHold(body){
 const bytes=new TextEncoder().encode(JSON.stringify(body)).length;
 return budgetCost(body.model,bytes+1024,0,body.max_completion_tokens);
}
const scopes=['mission','daily','monthly'];
function readLimit(value){
 if(value===null)return null;
 if(typeof value!=='string'||!/^\d{1,6}(\.\d{1,4})?$/.test(value))throw Error('Invalid USD amount');
 return Math.round(Number(value)*moneyScale);
}
function usageSQL(alias){
 const columns=['mission=?2','day=?3','day>=?4 AND day<?5'];
 return columns.map((test,i)=>'(SELECT COALESCE(SUM(amount),0) FROM qa_usage WHERE owner=?1 AND '+test+') AS '+alias+i).join(',');
}
function budgetParams(owner,mission,day){
 return [owner,mission,day,day.slice(0,7)+'-01',day.slice(0,7)+'-32'];
}
const usageQuery='SELECT '+usageSQL('u')+',l.mission,l.daily,l.monthly FROM (SELECT ?1 AS owner) a LEFT JOIN qa_limits l ON a.owner=l.owner';
async function budgetState(db,owner,mission,day=warsawDay()){
 const r=await db.prepare(usageQuery).bind(...budgetParams(owner,mission,day)).first();
 return {day,missionId:mission,scopes:scopes.map((name,i)=>{
  const spent=r['u'+i],limit=r[name];
  return {name,spent:spent/moneyScale,limit:limit===null?null:limit/moneyScale,status:limit===null?'off':spent>=limit?'blocked':spent*5>=limit*4?'warning':'ok'};
 })};
}
async function reserveBudget(db,owner,mission,body){
 const day=warsawDay(),id=crypto.randomUUID(),amount=estimateHold(body);
 const sql='INSERT INTO qa_usage(id,owner,mission,day,amount,pending) SELECT ?6,?1,?2,?3,?7,1 FROM ('+usageQuery+') WHERE '+scopes.map((key,i)=>'('+key+' IS NULL OR u'+i+'+?7<='+key+')').join(' AND ');
 const result=await db.prepare(sql).bind(...budgetParams(owner,mission,day),id,amount).run();
 if(result.meta.changes!==1){
  const state=await budgetState(db,owner,mission,day);
  const scope=state.scopes.filter(s=>s.limit!==null&&Math.round(s.spent*moneyScale)+amount>Math.round(s.limit*moneyScale)).map(s=>s.name);
  throw Object.assign(Error('Budget stop · '+scope.join(', ')+' · reservation exceeds remaining funds ($'+(amount/moneyScale).toFixed(5)+' required).'),{budget:true,state});
 }
 return {id,amount,model:body.model};
}
async function settleBudget(db,owner,hold,usage){
 if(!usage||![usage.prompt_tokens,usage.completion_tokens].every(v=>Number.isSafeInteger(v)&&v>=0))return;
 const cached=usage.prompt_tokens_details?.cached_tokens??0;
 const actual=budgetCost(hold.model,usage.prompt_tokens,Number.isSafeInteger(cached)&&cached>=0&&cached<=usage.prompt_tokens?cached:0,usage.completion_tokens);
 await db.prepare('UPDATE qa_usage SET amount=?,pending=0 WHERE owner=? AND id=? AND pending=1').bind(actual,owner,hold.id).run();
}
async function budgetAPI(request,env){
 const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
 const owner=request.headers.get('oai-authenticated-user-id'),url=new URL(request.url);
 if(!owner)return reply({error:'Sign in to manage budget.'},401);
 try{
  const db=env.DB;
  if(request.method==='POST'){
   if(request.headers.get('origin')!==url.origin||!request.headers.get('content-type')?.startsWith('application/json'))return reply({error:'Invalid request.'},403);
   let limits;
   try{const values=await request.json();limits=scopes.map(s=>readLimit(values[s]))}catch{return reply({error:'Use 0–999999 USD with up to 4 decimal places.'},400)}
   await db.prepare('INSERT INTO qa_limits(owner,mission,daily,monthly) VALUES(?,?,?,?) ON CONFLICT(owner) DO UPDATE SET mission=excluded.mission,daily=excluded.daily,monthly=excluded.monthly').bind(owner,...limits).run();
  }else if(request.method!=='GET')return reply({error:'Invalid method.'},405);
  const mission=url.searchParams.get('mission')||(await db.prepare('SELECT mission FROM qa_usage WHERE owner=? ORDER BY rowid DESC LIMIT 1').bind(owner).first())?.mission||'';
  const state=await budgetState(db,owner,mission);
  const held=await db.prepare('SELECT COALESCE(SUM(amount),0) AS balance FROM qa_usage WHERE owner=? AND pending=1 AND day>=?').bind(owner,state.day.slice(0,7)+'-01').first();
  return reply({...state,pending:held.balance/moneyScale});
 }catch{return reply({error:'Budget ledger unavailable. Model calls are paused.'},503)}
}
