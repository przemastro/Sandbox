// Normalize already authorized inputs. No storage, network calls or live model requests.
const day = 86400000
const career = new Set(['qa-job-fetcher','qa-job-monitor','cv-job-match','qa-market-trends','skill-gap-review'])
const radar = new Set(['ai-news-collector','research-monitor','signal-filter','horizon-impact','ai-research-radar'])
const qa = /\b(?:qa|sdet|test(?:ing|er|s|ers)?|quality assurance|quality engineer|quality analyst)\b/i
const attribution = 'Job source · Remotive · https://remotive.com/remote-jobs · This sample of up to 50 “QA” results covers only part of the market. Tags may differ from actual requirements.'
const rows = value => Array.isArray(value) ? value : []
const clean = (value, limit = 200) => typeof value === 'string'
  ? value.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g,' ').trim().slice(0,limit) : ''
const terms = (value, max = 100) => [...new Set(rows(value).filter(s => typeof s === 'string' &&
  s.length <= max && !/@|https?:\/\//i.test(s)).map(s => clean(s,max)).filter(Boolean))]
const validDate = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) &&
  Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s
const iso = d => new Date(d).toISOString().slice(0,10)
const displayDay = date => new Date(date).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})
const missing = message => ({missing:message})
function dateOf(value) {
  if (validDate(value)) return value
  if (typeof value !== 'string' || value.length > 100 || !Number.isFinite(Date.parse(value))) return ''
  // Some provider timestamps omit a timezone. In that case retain the published calendar day.
  const part = value.slice(0,10)
  if (/^\d{4}-/.test(value)) {
    if (!validDate(part) || !/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(value)) return ''
    if (!/(Z|[+-]\d\d:?\d\d)$/i.test(value)) return part
  } else if (!/^(?:[a-z]{3},\s*)?\d{1,2}\s+[a-z]{3}\s+\d{4}\s+\d\d:\d\d/i.test(value)) return ''
  return iso(Date.parse(value))
}

function publicLink(value, domain) {
  if (typeof value !== 'string' || value.length > 1500 || /[\s<>"\\]/.test(value)) return ''
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return ''
    if (domain && ![domain, 'www.'+domain].includes(url.hostname)) return ''
    url.hash = ''
    for (const [k,v] of [...url.searchParams]) {
      if (!/^(id|article|article_id|job|job_id|jobid|v|p)$/i.test(k) || !/^[a-z0-9._~-]{1,120}$/i.test(v))
        url.searchParams.delete(k)
    }
    return url.href.length <= 1500 ? url.href : ''
  } catch { return '' }
}

function jobs(value, remote, today, notes) {
  let records = value
  if (remote) {
    try {
      const parsed = JSON.parse(value)
      records = Array.isArray(parsed) ? parsed : parsed?.jobs
    } catch { return [] }
    notes.add(attribution)
  }
  const result = [], ids = new Set(), urls = new Set()
  let latest = ''
  for (const r of rows(records)) {
    if (!r || typeof r !== 'object') continue
    const id = Number.isSafeInteger(r.id) ? String(r.id) : clean(r.id)
    const title = clean(r.title), url = publicLink(r.url, remote ? 'remotive.com' : '')
    const published = dateOf(r.publication_date ?? r.date)
    if (!title || !(id || url) || ((remote || r.url) && !url) || published > today ||
        (r.publication_date && !published) || (id && ids.has(id)) || (url && urls.has(url))) continue
    // Remotive can also return non-IT roles. Do not mix them into the IT denominator.
    if (remote && !qa.test(title) && !/software|devops|sysadmin|data|engineering|\bit\b/i.test(clean(r.category))) continue
    if (remote && !/^https:\/\/(www\.)?remotive\.com\/remote-jobs\/.+/i.test(url)) continue
    if (id) ids.add(id)
    if (url) urls.add(url)
    if (published > latest) latest = published
    const job = {id,title,url,company:clean(r.company ?? r.company_name),skills:terms(r.skills ?? r.tags)}
    if (remote) job.company = job.company ? job.company.slice(0,185)+' · Remotive' : 'Remotive'
    // Remotive salary is unstructured. Only explicit, comparable fields are eligible.
    if (Number.isFinite(r.min) && Number.isFinite(r.max) && r.min > 0 && r.min <= r.max && r.max <= 1e12 &&
        /^[A-Z]{3}$/.test(clean(r.currency).toUpperCase()) && clean(r.period) && clean(r.contract)) {
      Object.assign(job,{min:r.min,max:r.max,currency:clean(r.currency).toUpperCase(),
        period:clean(r.period,40),contract:clean(r.contract,40)})
    }
    result.push(job)
  }
  if (result.length && latest && Date.parse(today)-Date.parse(latest) > 30*day)
    notes.add('The latest listing in at least one sample is over 30 days old.')
  return result
}

function careerInput(name,s,raw,today,notes) {
  const known = terms(s.known)
  const monitor = name === 'qa-job-monitor'
  if (['cv-job-match','skill-gap-review'].includes(name) && !known.length)
    return missing('List your skills in the “known” field. Leave out your CV text.')
  if (name === 'skill-gap-review' && Array.isArray(s.offers)) {
    const offers = s.offers.map(arr => terms(arr)).filter(list => list.length)
    return offers.length ? {data:{known,offers}} : missing('No lists of requirements to compare.')
  }
  if (monitor && (s.before?.ids || s.after?.ids)) {
    const point = x => ({date:dateOf(x?.date),filter:clean(x?.filter),ids:terms(x?.ids,500)})
    const before = point(s.before), after = point(s.after)
    if (!before.date || !(before.date < after.date && after.date <= today) ||
        !before.filter || before.filter !== after.filter || !Array.isArray(s.before?.ids) || !Array.isArray(s.after?.ids))
      return missing('Check the dates and use the same filter for both QA samples.')
    if (Date.parse(today)-Date.parse(after.date) > 7*day) notes.add('The latest QA sample is over a week old.')
    return {data:{before,after}}
  }
  const trend = monitor || name === 'qa-market-trends'
  const values = trend ? s.after ?? s.jobs : s.jobs ?? s.after
  const remote = values == null
  const current = jobs(remote ? raw.jobs : values,remote,today,notes)
  if (!current.length) return missing('No valid IT listings. Check the source or the job listings file.')
  if (!remote && s.date != null) {
    const observed = dateOf(s.date)
    if (!observed || observed > today) return missing('Check the date of the job sample.')
    if (Date.parse(today)-Date.parse(observed) > 7*day) notes.add('The latest job sample is over a week old.')
  }
  if (name === 'qa-job-fetcher') return {data:{jobs:current}}
  const relevant = current.filter(j => qa.test(j.title))
  if (name === 'cv-job-match') return relevant.length ? {data:{jobs:relevant,known}} : missing('The sample contains no QA listings.')
  if (name === 'skill-gap-review') {
    const offers = relevant.map(j => j.skills).filter(a => a.length)
    return offers.length ? {data:{known,offers}} : missing('The QA listings include no requirements.')
  }
  if ((s.before == null) !== remote) return missing('Compare two samples from the same source.')
  const from = dateOf(remote ? raw.previousDate : s.from)
  const to = remote ? today : dateOf(s.to)
  if (remote && !raw.previousJobs) return missing('Provide an earlier sample from the same source.')
  if ((remote || monitor || s.from != null || s.to != null) && (!from || !to || from >= to || to > today))
    return missing('Provide samples from two different days, oldest first.')
  if (to && Date.parse(today)-Date.parse(to) > 7*day) notes.add('The latest job sample is over a week old.')
  const previous = jobs(remote ? raw.previousJobs : s.before,remote,from || today,notes)
  if (!previous.length) return missing('Provide an earlier sample from the same source.')
  const filter = remote ? 'Remotive · search=QA · limit=50' : clean(s.filter)
  if (monitor) {
    if (!filter) return missing('Enter the filter for both samples in the “filter” field.')
    const point = (date,list) => ({date,filter,ids:list.filter(j => qa.test(j.title)).map(j => j.id || j.url)})
    return {data:{before:point(from,previous),after:point(to,current)}}
  }
  const data = {before:previous,after:current,known,filter}
  if (from && to) Object.assign(data,{from,to})
  if (!known.length) notes.add('Provide a skills list to include CV matching in the comparison.')
  if (remote) notes.add('Pay calculations exclude free-text salary descriptions.')
  return {data}
}

function fred(csv) {
  if (typeof csv !== 'string') return []
  const [header,...lines] = csv.trim().split(/\r?\n/)
  if (!/^(?:observation_date|DATE),NASDAQCOM$/i.test(header)) return []
  const quotes = []
  for (const line of lines) {
    const m = /^(\d{4}-\d\d-\d\d),(\d+(?:\.\d+)?)$/.exec(line)
    if (m) quotes.push({name:'NASDAQ Composite',source:'FRED NASDAQCOM',currency:'PTS',date:m[1],close:Number(m[2])})
  }
  return quotes
}

function priceInput(name,s,raw,today,notes) {
  const brief = name === 'market-brief'
  const from = dateOf(s.from), to = dateOf(s.to)
  if ((s.from != null || s.to != null) && (!from || !to || to > today || Date.parse(to)-Date.parse(from) !== 7*day))
    return missing('Enter two closing dates seven days apart.')
  const good = n => Number.isFinite(n) && n > 0 && n <= 1e12
  const stale = date => {
    if (Date.parse(today)-Date.parse(date) > 7*day) notes.add('The latest pair of comparable prices is over a week old · '+displayDay(date))
  }
  if (brief && s.indices != null) {
    if (!from || !to) return missing('Enter the dates of the index readings.')
    const indices = rows(s.indices).filter(x => clean(x?.name) && clean(x?.source) && good(x.previous) && good(x.current))
      .map(x => ({name:clean(x.name),source:clean(x.source),previous:x.previous,current:x.current}))
    if (!indices.length) return missing('No comparable index readings.')
    stale(to)
    return {data:{from,to,indices}}
  }
  const series = new Map()
  for (const p of s.prices == null ? fred(raw.market) : rows(s.prices)) {
    const name = clean(p?.name), source = clean(p?.source), currency = clean(p?.currency).toUpperCase()
    const date = dateOf(p?.date)
    if (!name || !source || !/^[A-Z]{3}$/.test(currency) || !date || date > today || !good(p.close)) continue
    const key = JSON.stringify([name,source,currency])
    if (!series.has(key)) series.set(key,new Map())
    const values = series.get(key)
    values.set(date,values.has(date) && values.get(date)?.close !== p.close ? null :
      {name,source,currency,date,close:p.close})
  }
  let end = to, latest = ''
  for (const values of series.values()) for (const [date,item] of values) {
    if (!item) continue
    if (date > latest) latest = date
    if (!to && date > end && values.get(iso(Date.parse(date)-7*day))) end = date
  }
  if (!end) return missing('No comparable closing prices seven days apart.')
  const start = iso(Date.parse(end)-7*day)
  const prices = [], indices = []
  for (const values of series.values()) {
    const a = values.get(start), b = values.get(end)
    if (!a || !b) continue
    prices.push(a,b)
    indices.push({name:b.name+' ('+b.currency+')',source:b.source,previous:a.close,current:b.close})
  }
  if (!indices.length) return missing('No comparable closing prices for these dates.')
  if (indices.length < series.size || (!to && end < latest)) notes.add('Incomplete price pairs were skipped.')
  if (s.prices == null) notes.add('FRED · NASDAQCOM · PTS means index points.')
  stale(end)
  return {data:{from:start,to:end,...(brief ? {indices} : {prices})}}
}

function rss(xml, paper) {
  if (typeof xml !== 'string' || typeof DOMParser === 'undefined' || /<!DOCTYPE|<!ENTITY/i.test(xml)) return []
  const doc = new DOMParser().parseFromString(xml,'application/xml')
  if (doc.querySelector('parsererror')) return []
  const result = []
  for (const item of doc.querySelectorAll('item')) {
    const read = key => item.querySelector(key)?.textContent?.trim() || ''
    const url = publicLink(read('link'),paper ? 'arxiv.org' : 'openai.com')
    if (!url) continue
    const text = read('description').replace(/<[^>]{1,2048}>/g,' ')
    result.push({title:read('title'),url,date:read('pubDate') || read('dc\\:date'),text,
      source:paper ? 'arXiv cs.AI' : 'OpenAI',kind:paper ? 'paper' : 'vendor'})
  }
  return result
}

function articleInput(name,s,raw,today,notes) {
  const research = name === 'research-monitor', legacy = name === 'ai-research-radar'
  let records = rows(s.articles)
  if (s.articles == null) {
    const news = research ? [] : rss(raw.news,false)
    const papers = rss(raw.papers,true)
    if (!research && !news.length) notes.add('No valid OpenAI publications.')
    if (!papers.length) notes.add('No valid arXiv publications.')
    records = [...news,...papers]
  }
  const sources = terms(s.sources,200).map(x => x.toLowerCase())
  const ordered = []
  for (const a of records) {
    const date = dateOf(a?.date), url = publicLink(a?.url)
    if (!date || date > today || !url) continue
    const title = clean(a.title,500), source = clean(a.source), text = clean(a.text,legacy ? 2000 : 1200)
    if ((!legacy && (!title || !source)) || (legacy && !text) || (sources.length && !sources.includes(source.toLowerCase()))) continue
    let kind = clean(a.kind,50).toLowerCase()
    if (kind === 'study') kind = 'paper'
    if (research && !['paper','research','result','replication','independent'].includes(kind)) continue
    if (legacy) {
      if (['paper','research'].includes(kind)) kind = 'study'
      if (kind === 'independent') kind = 'replication'
      if (!['study','vendor','replication'].includes(kind)) kind = 'other'
      ordered.push({date,url,kind,text})
    } else ordered.push({date,url,source,title,kind,text,studyId:clean(a.studyId),limitations:clean(a.limitations,600)})
  }
  const seen = new Set(), articles = []
  let length = 0
  for (const item of ordered.sort((a,b) => b.date.localeCompare(a.date))) {
    if (seen.has(item.url)) continue
    if (legacy && articles.length >= 20 || length + JSON.stringify(item).length > 74000) {
      notes.add('Only the most recent sources fit within the input limit.')
      break
    }
    length += JSON.stringify(item).length + 1
    seen.add(item.url)
    articles.push(item)
  }
  if (!articles.length) return missing('No dated items with a valid HTTPS link.')
  if (Date.parse(today)-Date.parse(articles[0].date) > 7*day) notes.add('The latest item is over a week old · '+displayDay(articles[0].date))
  if (legacy) return {data:articles}
  const data = {articles}
  if (name === 'signal-filter') {
    data.to = s.to == null ? today : dateOf(s.to)
    if (!data.to || data.to > today) return missing('Check the end date of the week.')
    if (!articles.some(a => a.text && a.date <= data.to && Date.parse(data.to)-Date.parse(a.date) < 7*day))
      return missing('No items with descriptions for the selected week.')
    if (s.limit != null) {
      if (!Number.isInteger(s.limit) || s.limit < 3 || s.limit > 7) return missing('Choose a limit of 3 to 7 items.')
      data.limit = s.limit
    }
  }
  if (name === 'horizon-impact') {
    data.assumptions = rows(s.assumptions).map(x => ({name:clean(x?.name),keywords:terms(x?.keywords,80)}))
      .filter(x => x.name && x.keywords.length && x.keywords.length <= 20)
    if (!data.assumptions.length || data.assumptions.length > 20)
      return missing('Add Horizon 365 assumptions and keywords in the “assumptions” field.')
  }
  return {data}
}

export function marketInput(name,snapshot={},raw={},now=new Date()) {
  const notes = new Set()
  try {
    const today = iso(now)
    const root = snapshot && typeof snapshot === 'object' ? snapshot : {}
    const specific = Object.hasOwn(root,name) ? root[name] : null
    const s = Array.isArray(specific) ? {...root,articles:specific} : {...root,...specific}
    const result = career.has(name) ? careerInput(name,s,raw || {},today,notes)
      : radar.has(name) ? articleInput(name,s,raw || {},today,notes)
      : ['market-monitor','market-brief'].includes(name) ? priceInput(name,s,raw || {},today,notes)
      : missing('Unknown source profile.')
    if (result.missing) return result
    const data = result.data
    if (Object.values(data).some(x => Array.isArray(x) && x.length > 1000) ||
        JSON.stringify(data).length > (['market-brief','qa-job-monitor','skill-gap-review'].includes(name) ? 60000 : 95000))
      return missing('The sample is too large. Narrow the selection and try again.')
    return notes.size ? {data,warning:[...notes].join(' ')} : {data}
  } catch {
    return missing('Could not read the source data. Check the format and dates.')
  }
}
