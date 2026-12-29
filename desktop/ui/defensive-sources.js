// Inputs are already authorized, sanitized snapshots. No storage, network, or device access.
// Supply a skill-keyed object or share the corresponding fields at the profile root.
// Missing consent, event identity, observation dates and risk flags are never inferred.
const record=x=>!!x&&typeof x==='object'&&!Array.isArray(x)
const has=(x,key)=>record(x)&&Object.hasOwn(x,key)
function requireValue(ok){if(!ok)throw Error('Missing source data')}
function array(value,min=0,max=200){
  requireValue(Array.isArray(value)&&value.length>=min&&value.length<=max)
  return value
}
function pick(row,keys){
  requireValue(record(row))
  return Object.fromEntries(keys.split(' ').map(key=>{
    const optional=key.endsWith('?')
    if(optional)key=key.slice(0,-1)
    if(optional&&!has(row,key))return null
    requireValue(has(row,key)&&['string','number','boolean'].includes(typeof row[key])||has(row,key)&&row[key]===null)
    return [key,row[key]]
  }).filter(Boolean))
}
const rows=(items,keys,min,max)=>array(items,min,max).map(row=>pick(row,keys))
function labels(value,min=0,max=200){
  const items=array(value,min,max)
  requireValue(items.every(x=>typeof x==='string'&&x.trim()&&x.length<=100&&!/[\r\n@]/.test(x)))
  return [...items]
}
function day(iso){
  requireValue(typeof iso==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(iso)&&new Date(iso).toISOString().slice(0,10)===iso)
  return iso
}
const auditDecisions=['DENY','STOP','ALLOW','APPROVE']
function auditInput(source,audit,now){
  if(has(source,'entries')){
    const entries=rows(source.entries,'date area decision',1,1000)
    return {data:{from:day(source.from),to:day(source.to),entries}}
  }
  if(!Array.isArray(audit))return {missing:'Allow read access to the local ASQO log.'}
  const entries=audit.filter(e=>auditDecisions.includes(e?.decision)&&typeof e.area==='string'&&
    Number.isSafeInteger(e.time)&&e.time>=0&&e.time<=now.getTime())
    .map(e=>({date:new Date(e.time).toISOString().slice(0,10),area:e.area,decision:e.decision}))
  if(!entries.length)return {missing:'The supplied log contains no supported decisions.'}
  entries.sort((a,b)=>a.date.localeCompare(b.date))
  const result={data:{from:entries[0].date,to:entries.at(-1).date,entries}}
  if(entries.length<audit.length)result.warning='The summary only includes dated DENY, STOP, ALLOW and APPROVE decisions.'
  return result
}
function correlated(source,audit,data){
  const supplied=has(source,'decisions')
  if(!supplied&&!Array.isArray(audit))return {missing:'Provide ASQO decisions to compare with the alerts.'}
  const decisions=supplied?array(source.decisions):audit
  // Only compare exact identifiers. Replace them with per-run aliases before passing data to a skill.
  const traces=new Map()
  for(const a of data.alerts){
    if(a.trace==null)continue
    requireValue(typeof a.trace==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(a.trace))
    if(!traces.has(a.trace))traces.set(a.trace,'t'+(traces.size+1))
    a.trace=traces.get(a.trace)
  }
  const matches=new Map()
  for(const row of decisions){
    if(!['DENY','STOP','ALLOW','APPROVE','REJECT'].includes(row?.decision))continue
    for(const key of supplied?['trace']:['trace','runId','sessionId','missionId']){
      const trace=traces.get(row[key])
      if(trace)matches.set(trace+'-'+row.decision,{trace,decision:row.decision})
    }
  }
  data.decisions=[...matches.values()]
  if(data.decisions.length>200)return {missing:'Select fewer events to compare.'}
  if(!data.decisions.length&&data.alerts.length)return {data,warning:'No alert and decision share an ID. The link remains unconfirmed.'}
  return {data}
}
function findings(source){
  if(has(source,'findings'))return rows(source.findings,'id source kind confidence isNew urgent intended recheck?')
  const approved=labels(source.approved,1),out=[]
  const ids=new Map()
  function add(row,subject,kind){
    requireValue(approved.includes(subject)&&typeof row.id==='string'&&row.id.length>0)
    const key=JSON.stringify([subject,kind,row.id])
    if(!ids.has(key))ids.set(key,'f'+(ids.size+1))
    const fields=pick(row,'source confidence isNew urgent recheck?')
    requireValue(['low','medium','high'].includes(fields.confidence)&&typeof fields.isNew==='boolean'&&typeof fields.urgent==='boolean')
    if(kind==='public'){
      requireValue(typeof row.intended==='boolean'&&['identifier','name'].includes(row.match))
      if(row.match==='name')fields.confidence='low'
    }
    out.push({...fields,id:ids.get(key),kind,intended:kind==='public'&&row.intended})
  }
  if(has(source,'results')){
    requireValue(source.status==='ok')
    for(const row of array(source.results)){
      requireValue(['private','contacts','public'].includes(row.visibility))
      if(row.visibility==='public')add(row,row.subject,'public')
    }
  }
  if(has(source,'checks')){
    for(const check of array(source.checks)){
      requireValue(check.status==='ok'&&approved.includes(check.subject))
      for(const row of array(check.breaches))add({...row,source:check.source},check.subject,'breach')
    }
  }
  requireValue(out.length>0&&out.length<=200)
  return out
}
function build(name,s,audit,now){
  switch(name){
    case 'audit-log-review':return auditInput(s,audit,now)
    case 'device-baseline':
      requireValue(s.approved===true)
      return {data:{approved:true,settings:rows(s.settings,'name before after',1,1000)}}
    case 'permission-review':
      return {data:{apps:array(s.apps,1,1000).map(app=>({...pick(app,'name feature'),granted:labels(app.granted),required:labels(app.required)}))}}
    case 'footprint-review':
      requireValue(s.own===true)
      return {data:{own:true,fields:rows(s.fields,'profile field visibility',1,1000)}}
    case 'agent-permission-reviewer':{
      const policy=has(s,'agentPolicy')?s.agentPolicy:s
      const events=rows(has(s,'agentEvents')?s.agentEvents:s.events,'op approved?',1,500)
      requireValue(events.every(e=>typeof e.op==='string'&&e.op.trim()&&(!has(e,'approved')||typeof e.approved==='boolean')))
      return {data:{allowed:labels(policy.allowed,0,500),requiresApproval:labels(policy.requiresApproval,0,500),events}}
    }
    case 'dependency-report-reviewer':
      return {data:{findings:rows(has(s,'dependencyFindings')?s.dependencyFindings:s.findings,'id severity? fixedVersion?',1,500)}}
    case 'security-checklist-reviewer':{
      const required=labels(has(s,'requiredControls')?s.requiredControls:s.required,1,500)
      const checks=array(has(s,'controls')?s.controls:s.checks,1,500).map(row=>{
        const item=pick(row,'id status?')
        if(has(row,'evidence'))item.evidence=labels(row.evidence,0,500)
        return item
      })
      return {data:{required,checks}}
    }
  }
  requireValue(s.own===true)
  const data={own:true,checkedAt:day(s.checkedAt)}
  if(name==='privacy-report'||name==='footprint-cleanup')return {data:{...data,findings:findings(s)}}
  if(name==='breach-monitor'){
    data.approved=labels(s.approved,1)
    data.checks=array(s.checks,1).map(check=>{
      requireValue(data.approved.includes(check.subject))
      return {...pick(check,'subject source status'),breaches:array(check.breaches).map(row=>({
        ...pick(row,'id date?'),categories:labels(row.categories)
      }))}
    })
    return {data}
  }
  requireValue(['ok','partial','error'].includes(s.status))
  data.status=s.status
  switch(name){
    case 'public-footprint-monitor':
      data.approved=labels(s.approved,1)
      data.previous=rows(s.previous,'id subject visibility')
      data.results=rows(s.results,'id subject visibility match intended')
      requireValue([...data.previous,...data.results].every(r=>data.approved.includes(r.subject)))
      return {data}
    case 'threat-intelligence':
      return {data:{...data,products:labels(s.products,1),advisories:rows(s.advisories,'id source product severity published')}}
    case 'security-event-monitor':
    case 'incident-response':
      data.alerts=rows(s.alerts,'id kind severity trace?')
      if(name==='security-event-monitor'&&s.status!=='error')return correlated(s,audit,data)
      for(const a of data.alerts)delete a.trace
      if(name==='security-event-monitor')data.decisions=[]
      return {data}
    default:return {missing:'No source adapter is available for this feature.'}
  }
}

const hints={
  'audit-log-review':'Provide the ASQO log or anonymised decisions with dates.',
  'agent-permission-reviewer':'Add the access rules and a log of agent actions.',
  'security-checklist-reviewer':'Add the required checks, results and links to evidence.',
  'dependency-report-reviewer':'Add anonymised findings from the dependency review.',
  'device-baseline':'Provide two approved snapshots of the same settings.',
  'security-event-monitor':'Provide dated alerts and decisions from the ASQO log.',
  'incident-response':'Provide dated alerts from accounts, devices or agents.',
  'threat-intelligence':'Add a product list and dated advisories from approved sources.',
  'permission-review':'List the permissions each app requires and the ones it has.',
  'footprint-review':'List who can see each field of your profiles. Leave out the field values.',
  'public-footprint-monitor':'Add approved aliases and two visibility snapshots.',
  'breach-monitor':'Add alerts for your aliases from approved sources.',
  'privacy-report':'Add dated findings. Indicate the confidence level and whether each finding is urgent or new.',
  'footprint-cleanup':'Add dated findings and specify who should see each item.'
}
export function defensiveInput(name,snapshot,audit,now=new Date()){
  if(!Object.hasOwn(hints,name))return {missing:'No source adapter is available for this feature.'}
  try{
    const source=has(snapshot,name)?snapshot[name]:snapshot
    requireValue(record(source))
    const result=build(name,source,audit,now)
    if(result.data&&JSON.stringify(result.data).length>60000)return {missing:'Split the source data into smaller batches.'}
    return result
  }catch{return {missing:hints[name]}}
}
