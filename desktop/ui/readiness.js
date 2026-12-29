// Fixed Playwright examples. The renderer and the offline runner share one list
// of operations. No code or executable instructions are accepted from the UI.
const topics=[
 ['saved state','After saving, reload the page and check the value that was read back.'],
 ['exact assertions','Replace a partial text match with an exact check of the expected value.'],
 ['record selection','Select the record that should have changed and check its new state.'],
 ['operation results','Check the final state even when a success message appears.'],
 ['unintended changes','After the action, also check a value that should remain unchanged.']
]
// Each scene defines a one-click transition. Normal and broken states differ
// in exactly one observable field. A cosmetic variant changes only its CSS.
const scenes=[
 [0,'Theme','save','Saving the dark theme should keep it active after reload. The bug restores the light theme. The saved banner survives a reload in both versions.','theme','Dark','Light','status','Saved'],
 [0,'Settings','apply','The selected language should remain English after reload. The bug restores Spanish. Both versions still show the saved banner.','lang','EN','ES','status','Saved'],
 [1,'Cart','add','The cart should contain 2 items. The bug changes the count to 12.','count','2','12'],
 [1,'Shipping','estimate','Shipping should cost 5 credits. The broken calculator shows 15 credits.','price','5 credits','15 credits'],
 [2,'Tasks','finish-2','Task 2 should be complete. Task 1 is already complete. The bug leaves task 2 open.','task-2','Done','Open','task-1','Done'],
 [2,'Tickets','close-41','Ticket 41 should close. Ticket 14 is already closed. The bug leaves ticket 41 open.','ticket-41','Closed','Open','ticket-14','Closed'],
 [3,'Coupon','redeem','The coupon should reduce the total from 100 to 80 credits. The broken version confirms the discount but leaves the total unchanged.','total','80 credits','100 credits','notice','Discount applied'],
 [3,'Files','delete','The file count should drop from 4 to 3. The broken version confirms deletion but still shows 4 files.','files','3','4','notice','Deleted'],
 [4,'Channels','mute-a','Muting channel A should keep channel B active. The bug mutes both channels.','channel-b','Active','Muted','channel-a','Muted'],
 [4,'Inventory','clear-A','Clearing shelf A should leave 6 items on shelf B. The bug clears both shelves.','shelf-B','6','0','shelf-A','0']
]

function script(scene,precise){
 const [topic,,button,,field,value,,other,unchanged]=scene
 const ops=[['click',button]]
 if(topic===0)ops.push(['reload'])
 if(topic===4)ops.push(['toHaveText',other,unchanged])
 if(precise)ops.push(['toHaveText',field,value])
 else if(topic===1)ops.push(['toContainText',field,value])
 else if(topic!==4)ops.push(['toHaveText',other,unchanged])
 return ops
}

function snippet(ops){
 return ops.map(([method,id,value])=>{
  if(method==='reload')return 'await page.reload();'
  const node="page.getByTestId('"+id+"')"
  return method==='click'?'await '+node+'.click();':
   "await expect("+node+")."+method+"('"+value+"');"
 }).join('\n')
}

function simulate(scene,ops,version){
 const [topic,,button,,field,value,broken,other,unchanged]=scene
 const state=new Map()
 const bad=version==='broken'
 for(const [method,id,expected] of ops){
  if(method==='click'){
   if(id!==button)throw Error('Unknown button')
   // All selectors are test ids, independent of presentation and layout.
   const node=text=>({text,style:version==='restyled'?'compact':'default'})
   state.set(field,node(bad&&topic!==0?broken:value))
   if(other)state.set(other,node(unchanged))
  }else if(method==='reload'){
   state.get(field).text=bad?broken:value
  }else{
   const text=state.get(id)?.text
   if(text===undefined)throw Error('Unknown element')
   if(method==='toHaveText'&&text!==expected)return false
   if(method==='toContainText'&&!text.includes(expected))return false
   if(!['toHaveText','toContainText'].includes(method))throw Error('Unknown assertion')
  }
 }
 return true
}

function shuffle(items,random){
 const copy=items.slice()
 for(let n=copy.length-1;n>0;n--){
  const j=Math.floor(random()*(n+1))
  const a=copy[n];copy[n]=copy[j];copy[j]=a
 }
 return copy
}
export function reviewBenchmark(random=Math.random){
 const good=shuffle([true,true,true,true,true,false,false,false,false,false],random)
 return shuffle(scenes,random).map((scene,i)=>{
  const ops=script(scene,good[i])
  const [clean,broken,restyled]=['clean','broken','restyled'].map(v=>simulate(scene,ops,v))
  if(!clean||!restyled||broken===good[i])throw Error('Inconsistent exercise set')
  return {title:scene[1],goal:scene[3],topic:scene[0],code:snippet(ops),
   clean,broken,restyled,solution:snippet(script(scene,true))}
 })
}

// Decisions are "accept", "reject" or absent. Missing answers carry no score.
export function scoreReview(cases,choices){
 if(cases.length!==10||cases.filter(c=>c.broken).length!==5)throw Error('Incomplete exercise set')
 const result={rated:0,weakRated:0,found:0,rejected:0,misses:topics.map(()=>0)}
 cases.forEach(({topic,broken},i)=>{
  const decision=choices[i]
  if(decision==null)return
  if(!['accept','reject'].includes(decision))throw Error('Unknown decision')
  result.rated++
  if(broken){
   result.weakRated++
   if(decision==='reject')result.found++
   else result.misses[topic]++
  }else if(decision==='reject')result.rejected++
 })
 return result
}

export function readinessReview(result,previous){
 if(!result||result.rated<10)return 'Pending review. Complete all 10 decisions to compare results.'
 const recurring=result.misses.findIndex((n,i)=>n&&previous?.misses[i])
 const index=recurring>=0?recurring:result.misses.indexOf(Math.max(...result.misses))
 if(result.misses[index])return (recurring>=0?'Recurring issue':'Practice area')+' — '+topics[index][0]+'. Missed weak tests in this category · '+result.misses[index]+'.'
 if(result.rejected)return 'Valid tests rejected · '+result.rejected+'. Identify the assertion that would catch the defect.'
 return 'Every decision was correct. Try to repeat that result on the next set.'
}
export function weeklyExperiment(result,previous){
 if(!result||result.rated<10)return 'Start with a complete review of all 10 examples.'
 const repeat=result.misses.findIndex((n,i)=>n&&previous?.misses[i])
 const i=repeat>=0?repeat:result.misses.indexOf(Math.max(...result.misses))
 if(result.misses[i])return topics[i][1]+' For both examples in this category, identify an assertion that passes only in the correct version. Aim for 2 out of 2.'
 if(result.rejected)return 'Before rejecting a test, predict each assertion’s result on both versions. On your next attempt, aim for at most '+(result.rejected-1)+(result.rejected===2?' false rejection':' false rejections')+' and all 5 weak tests identified.'
 return 'Review another set without hints. Aim to identify all 5 weak tests with zero false rejections.'
}

const storageKey='asqo.readiness.monthly.v1'
function monthOf(date){return date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')}
export function nextReview(month){
 const [year,m]=month.split('-').map(Number)
 const day=new Date(year,m,1)
 day.setDate(1+(8-day.getDay())%7)
 return day
}
function snapshot(month,{found,rejected,misses}){
 return {month,rated:10,found,rejected,misses:[...misses]}
}
export function readMonthly(storage){
 const data=JSON.parse(storage.getItem(storageKey)||'[]')
 if(!Array.isArray(data))throw Error('History unavailable')
 const rows=[]
 for(const x of data){
  if(!x||typeof x.month!=='string'||!/^20\d\d-(0[1-9]|1[0-2])$/.test(x.month)||x.month<=rows.at(-1)?.month||
   ![x.found,x.rejected].every(v=>Number.isInteger(v)&&v>=0&&v<=5)||
   !Array.isArray(x.misses)||x.misses.length!==topics.length||
   !x.misses.every(v=>Number.isInteger(v)&&v>=0&&v<=2)||x.misses.reduce((a,b)=>a+b,0)!==5-x.found)throw Error('Invalid history')
  rows.push(snapshot(x.month,x))
 }
 return rows
}
export function addMonthly(storage,date,score){
 if(score.rated!==10)return false
 const rows=readMonthly(storage)
 if(rows.length&&date<nextReview(rows.at(-1).month))return false
 rows.push(snapshot(monthOf(date),score))
 storage.setItem(storageKey,JSON.stringify(rows))
 return true
}

export function mountReadiness(container,{enabled,storage,halted}){
 const doc=container.ownerDocument||document
 function element(parent,tag,text='',cls=''){
  const node=doc.createElement(tag)
  if(cls)node.className=cls
  node.textContent=text
  parent.append(node)
  return node
 }
 const box=element(container,'details','','h365')
 element(box,'summary','Horizon 365 · Playwright test review')
 const note=element(box,'div','','h365-note')
 note.setAttribute('role','status')
 const body=element(box,'section')
 const blocked=()=>halted()||!enabled()
 function refresh(){
  const disabled=blocked()
  body.inert=disabled
  note.textContent=disabled?'Review unavailable. Make sure the profile is enabled and the Hub is running.':''
 }
 function button(parent,title,action,primary=false){
  const btn=element(parent,'button',title,primary?'primary':'secondary')
  btn.type='button'
  btn.onclick=()=>{refresh();if(!body.inert&&body.contains(btn))action()}
  return btn
 }
 function heading(title){
  body.replaceChildren()
  const h=element(body,'h3',title)
  h.tabIndex=-1
  if(box.open)h.focus()
 }
 function actions(){return element(body,'div','','am-actions')}
 function summary(row){
  const month=new Date(row.month+'-01').toLocaleDateString('en-GB',{month:'long',year:'numeric',timeZone:'UTC'})
  return month+' · weak tests identified '+row.found+'/5 · valid tests rejected '+row.rejected+'/5'
 }
 function history(){
  try{return readMonthly(storage)}catch{
   element(body,'div','History unavailable. You can still practise locally without saving.','h365-note')
   return []
  }
 }
 function overview(){
  heading('Will the test catch the defect?')
  element(body,'div','Review 10 tests without AI assistance or running code. All 10 pass on the correct version. Five miss the defect. The answer key appears at the end.')
  element(body,'p','A local simulator models clicks and assertions using predefined examples and synthetic data. Only your review decisions count towards your score.','am-hint')
  const rows=history(),last=rows.at(-1),due=last&&nextReview(last.month)
  if(last){
   element(body,'strong','First complete review · '+summary(rows[0]))
   if(rows.length>1)element(body,'div','Latest review · '+summary(last))
   element(body,'p',readinessReview(last,rows.at(-2)),'am-hint')
   element(body,'div','Weekly exercise · '+weeklyExperiment(last,rows.at(-2)))
   const list=element(body,'details')
   element(list,'summary','Monthly history')
   for(const row of rows)element(list,'div',summary(row))
   element(body,'p',new Date()>=due?'Your next monthly review is due.':'Next review available from '+due.toLocaleDateString('en-GB')+'. Earlier attempts are for practice and cannot be saved.','am-hint')
  }else element(body,'div','No complete score yet. Review pending.')
  element(body,'p','After a complete review, you can save monthly totals locally. Individual decisions stay in this session.','am-hint')
  button(actions(),due&&new Date()<due?'Practise again':'Start review',start,true)
 }
 function start(){
  const cases=reviewBenchmark()
  const answers=Array(10).fill(null)
  let index=0
  function page(){
   const current=cases[index]
   heading('Test '+(index+1)+' of 10 · '+current.title)
   const meter=element(body,'progress')
   meter.max=10;meter.value=answers.filter(Boolean).length
   meter.setAttribute('aria-label','Tests reviewed')
   element(body,'div',current.goal)
   element(body,'pre',current.code)
   element(body,'strong','Will this test catch the defect?')
   const choices=actions()
   for(const [key,text] of [['accept','Yes, accept'],['reject','No, reject'],[null,'Skip']]){
    const choice=button(choices,text,()=>{
     answers[index]=key
     if(++index===10)confirmReview()
     else page()
    })
    choice.setAttribute('aria-pressed',String(key!==null&&key===answers[index]))
   }
   const nav=actions()
   if(index)button(nav,'Back',()=>{index--;page()})
   button(nav,'Exit without saving',overview)
  }
  function confirmReview(){
   const rated=answers.filter(Boolean).length
   heading('Reviewed '+rated+' of 10')
   element(body,'div',rated===10?'Decisions are final once you reveal the answer key.':'Skipped tests receive no score. Incomplete reviews cannot be saved.')
   const nav=actions()
   button(nav,'Show results',results,true)
   button(nav,'Back to questions',()=>{index=Math.max(0,answers.indexOf(null));page()})
  }
  function results(){
   const result=scoreReview(cases,answers)
   heading('Your review · '+result.rated+'/10 rated')
   const correctRated=result.rated-result.weakRated
   const tally=(n,total)=>total?n+' of '+total:'no data'
   element(body,'div','Weak tests identified · '+tally(result.found,result.weakRated))
   element(body,'div','Valid tests rejected · '+tally(result.rejected,correctRated))
   element(body,'div','Unanswered · '+(10-result.rated))
   element(body,'p','Simulation results · 10/10 passed on the correct version, 5/10 caught the defect and 10/10 passed after restyling.','am-hint')
   const rows=history(),last=rows.at(-1)
   if(rows.length)element(body,'div','Baseline · '+summary(rows[0]))
   if(rows.length>1)element(body,'div','Previous review · '+summary(last))
   element(body,'h4','Readiness review')
   element(body,'div',readinessReview(result,last))
   element(body,'p','This small sample measures one skill. It cannot establish overall career readiness or the pace of AI adoption.','am-hint')
   element(body,'h4','One exercise for this week')
   element(body,'div',weeklyExperiment(result,last))
   const nav=actions()
   if(result.rated===10&&(!last||new Date()>=nextReview(last.month))){
    const save=button(nav,'Save monthly score',()=>{
     try{save.textContent=addMonthly(storage,new Date(),result)?'Saved locally':'Score already saved';save.disabled=true}
     catch{save.textContent='Could not save. Try again'}
    },true)
   }
   button(nav,'Back to summary',overview)
   element(body,'h4','Answer key and explanations')
   cases.forEach((c,i)=>{
    const choice=answers[i],correct=choice===(c.broken?'reject':'accept')
    const line=element(body,'details')
    element(line,'summary',(i+1)+'. '+c.title+' · '+(!choice?'skipped':correct?'correct':'incorrect')+' · '+(c.broken?'misses the defect':'catches the defect'))
    element(line,'div',c.goal)
    element(line,'pre',c.code)
    element(line,'div',topics[c.topic][1])
    if(c.broken)element(line,'pre',c.solution)
   })
  }
  page()
 }
 box.addEventListener('toggle',refresh)
 overview()
 refresh()
 return refresh
}
