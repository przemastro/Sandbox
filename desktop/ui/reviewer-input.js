// Read-only preflight shared by diagnostics and collection. The isolated skill
// validates its contract again before preparing any content for the reviewer.
const field=(s,max)=>typeof s==='string'&&s.length<=max&&!!s.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g,'').trim()
const date=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&!s.startsWith('0000')&&
 Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s
function citation(s){
 if(!field(s,500)||!/^https:\/\/[a-z0-9.-]+(?::\d{1,5})?(?:\/[^\s\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069\\<>"?#]*)?$/i.test(s)||/%(?![a-f0-9]{2})/i.test(s))return
 try{
  const url=new URL(s)
  if(url.port==='0'||url.hostname.length>253||!url.hostname.split('.').every(label=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)))return
  return url.href
 }catch{}
}
const article=a=>field(a?.title,200)&&field(a.text,8000)
const list=(v,max,test)=>v===undefined||Array.isArray(v)&&v.length<=max&&v.every(test)
const evidence=e=>field(e?.source,120)&&field(e.origin,120)&&citation(e.url)&&field(e.finding,600)&&
 (e.limitations===undefined||field(e.limitations,300))&&['supports','contradicts','qualifies','context'].includes(e.relation)
const claim=c=>field(c?.text,400)&&(c.kind===undefined||['fact','opinion','forecast'].includes(c.kind))&&list(c.evidence,3,evidence)

export function reviewerInput(name,input){
 if(name==='article-review'&&article(input)&&
   (input.date===undefined||date(input.date))&&(input.url===undefined||citation(input.url))&&
   (input.source===undefined||field(input.source,120))&&list(input.claims,8,claim))return {data:input}
 if(name==='critical-briefing'&&Array.isArray(input?.articles)){
  const rows=input.articles
  if(rows.length>=2&&rows.length<=8&&rows.every(a=>article(a)&&field(a.source,120)&&date(a.date)&&citation(a.url)&&
   (a.origin===undefined||typeof a.origin==='string'&&a.origin.length<=120)&&
   (a.limitations===undefined||typeof a.limitations==='string'&&a.limitations.length<=300))&&
   new Set(rows.map(a=>citation(a.url))).size===rows.length)return {data:input}
 }
 return {missing:'Provide approved local material matching the Reviewer example for this skill.'}
}
