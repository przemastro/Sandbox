// A week is an ordinal within its month, never an inferred calendar date.
export function mergeArchive(...lists){
 const rows=new Map()
 for(const list of lists){
  if(!Array.isArray(list))throw Error('Invalid weekly archive')
  for(const item of list){
   const {week,qa}=item??{}
   if(typeof week!=='string'||!/^\d{4}-(0[1-9]|1[012])-[1-5]$/.test(week)||
      !Number.isSafeInteger(qa)||qa<0||qa>1e8)throw Error('Invalid weekly observation')
   if(week.startsWith('0000-'))throw Error('Invalid archive year')
   if(rows.has(week)&&rows.get(week)!==qa)throw Error('Conflicting weekly observations')
   rows.set(week,qa)
  }
 }
 return [...rows].sort(([a],[b])=>a.localeCompare(b)).map(([week,qa])=>({week,qa}))
}
const months='sty lut mar kwi maj cze lip sie wrz paź lis gru'.split(' ')
const roman=['I','II','III','IV','V']
const fmt=n=>n.toLocaleString('pl-PL',{maximumFractionDigits:1})
const period=r=>year(r)+' · '+months[Number(r.week.slice(5,7))-1]+' · '+roman[Number(r.week.at(-1))-1]
import {forecast,slot} from './forecast.mjs'
const month=r=>r.week.slice(0,7)
const year=r=>r.week.slice(0,4)
function svgChart(rows,predicted,ratio){
 const all=rows.concat(predicted)
 const W=1560,zero=619,step=(W-140)/all.length
 const max=Math.max(...all.map(r=>r.qa)),unit=Math.max(1,Math.ceil(max/800)*100)
 const y=n=>zero-n*440/(unit*8)
 const x=i=>100+(i+.5)*step
 const text=(x,y,s,size=17,color='#46627b',weight=500,anchor='middle',rotate=false)=>
  `<text transform="translate(${x} ${y})${rotate?' rotate(-90)':''}" text-anchor="${anchor}" style="font:${weight} ${size}px system-ui;fill:${color}">${s}</text>`
 const navy='#102b46',purple='#582593',teal='#007f91',orange='#d45812'
 const legend=(y,c,s)=>`<circle cx="1020" cy="${y-6}" r="9" fill="${c}"/>`+text(1040,y,s,19,c,700,'start')
 let svg='<svg xmlns="http://www.w3.org/2000/svg" style="min-width:1180px;background:white" viewBox="0 0 1560 718" role="img" aria-label="Oferty Testing na Just Join IT według tygodni">'+
  text(30,53,'Oferty pracy w kategorii Testing na Just Join IT',36,navy,750,'start')+
  text(30,95,'Wszystkie lokalizacje  /  '+rows.length+' pomiarów w '+year(rows[0])+' r.',22,'#476887',500,'start')+
  legend(34,teal,'Licznik portalu')+(predicted.length?legend(68,orange,'Prognoza licznika · '+year(predicted[0])):'')+
  (ratio?legend(102,purple,'Szacowana liczba unikalnych ogłoszeń'):'')
 for(let j=0;j<=8;j++){
  const h=y(unit*j)
  svg+='<path d="M92 '+h+'H1530" stroke="#dce6ee"/>'+text(79,h+6,fmt(unit*j),17,'#476887',500,'end')
 }
 let line='',dots='',start=0,prev
 all.forEach((r,i)=>{
  const cx=x(i),top=y(r.qa),width=Math.min(32,step*.73)
  const future=i>=rows.length
  svg+=`<rect x="${cx-width/2}" y="${top}" width="${width}" height="${zero-top}" rx="3" fill="${future?orange:teal}"><title>${period(r)} · ${r.qa} (${year(r)})</title></rect>`
  svg+=text(cx+6,top-9,r.qa,17,navy,700,'start',true)+text(cx,647,roman[Number(r.week.at(-1))-1],15)
  if(month(r)!==month(all[i+1]??{week:''})){
   svg+=text((x(start)+cx)/2,689,months[Number(r.week.slice(5,7))-1],18,navy,700)
   if(i<all.length-1)svg+='<path d="M'+(cx+step/2)+' 130V701" stroke="#dce6ee"/>'
   start=i+1
  }
  if(ratio){
   const estimate=Math.round(r.qa*ratio),cy=y(estimate)
   if(prev&&slot(r.week)-slot(prev.week)===1)
    line+=`<path d="M${prev.x} ${prev.y}L${cx} ${cy}" fill="none" stroke="${purple}" stroke-width="4" ${future?'stroke-dasharray="7 4"':''}/>`
   dots+=`<circle cx="${cx}" cy="${cy}" r="5.5" fill="${purple}" stroke="white" stroke-width="2"><title>Szacunek · ${estimate}</title></circle>`
   if(zero-cy>55&&width>=17)dots+=text(cx+5,cy+12,estimate,15,'white',700,'end',true)
   prev={week:r.week,x:cx,y:cy}
  }
 })
 return svg+line+dots+'</svg>'
}
export function annual(rows,cal){
 const values=rows.map(r=>r.qa),high=Math.max(...values),low=Math.min(...values)
 const peak=rows.find(r=>r.qa===high),bottom=rows.find(r=>r.qa===low)
 const first=rows[0],last=rows.at(-1),diff=last.qa-first.qa
 const groups=new Map()
 for(const row of rows){
  if(!groups.has(year(row)))groups.set(year(row),[])
  groups.get(year(row)).push(row)
 }
 const span=groups.size===1?year(first):year(first)+'–'+year(last)
 const notes=['QA w '+span+' r. · liczba pomiarów tygodniowych: '+rows.length+'. Średnia z dostępnych odczytów wynosi '+fmt(values.reduce((a,b)=>a+b,0)/rows.length)+'.',
 'Najwięcej ofert: '+fmt(high)+' ('+period(peak)+'). Najmniej: '+fmt(low)+' ('+period(bottom)+').']
 if(rows.length>1)notes.push('Od pierwszego odczytu ('+period(first)+', '+fmt(first.qa)+') do ostatniego ('+period(last)+', '+fmt(last.qa)+') liczba ofert '+
  (diff===0?'nie zmieniła się':(diff>0?'wzrosła':'spadła')+' o '+fmt(Math.abs(diff))+(first.qa?' ('+fmt(Math.abs(diff)*100/first.qa)+'%)':''))+'.')
 if(high>last.qa)notes.push('Ostatni wynik był o '+fmt(100*(high-last.qa)/high)+'% niższy od maksimum.')
 const ratio=cal&&cal.unique/cal.total
 const predictions=[1,2].map(h=>forecast(rows,h))
 if(predictions.some(p=>!p))predictions.length=0
 const outlook=predictions.map(p=>{
  const direction=p.qa===last.qa?'bez zmiany':p.qa>last.qa?'wzrost':'spadek'
  return period(p)+' · '+fmt(p.qa)+' ofert ('+direction+'). Zakres scenariuszy: '+fmt(p.low)+'–'+fmt(p.high)+'.'
 })
 const stable=predictions.length&&predictions.every(p=>p.low<=last.qa&&p.high>=last.qa)
 if(stable)outlook.push('Oba zakresy obejmują ostatni odczyt. Brak wyraźnego sygnału wzrostu lub spadku. Kolejne wyniki poza tymi zakresami będą powodem do aktualizacji oceny.')
 const methods=predictions.map((p,i)=>'<tr><th>'+(i+1)+' tyg.</th><td>'+p.n+'</td><td>'+fmt(p.baseline)+'</td><td>'+fmt(p.trend)+'</td><td>'+fmt(p.rolling)+'</td><td>'+(p.model==='flat'?'Ostatni odczyt':'Trend')+'</td></tr>').join('')
 const body=rows.map(r=>'<tr><td>'+period(r)+'</td><td>'+r.qa+'</td>'+(ratio?'<td>'+Math.round(r.qa*ratio)+'</td>':'')+'</tr>').join('')
 const charts=[...groups].map(([y,list])=>{
  const avg=list.reduce((s,r)=>s+r.qa,0)/list.length
  return '<h3>'+y+' · pomiary: '+list.length+' · średnia: '+fmt(avg)+'</h3><div class="scroll">'+svgChart(list,y===year(last)?predictions:[],ratio)+'</div>'
 }).join('')
 const html=`<section class="wide">${charts}
 <p>I–V to tygodnie miesiąca. Pominięto brakujące pomiary. ${ratio?'Przerwy w linii oznaczają luki w danych.':''} ${predictions.length?'Prognoza obejmuje dwa kolejne tygodnie po '+period(last)+' '+year(last)+'.':''}</p>
 ${ratio?'<p>Szacunek unikalnych ogłoszeń opiera się na proporcji '+cal.unique+' z '+cal.total+' ('+fmt(100*ratio)+'%) dla '+period({week:cal.week})+'. Ten sam udział przyjęto dla pozostałych tygodni i prognoz. Rzeczywisty udział może się zmieniać.</p>':''}
 <h2>Jak zmieniał się licznik</h2><p>${notes.join(' ')}</p>
 <h2>Kierunek na dwa tygodnie</h2><p>${outlook.join('<br>')||'Za mało porównywalnych odczytów do oceny prognozy.'}</p>
 ${methods?`<h2>Sprawdzenie prognoz na wcześniejszych odczytach</h2>
 <div class="scroll"><table><tr><th>Horyzont</th><th>Próby</th><th>Ostatni odczyt</th><th>Trend</th><th>Wybór kroczący</th><th>Model na dziś</th></tr>${methods}</table></div>
 <p>Tabela pokazuje średni błąd bezwzględny w ofertach. Im mniej, tym lepiej. Trend dodaje do ostatniego wyniku połowę nachylenia prostej z pięciu odczytów na każdy tydzień. Wymaga pięciu obserwacji w dziewięciu pozycjach.</p>
 <p>W każdej próbie użyto tylko wcześniejszych danych. Po sześciu znanych błędach dla danego horyzontu wybierano trend, jeśli miał mniejszy błąd. W pozostałych przypadkach powtarzano ostatni wynik. Zakres to prognoza ± 80. percentyl bezwzględnego błędu wyboru kroczącego. To orientacyjne scenariusze, bez gwarancji pokrycia.</p>
 <p>Każdy miesiąc ma pięć pozycji I–V. Cele bez odczytu pominięto. Odstępy są przybliżone, bo archiwum nie zawiera dokładnych dat tygodniowych.</p>`:''}
 <p>Jeden portal nie opisuje całej branży. Ten szereg nie pozwala ustalić przyczyn zmian ani potwierdzić sezonowości.</p>
 <details><summary>Odczyty tygodniowe</summary><table><tr><th>Tydzień</th><th>Oferty</th>${ratio?'<th>Szacowane unikalne</th>':''}</tr>${body}</table></details></section>`
 return {notes:notes.concat(outlook),html,predictions}
}
