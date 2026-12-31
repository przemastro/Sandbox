import {annual} from './archive.mjs'
const blue='#1763ae', green='#00806c'
const fmt = x => x.toLocaleString('pl-PL',{maximumFractionDigits:2})
const line = (x,y,u,v,c='#dce6ee') => `<path d="M${x} ${y}L${u} ${v}" stroke="${c}" stroke-width="1.6"/>`
const label = (x,y,t,align='middle') => `<text x="${x}" y="${y}" text-anchor="${align}">${t}</text>`
const key = (c,s) => `<span style="color:${c}">● ${s}</span> `
// The pinned worker also supports multi-board input. Only accept its JJ measurements.
export function summary(output,samples){
  if(!Array.isArray(output)||!output.length||output.length!==samples.length)throw Error('Missing measurements')
  const rows=output.map(({date,jj},i)=>{
    const expected=samples[i]
    if(date!==expected.date||!/^\d{4}-\d{2}-\d{2}$/.test(date)||jj.it!==expected.jj.it||
       jj.qa!==expected.jj.qa||jj.share!==100*jj.qa/jj.it)throw Error('Unexpected measurement')
    return {date,jj:{it:jj.it,qa:jj.qa,share:jj.share}}
  })
  const end=rows.at(-1),prev=rows.at(-2),base=rows[0]
  const notes=['Just Join IT · '+end.date+' · IT '+fmt(end.jj.it)+' · QA '+fmt(end.jj.qa)+' · udział QA '+fmt(end.jj.share)+'%']
  const delta=n=>(n>0?'+':'')+fmt(n)
  if(!prev)notes.push('Pierwszy pomiar. Porównanie będzie dostępne po kolejnym dniu pomiarowym.')
  else{
    notes.push('Zmiana względem '+prev.date+' · IT '+delta(end.jj.it-prev.jj.it)+' · QA '+delta(end.jj.qa-prev.jj.qa)+' · udział QA '+delta(end.jj.share-prev.jj.share)+' p.p.')
    for(const row of rows){
      row.jj.itIndex=100*row.jj.it/base.jj.it
      if(base.jj.qa)row.jj.qaIndex=100*row.jj.qa/base.jj.qa
    }
  }
  return {rows,notes,base:base.date}
}
export function combined(output,data,uniqueBase){
  const archive=data.archive??[]
  const daily=data.samples.length?summary(output.rows,data.samples):{rows:[],notes:[]}
  if(!archive.length)return daily
  if(data.samples.length&&(!Array.isArray(output.history)||output.history.length!==archive.length||
     archive.some(({week,qa},i)=>week!==output.history[i].week||qa!==output.history[i].qa)))throw Error('Unexpected weekly observations')
  const weekly=annual(archive,uniqueBase)
  return {...daily,weekly}
}
export function render({rows,notes,base,weekly}) {
  const colors=[blue,green]
  const end = rows.at(-1)
  function panel(title,metric) {
    const index = metric==='index'
    const suffix = metric==='share'?'%':''
    const metrics=index?(rows[0].jj.qa?['itIndex','qaIndex']:['itIndex']):[metric]
    const series=metrics.map(m=>rows.map(r=>r.jj[m]))
    const top = Math.max(1,...series.flat().filter(Number.isFinite))*1.22
    const width = 498/rows.length
    const y = v => 197-180*v/top
    let svg = ''
    for (let i=0;i<=3;i++) {
      const n = i*top/3
      svg += line(60,y(n),558,y(n))+label(53,y(n)+4,fmt(Math.round(n*10)/10)+suffix,'end')
    }
    rows.forEach((r,i)=>{
      if (i===rows.length-1 || (rows.length-1-i)%Math.ceil(rows.length/5)===0)
        svg+=label(60+width*(i+.5),218,r.date.slice(5).split('-').reverse().join('.'))
    })
    let legend=''
    series.forEach((values,j)=>{
      const color=colors[j], name='Just Join IT'+(index?(j===0?' IT':' QA'):'')
      const now=values.at(-1)
      legend+=key(color,name+' · '+(fmt(now)+suffix))
      values.forEach((v,i)=>{
        if(v==null)return
        const w=Math.min(80,width*.38), x=60+width*(i+.5)
        const tip='<title>'+rows[i].date+' · '+name+' · '+fmt(v)+suffix+'</title>'
        if(index){
          if(i && values[i-1]!=null) svg+=line(x-width,y(values[i-1]),x,y(v),color)
          svg+=`<circle cx="${x}" cy="${y(v)}" r="${7-j*1.6}" fill="${color}">${tip}</circle>`
        } else {
          const left=x-w/2
          svg+=`<rect x="${left}" y="${y(v)}" width="${w}" height="${197-y(v)}" fill="${color}">${tip}</rect>`
          if(width>132)svg+=label(left+w/2,y(v)-7,fmt(v)+suffix)
        }
      })
    })
    return `<section><h2>${title}</h2><div>${legend}</div><svg viewBox="0 0 570 230">${svg}</svg></section>`
  }
  return `<!doctype html><html lang="pl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Career Assistant · QA i IT</title><style>
  body{margin:3% auto;padding:0 3%;max-width:1600px;background:#eff4f8;color:#19354b;font:15px/1.5 system-ui}
  h1,h2,p{margin:4px 0 9px}h2{font-size:19px}b{letter-spacing:2px;color:#22618b}
  main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,480px),1fr));gap:15px}
  section{background:white;border-radius:14px;padding:18px;min-width:0;break-inside:avoid}
  .wide{grid-column:1/-1}.scroll{overflow:auto}span{font-size:13px;font-weight:650;margin-right:13px;white-space:nowrap}
  svg{display:block;width:100%;margin-top:12px}text{fill:#294458;font:12px system-ui}.wide text{font:10px system-ui}
  table{width:100%;border-collapse:collapse;text-align:right}td,th{padding:5px;border-bottom:1px solid #e1e9ef}th:first-child{text-align:left}section.wide h2{margin-top:22px}.wide p{max-width:105ch}summary{cursor:pointer;color:#1763ae}
  </style><b>CAREER ASSISTANT &nbsp; / &nbsp; Just Join IT</b><h1>Just Join IT · oferty QA</h1>
  <main>${weekly?.html||''}${end?`<div class="wide"><h2>Pomiary dzienne · QA na tle IT</h2><p>${notes.join('<br>')}</p></div>${panel('01 · Wszystkie pozycje IT','it')}${panel('02 · Pozycje QA','qa')}
  ${panel('03 · Udział QA w IT','share')}${rows.length>1?panel('04 · Dynamika · '+base+' = 100','index'):''}`:'<p>'+notes.join('<br>')+'</p>'}</main>
  <p>Just Join IT · Testing, wszystkie lokalizacje. Jedno ogłoszenie może obejmować wiele lokalizacji.</p></html>`
}
