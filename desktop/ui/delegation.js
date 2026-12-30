import {runtime} from './agent-runtime.js'
import {supported} from './models.js'
import {consent,validCommand,safe,reasons,view} from './agent-contract.js'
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
 function cancel(j,reason){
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
  const invoke=async input=>{
   check()
   let result
   try{result=await rt.invoke({model:j.model,key:j.key,input},signal)}catch{fail('provider_error')}
   if(result.error)fail(result.error)
   return result
  }
  const input={profile:j.profile,goal:args.goal,context:args.context||'',tools:j.items.map(i=>({id:i.skill,description:i.description})),events:[]}
  input.canRefresh=args.refresh===true&&!!j.refs[reportSkill]
  const used=new Set()
  let flows=args.flows,row,history
  const horizons=[7,14].filter(d=>args.goal.match(/\d+/g)?.includes(String(d)))
  const forecast=j.profile==='career'&&(/\b(7|14)\b|progno|forecast|wygas|wygaś|napływ|naplyw|tygod/i.test(args.goal)||!!flows)
  if(forecast)input.requirement='Use qa-it-report for JJIT. Weekly archive and daily observations are separate. Missing values are null. Never estimate flows from counter differences. Use only computed conditional scenarios.'
  try{
   check()
   if(forecast&&!j.refs[reportSkill])fail('source_denied')
   if(j.refs[reportSkill]&&!await rt.webReady())fail('adapter_unavailable')
   if(!(await invoke()).ok)fail('model_unavailable')
   for(let turn=0;turn<args.maxCalls;turn++){
    check()
    if(history)input.scenarios=scenarios(row,flows).filter(s=>!horizons.length||horizons.includes(s.days))
    if(flows)input.userFlows=flows
    input.callsRemaining=args.maxCalls-turn
    if(j.refs[reportSkill]&&!await rt.webReady())fail('adapter_unavailable')
    check()
    if(!safe(JSON.stringify(input),24000)||JSON.stringify(input).includes(j.key))fail('unsafe_data')
    let hold
    try{hold=await rt.reserve(j.id,j.model,input)}catch{fail('budget')}
    const response=await invoke(input)
    await rt.settle(hold,response.usage)
    check()
    const d=response.decision
    if(!d||typeof d.text!=='string'||Object.keys(d).some(k=>!['action','text','skill'].includes(k)))fail('invalid_action')
    if(d.action==='use'||d.action==='refresh'){
     if(d.action==='refresh'&&(!input.canRefresh||d.skill!==reportSkill))fail('invalid_action')
     const item=j.items.find(i=>i.skill===d.skill)
     if(!item||used.has(d.skill)||used.size>=3||input.callsRemaining===1)fail('invalid_action')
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
      let draft
      try{draft=await rt.hostInput(refresh?'career-refresh':'career-read',params,signal)}
      finally{if(refresh)globalThis.window?.dispatchEvent(new Event('web-activity'))}
      check()
      const {samples,archive=[]}=draft.data
      row=samples.at(-1)
      if(!row)fail('input_missing')
      const out=JSON.parse(await record.run(draft.data,signal))
      const measured=out.rows?.at(-1)
      if(measured?.jj?.qa!==row.jj.qa||measured.date!==row.date||measured.jj.it!==row.jj.it)fail('input_missing')
      history=true
      const changes=[7,14].map(days=>{
       const date=new Date(Date.parse(row.date)-days*86400000).toISOString().slice(0,10)
       const prior=samples.find(s=>s.date===date)
       return {days,date,change:prior?row.jj.qa-prior.jj.qa:null}
      })
      evidence={source:'Just Join IT',daily:samples.slice(-30),weekly:archive.slice(-60),changes,qaShare:measured.jj.share,warning:draft.warning||null,
       note:'No listing expirations or new arrivals from these aggregate counters. Only explicit user flows are usable.'}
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
    if(d.skill!==''||!safe(d.text,5500)||d.text.includes(j.key))fail('invalid_action')
    if(d.action==='ask'){
     if(input.callsRemaining===1)fail('limit')
     const answer=await ask(j,d.text,signal)
     check()
     flows=updateFlows(flows,answer.flows)
     input.events.push({question:d.text,answer:answer.answer})
     continue
    }
    if(!['finish','limited'].includes(d.action))fail('invalid_action')
    if(forecast&&(!history||input.scenarios.some(s=>s.count===null))){
     const observed=row?'Odczyt '+row.date+' · QA '+row.jj.qa+'. ':''
     j.result={status:'limited',report:observed+'Brak pełnych danych dla Just Join IT. Scenariusz wymaga pomiaru dziennego, skumulowanych wygaśnięć i napływu ofert z tą samą datą bazową. Sam licznik nie określa kierunku zmian.'}
     return 'partial'
    }
    if(!used.size&&d.action==='finish')fail('invalid_action')
    const appendix=forecast?'\nScenariusz warunkowy od '+row.date+' przy braku odnowień i podwójnego liczenia: '+input.scenarios.map(s=>s.days+' dni · '+row.jj.qa+' − '+s.expires+' + '+s.incoming+' = '+s.count).join(', '):''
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
  if(op!=='agent_status'&&!consent(args))return respond(blocked('consent_required'))
  if(op!=='delegate_agent'){
   const j=active.get(args.runId)
   if(!j)return respond(blocked('unavailable'))
   if(op==='agent_status'&&args.cancel)cancel(j,'cancelled')
   if(!j.revoked&&j.refs[reportSkill]&&!await rt.webReady())cancel(j,'adapter_unavailable')
   const reason=gate(j)
   if(!j.revoked&&reason)cancel(j,reason)
   if(op==='answer_agent'){
    if(j.revoked||!j.resume||args.questionId!==j.result.questionId||args.flows&&j.profile!=='career')return respond(blocked('invalid_request'))
    j.resume(args)
   }
   return respond({runId:j.id,...j.result})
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
  const ttl=setTimeout(()=>{if(j.live)cancel(j,'expired');active.delete(id)},900000)
  ttl.unref?.()
  if(await respond({runId:id,status:'running'})!==true){active.delete(id);clearTimeout(ttl);return}
  if(j.revoked||gate(j)||jobs.running(profile)){cancel(j,'revoked');return}
  try{
   j.started=true
   const result=await jobs.agent(profile,signal=>loop(j,args,signal))
   if(result.status==='cancelled')cancel(j,'cancelled')
   else if(j.result.status==='running')j.result=blocked('unavailable')
  }catch{cancel(j,'unavailable')}finally{j.live=false;j.key=null}
 }
 return {handle,revoke}
}
