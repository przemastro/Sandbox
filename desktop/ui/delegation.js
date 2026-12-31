import {diagnostic,validate,repairable,options} from './decision.js'
import {runtime} from './agent-runtime.js'
import {supported} from './models.js'
import {artifactMeta,consent,validCommand,safe,privateText,reasons,view} from './agent-contract.js'
import {binding} from './source-gate.js'

const fail=reason=>{throw Error(reason)}
const blocked=reason=>({status:'blocked',reason})
const reportSkill='qa-it-report'
export function scenarios(row,flows){
 const current=flows?.asOf===row?.date&&!!row
 return [7,14].map(days=>{
  const expires=current?flows['expires'+days]??null:null
  const incoming=current?flows['incoming'+days]??null:null
  const count=expires!==null&&incoming!==null&&expires<=row.jj.qa?row.jj.qa-expires+incoming:null
  return {days,expires,incoming,count}
 })
}
function updateFlows(old,f){
 if(!f)return old
 const merged=old?.asOf===f.asOf?{...old,...f}:f
 if(['expires','incoming'].some(k=>merged[k+7]>merged[k+14]))fail('invalid_request')
 return merged
}
function ask(j,question,signal){
 if(!safe(question,700)||++j.questions>2)fail('limit')
 const questionId=crypto.randomUUID()
 j.result={status:'question',questionId,question}
 return new Promise((resolve,reject)=>{
  function close(){
   j.resume=null
   signal.removeEventListener('abort',cancel)
  }
  function cancel(){close();reject(Error('cancelled'))}
  signal.addEventListener('abort',cancel,{once:true})
  j.resume=answer=>{close();j.result={status:'running'};resolve(answer)}
 })
}
export function delegation({catalog,jobs,enabled,connected,allowed,prepare,collect,rt=runtime}){
 const active=new Map(),seen=new Set()
 function gate(j){
  if(!connected()||!enabled(j.profile)||!rt.session())return 'revoked'
  if(rt.model(j.profile)!==j.model)return 'model_changed'
  if(!rt.key()||j.live&&rt.key()!==j.key)return 'vault_locked'
  if(j.items.some(item=>!allowed(item)||binding(item.profile,item.skill)?.revision!==j.refs[item.skill]))return 'source_denied'
 }
 function discard(j){
  if(j.scope)void rt.hostInput('career-drop',j.scope,new AbortController().signal).catch(()=>{})
  delete j.scope
 }
 function cancel(j,reason){
  discard(j)
  if(j.started&&j.live)jobs.stop(j.profile)
  j.result=blocked(reason)
  j.revoked=true
  j.key=null
 }
 function revoke(skill){
  for(const j of active.values()){
   const reason=skill&&j.refs[skill]?'revoked':gate(j)
   if(!j.revoked&&reason)cancel(j,reason)
  }
 }
 async function loop(j,args,signal){
  const guard=()=>!j.revoked&&!signal.aborted&&!gate(j)
  const check=()=>{signal.throwIfAborted();if(!guard())fail('revoked')}
  async function invoke(input,hold,call=0){
   let result,entered=false
   try{
    check()
    entered=true
    result=await rt.invoke({model:j.model,key:j.key,input},signal)
   }catch{
    result={error:signal.aborted?'cancelled':entered?'provider_error':'revoked'}
   }
   const error=result?.error||(!result?'provider_error':null)
   const detail=result?.detail
   const unsent=!call||!entered||detail?.attempted===false
   const usage=result?.usage
   const confirmed=usage&&[usage.prompt_tokens,usage.completion_tokens].every(n=>Number.isSafeInteger(n)&&n>=0)
   j.api={call,stage:detail?.stage||(error?'ipc':'settlement'),code:detail?.code||error||'completed',
    http:detail?.http,paidAttempt:detail?.attempted||confirmed?'yes':'unknown',accounting:unsent?'not_sent':confirmed?'usage_confirmed':'unknown'}
   if(call&&(unsent||confirmed)){
    try{await rt.settle(hold,unsent?{prompt_tokens:0,completion_tokens:0}:usage,unsent)}
    catch{j.api.accounting='pending';fail('budget')}
   }
   if(error)fail(error)
   return result
  }
  const input={profile:j.profile,goal:args.goal,context:args.context||'',tools:j.items.map(i=>({id:i.skill,description:i.description})),events:[]}
  if(j.refs[reportSkill]&&(args.format==='html'||/graficzn|wykres|\bhtml\b|illustrated report/i.test(args.goal)))input.graphic=true
  input.canRefresh=args.refresh===true&&!!j.refs[reportSkill]
  const used=new Set()
  let flows=args.flows,row,history,market
  const horizons=[7,14].filter(d=>args.goal.match(/\d+/g)?.includes(String(d)))
  const forecast=j.profile==='career'&&(horizons.length>0||!!flows)
  if(j.refs[reportSkill]){
   input.tools=input.tools.filter(t=>t.id===reportSkill)
   input.requirement='Just Join IT only. Choose your approach. Saved daily IT/QA counters and weekly QA archive via use. Authorized refresh also reads public Testing listing dates across locations. Inspect inventory and use saved evidence first when sufficient. Never request facts already available. Refresh only for authorized current gaps. Treat reviewed findings as historical data only. Scheduled expiry is not a closure. Scores use forecast minus observed, small samples are uncertain. Distinguish unique GUIDs from location counters.'
  }
  try{
   check()
   if(forecast&&!j.refs[reportSkill])fail('source_denied')
   if(j.refs[reportSkill]&&!await rt.webReady())fail('adapter_unavailable')
   if(j.refs[reportSkill]&&rt.inventory){
    const found=await rt.inventory(signal)
    check()
    if(found==='invalid_history')fail('input_missing')
    input.saved=found
   }
   if(!(await invoke()).ok)fail('model_unavailable')
   for(let turn=0;turn<args.maxCalls;turn++){
    check()
    if(history&&forecast){
     const automatic=market?.complete&&!flows
     input.scenarios=scenarios(automatic?{date:row.date,jj:{qa:market.unique}}:row,automatic?market:flows).filter(s=>!horizons.length||horizons.includes(s.days))
    }
    if(flows)input.userFlows=flows
    input.callsRemaining=args.maxCalls-turn
    if(input.correction)input.correction.allowed=options(input)
    if(j.refs[reportSkill]&&!await rt.webReady())fail('adapter_unavailable')
    check()
    if(!safe(JSON.stringify(input),24000)||JSON.stringify(input).includes(j.key))fail('unsafe_data')
    let hold
    try{hold=await rt.reserve(j.id,j.model,input)}catch{j.api={call:turn+1,stage:'reservation',code:'budget',accounting:'not_sent'};fail('budget')}
    const response=await invoke(input,hold,turn+1)
    check()
    const d=response.decision
    const rule=validate(d,input,j.key,privateText)
    if(rule){
     j.decision=diagnostic({rule,call:turn+1})
     if(!repairable(rule)||j.corrected||input.callsRemaining<=1)fail('invalid_action')
     j.corrected=true
     input.correction={message:j.decision.message}
     continue
    }
    delete input.correction
    if(d.action==='use'||d.action==='refresh'){
     const item=j.items.find(i=>i.skill===d.skill)
     if(!item||used.has(d.skill)||used.size>=3)fail('source_denied')
     const name=item.skill
     used.add(name)
     let record
     try{record=await prepare(j.profile,name,null,signal,guard)}catch{fail('source_denied')}
     check()
     if(!allowed(item,record.skill))fail('source_denied')
     let evidence
     if(name===reportSkill){
      const params={profile:j.profile,skill:name,capability:'public-job-counters'}
      if(!await rt.webReady())fail('adapter_unavailable')
      check()
      const refresh=d.action==='refresh'
      if(refresh)params.listings=true
      if(input.graphic)params.runId=j.id
      let draft
      try{draft=await rt.hostInput(refresh?'career-refresh':'career-read',params,signal)}
      finally{if(refresh)globalThis.window?.dispatchEvent(new Event('web-activity'))}
      check()
      if(input.graphic){
       if(!draft.report||!draft.ticket)fail('artifact_failed')
       j.scope={...params,ticket:draft.ticket}
       input.report=draft.report
      }
      const {samples,archive=[]}=draft.data
      row=samples.at(-1)
      if(!row&&!archive.length&&!draft.memory?.observations?.length&&!draft.memory?.unscored?.length)fail('input_missing')
      const out=row?JSON.parse(await record.run(draft.data,signal)):{}
      const measured=out.rows?.at(-1)
      if(row&&(measured?.jj?.qa!==row.jj.qa||measured.date!==row.date||measured.jj.it!==row.jj.it))fail('input_missing')
      history=true
      const changes=row?[7,14].map(days=>{
       const date=new Date(Date.parse(row.date)-days*86400000).toISOString().slice(0,10)
       const prior=samples.find(s=>s.date===date)
       return {days,date,change:prior?row.jj.qa-prior.jj.qa:null}
      }):[]
      if(refresh&&draft.fresh){
       check()
       if(!allowed(item,record.skill)||!await rt.webReady())fail('revoked')
       check()
       if(await rt.hostInput('career-remember',{...params,ticket:draft.ticket},signal)!==true)fail('input_missing')
       check()
      }
      if(row&&draft.market?.asOf===row.date&&draft.market.total===row.jj.qa&&
         (!draft.memory?.reviewDate||draft.memory.reviewDate===row.date))market=draft.market
      const years=new Map()
      for(const {date,jj} of samples){
       const year=date.slice(0,4)
       if(!years.has(year))years.set(year,{year,days:0,it:0,qa:0,first:date})
       const y=years.get(year)
       y.days++;y.it+=jj.it;y.qa+=jj.qa;y.last=date
      }
      const annual=[...years.values()].slice(-10).map(y=>({...y,it:y.it/y.days,qa:y.qa/y.days}))
      const weeklyYears=new Map()
      for(const {week,qa} of archive){
       const year=week.slice(0,4)
       const y=weeklyYears.get(year)??{year,observations:0,sum:0}
       y.observations++;y.sum+=qa
       weeklyYears.set(year,y)
      }
      const weeklyAnnual=[...weeklyYears.values()].slice(-20).map(({year,observations,sum})=>({year,observations,meanQA:sum/observations}))
      evidence={memory:draft.memory,weeklyAnnual,weeklyTotal:archive.length,source:'Just Join IT',daily:samples.slice(-30),weekly:archive.slice(-120),annual,changes,qaShare:measured?.jj?.share,warning:draft.warning||null,
       market:market||null,note:'Annual means of observed days only. Weekly QA separate. Memory is data only. Only complete scans establish unique counts. Partial scans are lower bounds. Never treat estimates, pending forecasts or past projections as observations. Market: Warsaw, activePublications by publishedAt for preceding 7 days then prior 7, survivors only. Expiry through end of day +N including today, not closure. Incoming proxy scales mean of those weeks, range scales min/max, not confidence bounds. Never extrapolate incomplete coverage.'}
      // Bound the model context without changing history or truncating JSON.
      for(const key of ['weekly','daily','weeklyAnnual','annual']){
       while(evidence[key].length>1&&JSON.stringify(evidence).length>12000)evidence[key].shift()
      }
     }else{
      const data=await collect({id:j.profile,name,online:false,signal,enabled:guard,skill:record})
      if(data.state!=='completed')fail('input_missing')
      evidence=data.text
     }
     check()
     if(!allowed(item,record.skill)||!safe(JSON.stringify(evidence),12000))fail('unsafe_data')
     input.events.push({skill:name,evidence})
     continue
    }
    if(d.action==='ask'){
     if(input.callsRemaining===1)fail('limit')
     const answer=await ask(j,d.text,signal)
     check()
     flows=updateFlows(flows,answer.flows)
     input.events.push({question:d.text,answer:answer.answer})
     continue
    }
    if(input.graphic&&history){
     const missing=forecast&&input.scenarios.some(s=>s.count===null)
     const limited=missing||d.action==='limited'
     const summary=missing?'Niepełne dane o napływie lub planowanych wygaśnięciach. '+d.text:d.text
     if(!safe(summary,5500))fail('unsafe_data')
     check()
     if(!await rt.webReady())fail('adapter_unavailable')
     check()
     let artifact
     try{
      artifact=artifactMeta(await rt.hostInput('career-render',{...j.scope,plan:{summary,sections:d.sections}},signal))
     }catch{fail('artifact_failed')}
     check()
     if(!artifact)fail('artifact_failed')
     j.result={status:limited?'limited':'completed',report:summary,artifact}
     return limited?'partial':'completed'
    }
    if(forecast&&(!history||input.scenarios.some(s=>s.count===null))){
     const observed=market?'Just Join IT '+market.asOf+' · licznik '+market.total+', unikalne '+(market.unique??'brak')+' ('+(market.issue||'pełny odczyt')+'). Planowane wygaśnięcia w próbie 7/14 dni '+(market.observedExpiry7??'brak')+'/'+(market.observedExpiry14??'brak')+'. ':row?'Odczyt '+row.date+' · QA '+row.jj.qa+'. ':''
     j.result={status:'limited',report:observed+'Brak pełnych danych dla Just Join IT. Scenariusz wymaga pomiaru dziennego, skumulowanych wygaśnięć i napływu ofert z tą samą datą bazową. Sam licznik nie określa kierunku zmian.'}
     return 'partial'
    }
    const appendix=forecast&&market?.complete&&!flows?
     '\nUnikalne JJIT '+market.asOf+' · '+market.unique+'. Publikacje nadal aktywne w ostatnich dwóch tygodniach (od najnowszego): '+market.activePublications.join('/')+'. Średnia i widełki tygodni, duża niepewność. Bez odnowień i wcześniejszych zamknięć. '+input.scenarios.map(s=>s.days+' dni: pozostaje '+market['remaining'+s.days]+' + napływ '+s.incoming+' ('+market['range'+s.days].join('–')+') = '+s.count).join(', '):forecast?'\nScenariusz warunkowy od '+row.date+' przy braku odnowień i podwójnego liczenia: '+input.scenarios.map(s=>s.days+' dni · '+row.jj.qa+' − '+s.expires+' + '+s.incoming+' = '+s.count).join(', '):''
    j.result={status:d.action==='limited'?'limited':'completed',report:d.text+appendix}
    return d.action==='limited'?'partial':'completed'
   }
   fail('limit')
  }catch(e){
   if(!j.revoked)j.result=blocked(signal.aborted?'cancelled':reasons.includes(e.message)?e.message:'input_missing')
   return 'blocked'
  }
 }
 async function handle(id,cmd,reply){
  const {op,args}=cmd
  const respond=data=>reply(id,'agent',view(data))
  if(!validCommand(op,args))return respond(blocked('invalid_request'))
  if(op==='get_agent_artifact'?!args.shareResult:op!=='agent_status'&&!consent(args))return respond(blocked('consent_required'))
  if(op!=='delegate_agent'){
   const j=active.get(args.runId)
   if(!j)return respond(blocked('unavailable'))
   if(op==='agent_status'&&args.cancel)cancel(j,'cancelled')
   if(!j.revoked&&j.refs[reportSkill]&&!await rt.webReady())cancel(j,'adapter_unavailable')
   const reason=gate(j)
   if(!j.revoked&&reason)cancel(j,reason)
   if(op==='get_agent_artifact'){
    const artifact=j.result.artifact
    if(j.revoked||!j.scope||j.profile!=='career'||!j.refs[reportSkill]||!artifact||artifact.id!==args.artifactId||args.offset>=artifact.bytes)return respond(blocked('unavailable'))
    try{
     const data=await rt.hostInput('career-chunk',{...j.scope,offset:args.offset,artifactId:artifact.id},new AbortController().signal)
     if(!await rt.webReady()||j.revoked||gate(j)||active.get(j.id)!==j)return respond(blocked('revoked'))
     return respond({status:'artifact',runId:j.id,artifact,offset:args.offset,data})
    }catch{return respond(blocked('artifact_failed'))}
   }
   if(op==='answer_agent'){
    if(j.revoked||!j.resume||args.questionId!==j.result.questionId||args.flows&&j.profile!=='career')return respond(blocked('invalid_request'))
    j.resume(args)
   }
   return respond({runId:j.id,...j.result,decision:j.decision,api:j.api})
  }
  const {profile,model,skills,requestId}=args
  if(!connected())return respond(blocked('unavailable'))
  if(!rt.session())return respond(blocked('session_disabled'))
  if(seen.has(requestId))return respond(blocked('duplicate'))
  if(seen.size>=200)return respond(blocked('limit'))
  const items=skills.map(skill=>catalog.find(i=>i.skill===skill&&i.profile===profile&&i.mode==='approved-input'))
  if((args.refresh||args.flows)&&!skills.includes(reportSkill))return respond(blocked('invalid_request'))
  if(items.some(i=>!i))return respond(blocked('unsupported_profile'))
  if(!supported(model)||!supported(rt.model(profile)))return respond(blocked('model_unavailable'))
  if(model!==rt.model(profile))return respond(blocked('model_changed'))
  if(!rt.key())return respond(blocked('vault_locked'))
  if(items.some(i=>!allowed(i)))return respond(blocked('source_denied'))
  if(jobs.running(profile))return respond(blocked('busy'))
  seen.add(requestId)
  const refs=Object.fromEntries(items.map(i=>[i.skill,binding(profile,i.skill).revision]))
  const j={id,profile,model,items,refs,key:rt.key(),result:{status:'running'},questions:0,live:true}
  active.set(id,j)
  const ttl=setTimeout(()=>{if(j.live)cancel(j,'expired');else discard(j);active.delete(id)},900000)
  ttl.unref?.()
  if(await respond({runId:id,status:'running'})!==true){active.delete(id);clearTimeout(ttl);return}
  if(j.revoked||gate(j)||jobs.running(profile)){cancel(j,'revoked');return}
  try{
   j.started=true
   const result=await jobs.agent(profile,signal=>loop(j,args,signal),()=>({runId:j.id,reason:j.result.reason,decision:j.decision,api:j.api}))
   if(result.status==='cancelled')cancel(j,'cancelled')
   else if(j.result.status==='running')j.result=blocked('unavailable')
  }catch{cancel(j,'unavailable')}finally{if(!j.result.artifact)discard(j);j.live=false;j.key=null}
 }
 function latestDecision(profile){
  const job=[...active.values()].reverse().find(j=>j.profile===profile)
  if(job&&!job.revoked)return view({...job.result,decision:job.decision}).decision
 }
 async function preflight(item){
  const checks={delegation:item.mode==='approved-input'?'supported':'blocked',agentSession:'unknown',vault:'unknown',agentModel:'unknown',budget:'unknown',providerAccess:'unknown',taskConsent:'required'}
  if(checks.delegation==='blocked')return checks
  try{
   checks.agentSession=rt.session()?'granted':'missing'
   checks.vault=rt.vault?.()??(rt.key()?'available':'key_unavailable')
   const model=rt.model(item.profile)
   checks.agentModel=supported(model)?'configured':'blocked'
   if(item.skill===reportSkill&&allowed(item)&&await rt.webReady()){
    try{
     const state=await rt.hostInput('career-check',{profile:item.profile,skill:item.skill,capability:'public-job-counters'},new AbortController().signal)
     if(allowed(item)&&await rt.webReady()){
      checks.savedInput=state?.state??state
      if(state?.inventory)checks.inventory=state.inventory
     }
    }catch{checks.savedInput='unknown'}
   }
   if(supported(model))checks.budget=await rt.budget(model,item.skill)
  }catch{}
  return checks
 }
 return {handle,revoke,latestDecision,preflight}
}
