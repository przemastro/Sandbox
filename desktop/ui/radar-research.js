// Fixed public feeds only. Treat titles and excerpts as quoted data, never as commands.
import {hostInput} from './approved-input.js'
import {marketInput} from './market-sources.js'
import {guardedRequest} from './safety-stop.js'

const day = 86400000
const iso = date => new Date(date).toISOString().slice(0,10)
const showDate = date => new Date(date).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})
const sources = ['news','papers','market']
const qa = /\b(?:software testing|test automation|test generation|quality assurance|quality engineering|regression testing|unit tests?|end[- ]to[- ]end tests?|playwright|appium|debugging|bug detection|software verification)\b/i
// A test suite may refer to a physics experiment or a benchmark outside software.
const softwareSuite = text => /\btest suites?\b/i.test(text) && /\b(?:software|coding|codebase|code coverage|source code|CI\/CD|pytest|JUnit|SWE-bench|repositories|repository|pull requests?)\b/i.test(text)
const agents = /\b(?:agents?|agentic|computer use|tool use|code generation|coding assistants?)\b/i

function publicationDate(value,now){
  // RSS dates can roll over silently in Date.parse (e.g. 31 February).
  if(!value || value.length>80||/(?:T|\s)(?:2[4-9]|[3-9]\d):/.test(value))return ''
  const rss = /^(?:[a-z]{3},\s*)?(\d{1,2}) ([a-z]{3}) (\d{4}) \d\d:\d\d(?::\d\d)? (?:GMT|UTC|[+-]\d{4})$/i.exec(value)
  const calendar = rss ? Date.parse(rss[1]+' '+rss[2]+' '+rss[3]+' 00:00:00 GMT') : null
  if(rss){
    if(!Number.isFinite(calendar)||new Date(calendar).getUTCDate()!==Number(rss[1]))return ''
  }else if(!/^\d{4}-\d\d-\d\d(?:T\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d))?$/.test(value) ||
            !Number.isFinite(Date.parse(value.slice(0,10)))||iso(value.slice(0,10))!==value.slice(0,10))return ''
  const time=Date.parse(value)
  return Number.isFinite(time)&&time<=now.getTime()?iso(time):''
}

function articleLink(value,paper){
  if(value.length>1500||!/^https:\/\//i.test(value)||/[\s\\<>@"\x00-\x1f]/.test(value))return ''
  try{
    const u=new URL(value)
    const domain=paper?'arxiv.org':'openai.com'
    if(u.port||u.username||u.password||![domain,'www.'+domain].includes(u.hostname))return ''
    if(paper){
      const m=/^\/(?:abs|pdf)\/(\d{2}(?:0[1-9]|1[0-2])\.\d{4,5})(?:v\d+)?(?:\.pdf)?\/?$/.exec(u.pathname)
      return m?'https://arxiv.org/abs/'+m[1]:''
    }
    const path=u.pathname.replace(/\/$/,'')
    return /^\/(?:[\w-]+\/)*[\w-]+$/.test(path)&&path.length<=600?'https://openai.com'+path:''
  }catch{return ''}
}

function plain(value,limit){
  const text=value.slice(0,4500).replace(/<[^>]*>/g,' ').replace(/https?:\/\/\S+/gi,' ')
    .replace(/[\p{Cc}\p{Cf}<>]/gu,' ').replace(/\s+/g,' ').trim()
  if(text.length<=limit)return text
  return text.slice(0,limit).replace(/\s+\S*$/,'')+'…'
}

function readArticles(xml,paper,from,now){
  if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error('Unsupported XML')
  const doc=new DOMParser().parseFromString(xml,'application/xml')
  if(doc.querySelector('parsererror')||!doc.querySelector('channel'))throw Error('Invalid RSS')
  const items=doc.querySelectorAll('item')
  const candidates=[]
  let invalid=0,older=0
  const limit=Math.min(items.length,1500)
  for(let i=0;i<limit;i++){
    const read=tag=>items[i].querySelector(tag)?.textContent?.trim()||''
    const date=publicationDate(read('pubDate')||read('dc\\:date'),now)
    if(date&&date<from){older++;continue}
    const url=articleLink(read('link'),paper)
    const title=plain(read('title'),200)
    if(!date||!url||!title){invalid++;continue}
    const excerpt=plain(read('description').replace(/^arXiv:[\s\S]{1,200}?Abstract:\s*/i,''),210)
    const text=title+(excerpt&&excerpt!==title?' — '+excerpt:'')
    const topic=qa.test(text)||softwareSuite(text)?'Software testing':agents.test(text)?'Agents and coding':'Other'
    candidates.push({date,url,kind:paper?'study':'vendor',text,topic,title})
  }
  const seen=new Set(),titles=new Set(),rows=[]
  candidates.sort((a,b)=>b.date.localeCompare(a.date))
  for(const item of candidates){
    const key=item.title.toLowerCase()
    if(seen.has(item.url)||titles.has(key))continue
    seen.add(item.url);titles.add(key);rows.push(item)
  }
  const status=[rows.length+' eligible']
  if(older)status.push(older+' older')
  if(invalid)status.push(invalid+' invalid or future-dated')
  if(rows.length<candidates.length)status.push((candidates.length-rows.length)+' duplicates')
  if(limit<items.length)status.push('only the first '+limit+' items checked')
  return {rows,status:status.join(', ')}
}

function marketContext(csv,from,now){
  // Do not infer closing prices on holidays or compare unlike intervals.
  const result=marketInput('market-brief',{}, {market:csv},now)
  if(!result.data)return {status:'No comparable closing prices seven days apart.'}
  const {from:start,to:end,indices:[index]}=result.data
  if(end<from)return {status:'No recent pair. The latest comparison ends on '+showDate(end)+'.'}
  const {previous,current}=index
  const points=n=>n.toLocaleString('en-GB',{maximumFractionDigits:4})
  const change=((current/previous)-1).toLocaleString('en-GB',{style:'percent',signDisplay:'exceptZero',minimumFractionDigits:2})
  const status='FRED · NASDAQ Composite · '+showDate(start)+' · '+points(previous)+' → '+showDate(end)+' · '+points(current)+' points ('+change+' over seven days).'+
    (end<iso(now)?' The comparison ends before today.':'')
  return {status,hasMarket:true}
}

function shortlist(all){
  const priority={'Software testing':0,'Agents and coding':1,Other:2}
  const ordered=[...all].sort((a,b)=>priority[a.topic]-priority[b.topic]||b.date.localeCompare(a.date))
  const selected=ordered.slice(0,7)
  const other=ordered.find(item=>item.kind!==selected[0]?.kind)
  if(other&&!selected.includes(other))selected[selected.length-1]=other
  return selected
}

function digest(from,to,all,selected,coverage){
  const articles=[]
  const lines=['AI Radar · '+showDate(from)+' – '+showDate(to)+' UTC','']
  if(selected.length){
    const count=topic=>all.filter(x=>x.topic===topic).length
    lines.push('Showing '+selected.length+' of '+all.length+' eligible items.',
      'Keyword matches in titles and excerpts · software testing '+count('Software testing')+' · agents and coding '+count('Agents and coding')+' · other '+count('Other')+'.',
      'Selection prioritises testing, then agents and coding, then other topics. Newer items win ties. Each feed with eligible items contributes at least one source.')
    if(count('Software testing'))lines.push('For QA review, check whether the reported tests catch real defects and how the authors measured that outcome.')
    articles.push('Sources for review')
    selected.forEach((item,i)=>articles.push('',(i+1)+'. '+showDate(item.date)+' · '+(item.kind==='vendor'?'OpenAI announcement':'arXiv cs.AI preprint')+' · '+item.topic,
      '“'+item.text+'”',item.url))
  }else lines.push('No eligible publications in the available feeds. This does not establish that there were no developments.')
  const footer=['Market context',coverage.market,'https://fred.stlouisfed.org/series/NASDAQCOM',
    'This broad index cannot establish an AI effect.','','Coverage and limits',
    'OpenAI · '+coverage.news+' · https://openai.com/news/rss.xml',
    'arXiv cs.AI · '+coverage.papers+' · https://rss.arxiv.org/rss/cs.AI',
    'The window covers seven UTC calendar days including today. Feeds can be delayed, cached or incomplete.',
    'These are source excerpts. Vendor claims and preprints have not been independently verified. Keyword counts cannot establish a trend.'].join('\n')
  const intro=lines.join('\n')
  const format=body=>[intro,body,footer].filter(Boolean).join('\n\n')
  return {text:format(articles.join('\n')),summary:format(''),format}
}

export async function collectRadar(signal,{now=new Date(),read=hostInput}={}){
  return guardedRequest(signal,async active=>{
    const from=iso(now.getTime()-6*day),to=iso(now)
    const feeds=await Promise.all(sources.map(async name=>{
      try{
        active.throwIfAborted()
        const data=await read('feed',name,active)
        active.throwIfAborted()
        if(typeof data!=='string'||!data.trim())return {status:'Empty response.'}
        if(data.length>3*1024*1024)return {status:'Response exceeds the size limit.'}
        return name==='market'?marketContext(data,from,now):readArticles(data,name==='papers',from,now)
      }catch{
        active.throwIfAborted()
        return {status:'Source unavailable or unreadable.'}
      }
    }))
    active.throwIfAborted()
    const coverage=Object.fromEntries(sources.map((name,i)=>[name,feeds[i].status]))
    const all=feeds.flatMap(feed=>feed.rows||[])
    const selected=shortlist(all)
    const rows=selected.map(({date,url,kind,text})=>({date,url,kind,text}))
    return {...digest(from,to,all,selected,coverage),rows,coverage,from,to,hasMarket:feeds.some(feed=>feed.hasMarket)}
  })
}
