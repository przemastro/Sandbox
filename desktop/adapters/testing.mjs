const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Warsaw'})
const ordinal=t=>Date.parse(day.format(t))/86400000
const instant=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(s)?Date.parse(s):NaN

// Read only the public page's embedded listing metadata. Never evaluate scripts.
export function listings(html){
 const text=html.replaceAll('\\"','"')
 return text.split('"expiredAt":').slice(1).map((part,i,parts)=>{
  const guid=part.match(/"guid":"([a-zA-Z0-9-]{8,80})"/)?.[1]
  const before=i?parts[i-1]:text.split('"expiredAt":',1)[0]
  const area=part.split('"multilocation":[',2)[1]?.split(']',1)[0]
  const locations=area===undefined?null:Math.max(1,area.split('"slug":').length-1)
  return {guid,locations,start:instant(before.slice(-500).match(/"publishedAt":"([^"]+)"/)?.[1]),end:instant(part.match(/^"([^"]+)"/)?.[1])}
 })
}
export function summarize(rows,total,now,issue=null,terminal=false){
 const ids=new Map(),base=ordinal(now)
 for(const r of rows){
  if(!r.guid||!(r.start<=now&&now<r.end)){issue||='invalid_record';continue}
  if(ids.has(r.guid))issue||='duplicate'
  ids.set(r.guid,r)
 }
 const valid=[...ids.values()]
 const locations=valid.reduce((sum,r)=>sum+(r.locations||0),0)
 const complete=!issue&&terminal&&total>0&&valid.every(r=>r.locations)&&locations===total
 const result={asOf:day.format(now),total,locations,records:rows.length,unique:ids.size,complete,issue:issue||(!complete?'coverage':null)}
 if(!valid.length)return result
 // Two disjoint, completed Warsaw weeks relative to the observation.
 const weeks=[0,7].map(offset=>valid.filter(r=>{
  const age=base-ordinal(r.start)
  return age>offset&&age<=offset+7
 }).length)
 result.activePublications=weeks
 for(const n of [7,14]){
  const expires=valid.filter(r=>ordinal(r.end)-base<=n).length
  result['observedExpiry'+n]=expires
  if(!complete)continue
  result['expires'+n]=expires
  result['remaining'+n]=ids.size-expires
  if(weeks.every(Boolean)){
   result['incoming'+n]=Math.round((weeks[0]+weeks[1])*n/14)
   result['range'+n]=[Math.min(...weeks)*n/7,Math.max(...weeks)*n/7]
  }
 }
 return result
}
export async function scan(browser,total,signal,limit=30){
 const rows=[],now=Date.now(),url='https://justjoin.it/job-offers/all-locations/testing'
 let issue=null,terminal=false
 try{
  const page=await browser.newPage({javaScriptEnabled:false,serviceWorkers:'block'})
  await page.route('**/*',route=>route.request().resourceType()==='document'&&route.request().url().startsWith(url)?route.continue():route.abort())
  for(let n=1;n<=Math.min(limit,Math.ceil(total/50));n++){
   signal.throwIfAborted()
   if(Date.now()-now>90000){issue='timeout';break}
   const target=url+(n===1?'':'?page='+n)
   const response=await page.goto(target,{waitUntil:'domcontentloaded',timeout:12000})
   if(!response?.ok()||page.url()!==target){issue='page_unavailable';break}
   const count=Number((await page.title()).match(/Testing\s*-\s*([\d ]+) job offers/i)?.[1]?.replaceAll(' ',''))
   if(count!==total){issue='counter_changed';break}
   const html=await response.text()
   const batch=listings(html)
   const links=[...html.matchAll(/href="[^"]*?page=(\d+)"/g)].map(m=>Number(m[1]))
   terminal=!links.some(x=>x>n)&&(n===1||links.includes(n-1))
   rows.push(...batch)
   if(!batch.length||batch.length>50||(!terminal&&batch.length!==50)){issue='page_size';break}
   if(new Set(rows.map(r=>r.guid)).size!==rows.length){issue='duplicate_or_missing_id';break}
   if(terminal)break
  }
 }catch{signal.throwIfAborted();issue='scan_failed'}
 return summarize(rows,total,now,issue,terminal)
}
