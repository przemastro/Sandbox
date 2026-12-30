const blue='#1763ae', green='#00806c', purple='#6830a8', orange='#dc791b'
const fmt = x => x.toLocaleString('pl-PL',{maximumFractionDigits:2})
const line = (x,y,u,v,c='#dce6ee') => `<path d="M${x} ${y}L${u} ${v}" stroke="${c}" stroke-width="1.6"/>`
const label = (x,y,t,align='middle') => `<text x="${x}" y="${y}" text-anchor="${align}">${t}</text>`
const key = (c,s) => `<span style="color:${c}">● ${s}</span> `
const names = ['Just Join IT','Pracuj.pl']
const colors = [blue,green,purple,orange]
const sources = ['jj','pracuj']
export function render({rows,notes,history,scenario,base,uniqueRatio}) {
  const end = rows.at(-1)
  function panel(title,metric) {
    const index = metric==='index'
    const suffix = metric==='share'?'%':''
    const series = index ? ['itIndex','qaIndex'].flatMap(m=>sources.map(k=>rows.map(r=>r[k]?.[m]))) :
      sources.map(k=>rows.map(r=>r[k]?.[metric]))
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
      const color=colors[j], name=names[j%2]+(index?(j<2?' IT':' QA'):'')
      const now=values.at(-1)
      legend+=key(color,name+' · '+(now==null?'—':fmt(now)+suffix))
      values.forEach((v,i)=>{
        if(v==null)return
        const w=Math.min(80,width*.38), x=60+width*(i+.5)
        const tip='<title>'+rows[i].date+' · '+name+' · '+fmt(v)+suffix+'</title>'
        if(index){
          if(i && values[i-1]!=null) svg+=line(x-width,y(values[i-1]),x,y(v),color)
          svg+=`<circle cx="${x}" cy="${y(v)}" r="${7-j*1.6}" fill="${color}">${tip}</circle>`
        } else {
          const left=x+(j?0.04:-1.04)*w
          svg+=`<rect x="${left}" y="${y(v)}" width="${w}" height="${197-y(v)}" fill="${color}">${tip}</rect>`
          if(width>132)svg+=label(left+w/2,y(v)-7,fmt(v)+suffix)
        }
      })
    })
    return `<section><h2>${title}</h2><div>${legend}</div><svg viewBox="0 0 570 230">${svg}</svg></section>`
  }
  let past=''
  if(history.length || scenario.length){
    const all=[...history,...scenario], max=Math.max(1,...all.map(h=>h.qa))
    let bars='',dots=''
    const y=n=>243-198*n/max
    const week=h=>h.week || h.date.slice(0,7)+'-'+Math.ceil(Number(h.date.slice(8))/7)
    all.forEach((h,i)=>{
      const x=27+i*27, id=week(h,i), [year,month,w]=id.split('-')
      const title=(h.date||id)+' · '+h.qa+(h.estimate==null?'':' · ok. '+h.estimate)
      bars+=`<rect x="${x-10}" y="${y(h.qa)}" width="20" height="${243-y(h.qa)}" fill="${h.date?orange:blue}"><title>${title}</title></rect>`
      bars+=label(x,y(h.qa)-7,h.qa)+label(x,262,['','I','II','III','IV','V'][w])
      if(!i || week(all[i-1],i-1).slice(0,7)!==id.slice(0,7))
        bars+=label(x-9,282,month+'/'+year.slice(2),'start')
      if(h.estimate!=null){
        const prev=all[i-1]?.estimate
        if(prev!=null)dots+=line(x-27,y(prev),x,y(h.estimate),purple)
        dots+=`<circle cx="${x}" cy="${y(h.estimate)}" r="4" fill="${purple}" stroke="white"><title>${title}</title></circle>`
      }
    })
    past=`<section class="wide"><h2>Just Join IT · Testing · ${history.length} odczytów archiwalnych</h2>
      ${key(blue,'Licznik')}${key(purple,'Szacowane unikalne')}${key(orange,'Prognoza')}
      <div class="scroll"><svg style="min-width:${all.length*24}px" viewBox="0 0 ${all.length*27+54} 300">${bars+dots}</svg></div>
      <p>Archiwum i bieżący odczyt pochodzą z osobnych pomiarów. Kolejne zapisane tygodnie, z pominięciem luk. ${uniqueRatio?'Historyczny szacunek zakłada stały udział '+fmt(uniqueRatio*100)+'% unikalnych ogłoszeń.':''}
      ${scenario.map(h=>h.date+' · '+h.qa+' pozycji, ok. '+h.estimate+' unikalnych.').join(' ')}</p></section>`
  }
  return `<!doctype html><html lang="pl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Career Assistant · QA i IT</title><style>
  body{margin:3% auto;padding:0 3%;max-width:1220px;background:#eff4f8;color:#19354b;font:15px/1.5 system-ui}
  h1,h2,p{margin:4px 0 9px}h2{font-size:19px}b{letter-spacing:2px;color:#22618b}
  main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,480px),1fr));gap:15px}
  section{background:white;border-radius:14px;padding:18px;min-width:0;break-inside:avoid}
  .wide{grid-column:1/-1}.scroll{overflow:auto}span{font-size:13px;font-weight:650;margin-right:13px;white-space:nowrap}
  svg{display:block;width:100%;margin-top:12px}text{fill:#294458;font:12px system-ui}.wide text{font:10px system-ui}
  </style><b>CAREER ASSISTANT &nbsp; / &nbsp; ${end.date}</b><h1>Rynek pracy QA na tle IT</h1>
  <p>${notes.join('<br>')}</p><main>${panel('01 · Wszystkie pozycje IT','it')}${panel('02 · Pozycje QA','qa')}
  ${panel('03 · Udział QA w IT','share')}${panel('04 · Dynamika · '+(base?base+' = 100':'brak bazy'),'index')}${past}</main>
  <p>Just Join IT · Testing, wszystkie lokalizacje &nbsp; / &nbsp; IT Pracuj.pl · QA/Testing. Liczniki portali mogą obejmować wiele lokalizacji jednego ogłoszenia. Każdy portal liczony osobno. Kreska oznacza brak danych.</p>
  ${sources.map((k,i)=>end[k]?.unique!=null?names[i]+' · unikalne QA '+end[k].unique+' ':'').join('')}</html>`
}

