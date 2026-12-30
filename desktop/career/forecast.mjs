// Five labelled positions per month. A missing position is never a zero.
export const slot=week=>Number(week.slice(0,4))*60+(Number(week.slice(5,7))-1)*5+Number(week.at(-1))-1
const key=i=>Math.floor(i/60)+'-'+String(1+Math.floor(i%60/5)).padStart(2,'0')+'-'+(i%5+1)
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length
const mae=e=>mean(e.map(Math.abs))
const count=n=>Math.max(0,Math.round(n))
export function projection(rows,h){
 const recent=rows.slice(-5),end=recent.at(-1)
 if(recent.length<5||slot(end.week)-slot(recent[0].week)>8)return null
 const times=recent.map(r=>slot(r.week)-slot(end.week)),center=mean(times)
 const slope=recent.reduce((s,r,i)=>s+r.qa*(times[i]-center),0)/times.reduce((s,t)=>s+(t-center)**2,0)
 return {week:key(slot(end.week)+h),flat:end.qa,trend:count(end.qa+h*slope/2)}
}
export function forecast(rows,h){
 const next=projection(rows,h)
 if(!next)return null
 const actual=new Map(rows.map(r=>[r.week,r.qa]))
 const trend=[],flat=[],adaptive=[]
 for(let i=5;i<rows.length;i++){
  const p=projection(rows.slice(0,i),h)
  if(!p||!actual.has(p.week))continue
  // Only previously resolved targets can inform the choice at this origin.
  const known=adaptive.filter(t=>t.week<=rows[i-1].week)
  const useTrend=known.length>=6&&mae(known.map(t=>t.trend))<mae(known.map(t=>t.flat))
  const y=actual.get(p.week)
  trend.push(y-p.trend)
  flat.push(y-p.flat)
  adaptive.push({week:p.week,trend:y-p.trend,flat:y-p.flat,error:y-(useTrend?p.trend:p.flat)})
 }
 if(flat.length<10)return null
 const errors=adaptive.map(t=>t.error)
 const radius=errors.map(Math.abs).sort((a,b)=>a-b)[Math.ceil(.8*errors.length)-1]
 const model=mae(trend)<mae(flat)?'trend':'flat'
 const qa=next[model]
 return {week:next.week,qa,model,n:flat.length,baseline:mae(flat),trend:mae(trend),rolling:mae(errors),
  low:count(qa-radius),high:qa+radius,radius}
}
export function calibration(value,archive){
 if(value===undefined)return
 const {week,unique,total}=value??{}
 if(!Number.isSafeInteger(unique)||!Number.isSafeInteger(total)||unique<=0||total<unique||
    !archive.some(r=>r.week===week&&r.qa===total))throw Error('Invalid unique listing calibration')
 return {week,unique,total}
}
