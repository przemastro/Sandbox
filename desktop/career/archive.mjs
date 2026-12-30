// A week is an ordinal within its month, never an inferred calendar date.
export function mergeArchive(...lists){
 const rows=new Map()
 for(const list of lists){
  if(!Array.isArray(list))throw Error('Invalid weekly archive')
  for(const item of list){
   const {week,qa}=item??{}
   if(typeof week!=='string'||!/^\d{4}-(0[1-9]|1[012])-[1-5]$/.test(week)||
      !Number.isSafeInteger(qa)||qa<0||qa>1e8)throw Error('Invalid weekly observation')
   if(!week.startsWith('2026-'))continue
   if(rows.has(week)&&rows.get(week)!==qa)throw Error('Conflicting weekly observations')
   rows.set(week,qa)
  }
 }
 return [...rows].sort(([a],[b])=>a.localeCompare(b)).map(([week,qa])=>({week,qa}))
}
const months='sty lut mar kwi maj cze lip sie wrz paź lis gru'.split(' ')
const roman=['I','II','III','IV','V']
const fmt=n=>n.toLocaleString('pl-PL',{maximumFractionDigits:1})
const period=r=>months[Number(r.week.slice(5,7))-1]+' · '+roman[Number(r.week.at(-1))-1]
export function annual(rows){
 const values=rows.map(r=>r.qa)
 const high=Math.max(...values),low=Math.min(...values)
 const peak=rows.find(r=>r.qa===high),bottom=rows.find(r=>r.qa===low)
 const notes=['QA w 2026 r. · '+rows.length+' pomiarów tygodniowych. Średnia z dostępnych odczytów wynosi '+fmt(values.reduce((a,b)=>a+b,0)/rows.length)+'.',
 'Najwięcej ofert: '+fmt(high)+' ('+period(peak)+'). Najmniej: '+fmt(low)+' ('+period(bottom)+').']
 if(rows.length>1){
  const first=rows[0],last=rows.at(-1),diff=last.qa-first.qa
  notes.push('Od pierwszego odczytu ('+period(first)+', '+fmt(first.qa)+') do ostatniego ('+period(last)+', '+fmt(last.qa)+') liczba ofert '+
   (diff===0?'nie zmieniła się':(diff>0?'wzrosła':'spadła')+' o '+fmt(Math.abs(diff))+(first.qa?' ('+fmt(Math.abs(diff)*100/first.qa)+'%)':''))+'.')
 }
 const max=Math.max(1,high)
 const scale=Array.from({length:5},(_,i)=>Math.round(i*max/4))
 let chart=[...new Set(scale)].map(n=>{
  const y=220-190*n/max
  return '<path d="M50 '+y+'H1130" stroke="#dce6ee"/><text x="44" y="'+(y+4)+'" text-anchor="end">'+fmt(n)+'</text>'
 }).join('')
 let table=''
 for(const [m,month] of months.entries()){
  chart+='<text x="'+(95+m*90)+'" y="257" text-anchor="middle">'+month+'</text>'
  table+='<tr><th scope="row">'+month+'</th>'
  for(const [w,number] of roman.entries()){
   const x=59+m*90+w*18
   const item=rows.find(r=>period(r)===month+' · '+number)
   chart+='<text x="'+x+'" y="238" text-anchor="middle">'+number+'</text>'
   table+='<td>'+(item?fmt(item.qa):'—')+'</td>'
   if(!item)continue
   const height=190*item.qa/max
   chart+='<rect x="'+(x-6)+'" y="'+(220-height)+'" width="12" height="'+height+'" rx="2" fill="'+(item.qa===high?'#00806c':'#1763ae')+'"><title>'+period(item)+' · '+fmt(item.qa)+'</title></rect>'
  }
  table+='</tr>'
 }
 const html='<section class="wide"><h2>Oferty QA · tygodnie 2026</h2><p>'+notes.join(' ')+'</p><div class="scroll"><svg style="min-width:920px" viewBox="0 0 1140 270" role="img" aria-label="Liczba ofert QA w kolejnych tygodniach miesięcy">'+chart+'</svg></div><p>I–V oznaczają kolejne tygodnie miesiąca. Brak pomiaru oznaczono kreską w tabeli. Średnia obejmuje wyłącznie dostępne pomiary.</p><details><summary>Wszystkie odczyty tygodniowe</summary><table><thead><tr><th>Miesiąc</th><th>I</th><th>II</th><th>III</th><th>IV</th><th>V</th></tr></thead><tbody>'+table+'</tbody></table></details></section>'
 return {notes,html}
}
