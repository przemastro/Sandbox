export function navigation(run,full=false) {
 const screens=run.screens||[], steps=run.steps||[];
 return screens.map((s,i)=>{
  const step=steps.find(a=>a.screen===(s.screenNumber||i+1));
  return {screen:i+1,window:s.window,labels:[...new Set((s.labels||s.nodes?.map(n=>n.text||n.description)||[]).filter(Boolean))].slice(0,full?undefined:40).map(x=>full?String(x):String(x).slice(0,100)),
   next:step&&screens[i+1]&&!['reobserve','stop'].includes(step.action)?{screen:i+2,action:step.label||step.action}:null};
 });
}
export function clearMapResult(runId,stores){
 if(!runId)return;
 for(const store of stores){
  const key='qa-map-return-result',data=store.getItem(key);
  let parsed;try{parsed=JSON.parse(data)}catch{continue}
  if(parsed?.run?.runId===runId)store.removeItem(key);
 }
}
export async function exportMapPDF(run,button){
 if(button.disabled)return;
 const title=button.textContent;
 button.disabled=true;button.textContent='Preparing PDF…';
 try{
  const {makePDF}=await import('./map-pdf.js');
  const file=await makePDF(run,navigation(run,true)),link=document.createElement('a');
  link.href=URL.createObjectURL(file);
  link.download='QA-map-'+String(run.packageName||'application').replace(/[^a-zA-Z0-9._-]/g,'-')+'-'+String(run.runId||Date.now()).slice(0,8)+'.pdf';
  link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
 }catch(e){alert('PDF export failed · '+e.message)}
 finally{button.textContent=title;button.disabled=false}
}
export function showMap(run){
 const dialog=document.createElement('dialog');dialog.className='map-view';
 function add(tag,text,parent=dialog,cls=''){
  const node=document.createElement(tag);node.textContent=text;node.className=cls;parent.append(node);return node;
 }
 const bar=add('header','',dialog,'panel-head');
 const heading=add('div','',bar);
 add('small','APPLICATION MAP',heading,'wf-kicker');
 add('h2',run.appLabel||run.packageName||'Application',heading);
 const close=add('button','Close',bar,'secondary');close.onclick=()=>dialog.close();
 const main=add('section','',dialog,'map-content'),map=navigation(run);
 add('p',map.length+' screens · Build '+(run.build||'unknown'),main);
 const pdf=add('button','Export PDF',main,'primary');pdf.onclick=()=>exportMapPDF(run,pdf);
 const nav=add('nav','',main);nav.setAttribute('aria-label','Screen navigation');
 const cards=[];
 for(const [i,s] of map.entries()){
  const chip=add('button',String(s.screen).padStart(2,'0'),nav,'secondary');
  const card=add('article','',main,'panel');cards.push(card);
  chip.onclick=()=>card.scrollIntoView({block:'start'});
  const src=run.screens[i]?.screenshot;
  if(/^data:image\/(jpeg|png|webp);base64,/.test(src||'')){
   const image=add('img','',card);image.src=src;image.alt='Screen '+s.screen;image.loading='lazy';
  }else add('small','Screenshot unavailable',card);
  const info=add('div','',card);
  add('small','SCREEN '+s.screen,info,'wf-kicker');add('h3',s.window||'Screen',info);
  if(s.next){
   const next=add('button',s.next.action+' → '+s.next.screen,info,'secondary');
   next.onclick=()=>cards[s.next.screen-1].scrollIntoView({block:'start'});
  }
  if(s.labels.length){
   const details=add('details','',info);add('summary','Visible labels · '+s.labels.length,details);
   const ul=add('ul','',details);for(const label of s.labels)add('li',label,ul);
  }
 }
 dialog.setAttribute('aria-label','Application map');document.body.append(dialog);
 dialog.onclose=()=>dialog.remove();dialog.showModal();
}
export async function storedMap(id,run){
 const db=await new Promise((resolve,reject)=>{
  const req=indexedDB.open('qa-exploration-maps',1);
  req.onupgradeneeded=()=>req.result.createObjectStore('maps');
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
 });
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction('maps',run?'readwrite':'readonly'),store=tx.objectStore('maps');
  const req=run?store.put(run,id):store.get(id);
  tx.oncomplete=()=>resolve(req.result);tx.onabort=()=>reject(tx.error);
 })}finally{db.close()}
}
