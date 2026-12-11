async function run(scenarios,device) {
 const results=[];
 const inspect=()=>device('inspect');
 const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const tap=async label=>{await device('tap',label);await pause(650)};
 const clean=s=>s.replace(/\s+/g,' ').trim();
 const has=(list,label)=>list.some(s=>clean(s)===label);
 async function find(label){
  for(let n=0;n<=3;n++){
   const list=await inspect();
   if(has(list,label))return;
   if(n<3){await device('scroll');await pause(700)}
  }
  throw Error('Control unavailable: '+label);
 }
 for(const scenario of scenarios){
  const steps=scenario.split('\n').slice(1).map(clean).filter(Boolean);
  const via=steps.some(s=>s==='When w polu „Przez” wybieram „Skrzyczne”');
  const target=steps.find(s=>s.startsWith('Then '))?.match(/^Then widzę dystans (\d+,\d km) i czas (\d+ godz\. \d+ min)$/);
  const path=steps.find(s=>s.startsWith('And trasa prowadzi kolejno przez '))?.split('przez ')[1]?.split(/, | i /).map(s=>s==='Szyndzielnię'?'Szyndzielnia':s);
  const alt=steps.find(s=>s.startsWith('And drugi wariant ma '))?.slice('And drugi wariant ma '.length);
  const allowed=[
   /^Given otwieram Szlak QA i ustawiam start „Żywiec” oraz cel „Szyndzielnia”$/,
   /^Given w Szlak QA mam trasę „Żywiec” do „Szyndzielnia” o długości 25,1 km przy tempie 4 km\/h$/,
   /^And pozostawiam „Bez dodatkowego punktu” i tempo 4 km\/h$/,
   /^When w polu „Przez” wybieram „Skrzyczne”$/,
   /^(When|And) wybieram „Oblicz trasę”$/,
   /^Then widzę dystans /,/^And trasa prowadzi kolejno przez /,/^And drugi wariant ma /
  ];
  if(!target||!path||steps.filter(s=>/^Then /.test(s)).length!==1||steps.filter(s=>s.startsWith('And trasa')).length!==1||steps.length!==(via?5:6)||!steps[0]?.startsWith('Given ')||!steps.some(s=>s.endsWith('wybieram „Oblicz trasę”'))||steps.some(s=>!allowed.some(re=>re.test(s))))
   throw Error('Unsupported steps. This runner supports the two Szlak QA route scenarios only.');
  let nodes=await inspect();
  if(!has(nodes,'Oblicz trasę') && nodes.some(s=>/Najkrótsza w demo|Drugi wariant|Zmień trasę/.test(s))){
   await find('Zmień trasę'); await tap('Zmień trasę'); nodes=await inspect();
  }
  if(!has(nodes,'Żywiec')||!has(nodes,'Szyndzielnia')||!has(nodes,'Standardowe · 4 km/h'))
   throw Error('Open the default Żywiec – Szyndzielnia form at 4 km/h.');
  if(has(nodes,'Skrzyczne')){await tap('Skrzyczne');await tap('Bez dodatkowego punktu');nodes=await inspect()}
  if(!has(nodes,'Bez dodatkowego punktu')) throw Error('Reset the intermediate point first.');
  if(via){
   await find('Oblicz trasę');await tap('Oblicz trasę');
   if(!(await inspect()).some(s=>s.includes('25,1 km'))) throw Error('Initial 25,1 km route not confirmed.');
   await find('Zmień trasę');await tap('Zmień trasę');
   await tap('Bez dodatkowego punktu');await find('Skrzyczne');await tap('Skrzyczne');
   if(!has(await inspect(),'Skrzyczne'))throw Error('Via point not confirmed.');
  }
  await find('Oblicz trasę');await tap('Oblicz trasę');
  const seen=new Set();
  for(let page=0;page<4;page++){
   const visible=await inspect();
   visible.map(clean).forEach(s=>seen.add(s));
   if(page===0)await device('evidence',results.length);
   if(visible.includes('Zmień trasę')) break;
   if(page<3){await device('scroll');await pause(700)}
  }
  const lines=[...seen];
  const actual=lines.filter(s=>/ · \d+,\d km$/.test(s)&&!s.startsWith('Pokaż wariant')).map(s=>s.split(' · ')[0]);
  const checks=[lines.includes(target[1]+' · '+target[2]),actual.join('|')===path.join('|'),!alt||lines.includes('Pokaż wariant · '+alt)];
  if(!lines.includes('Najkrótsza w demo')) throw Error('Result screen not confirmed.');
  results.push({result:checks.every(Boolean)?'Pass':'Fail',note:lines.join('\n'),at:new Date().toISOString()});
 }
 return results;
}
