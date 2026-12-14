import {seal,unseal} from './checkpoints.js';
const slot=id=>'qa-plan:'+id;
async function request(body,headers={},suffix=''){
 const r=await fetch('/api/missions'+suffix,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000),...(body?{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)}:{})});
 const data=await r.json();
 if(!r.ok)throw Object.assign(Error(data.error||'Planning service unavailable.'),{status:r.status});
 return data;
}
export function backgroundPlans(el,open,busy){
 let timer,seq=0,visible=false;
 const list=el('plan-list'),note=el('plan-note');
 const labels={queued:'Queued',planning:'Planning',review:'Awaiting approval',notice:'Response available',interrupted:'Interrupted · check budget before retrying',executing:'Started locally · completion not confirmed',inconclusive:'Inconclusive',completed:'Completed',failed:'Failed',unconfirmed:'Outcome unknown'};
 async function refresh(){
  clearTimeout(timer);
  const current=++seq;
  try{
   const rows=await request();
   if(current!==seq)return;
   list.replaceChildren();
   for(const {id,status,created} of rows){
    const row=document.createElement('p');
    row.textContent=new Date(created).toLocaleString()+' · '+labels[status]+' ';
    function button(label,fn){
     const b=document.createElement('button');b.className='secondary';b.textContent=label;b.type='button';
     b.onclick=async()=>{
      if(busy())return;
      b.disabled=true;note.textContent='';
      try{await fn()}catch(e){note.textContent=e.message}finally{b.disabled=false}
     };
     row.append(b);
    }
    if(['review','notice'].includes(status))button('Open',async()=>{
     const local=JSON.parse(localStorage.getItem(slot(id)));
     if(!local)throw Error('Open on the original device and browser with its saved site data.');
     const data=await request(null,{},'?id='+encodeURIComponent(id));
     if(!data.result)throw Error('Mission changed. Refresh the list.');
     const context=await unseal(id+'-context',local.key,local.payload);
     const result=await unseal(id,local.key,data.result);
     if(result.error)throw Error(result.error);
     await open(context,result);
    });
    if(status==='executing')button('Mark unknown',async()=>{
     if(confirm('This does not stop local tests. Mark the outcome unknown only if the session was lost.'))await transition(id,'unconfirmed');
    });
    else if(!['queued','planning'].includes(status))button('Dismiss',async()=>{
     if(confirm('Remove this background result?'))await transition(id,'dismiss');
    });
    list.append(row);
   }
   if(visible&&rows.some(r=>['queued','planning'].includes(r.status)))timer=setTimeout(refresh,4000);
  }catch(e){if(current===seq)note.textContent='Refresh to check status · '+e.message}
 }
 async function transition(id,action){
  try{await request({id,action});localStorage.removeItem(slot(id))}finally{void refresh()}
 }
 el('plan-refresh').onclick=()=>{note.textContent='';void refresh()};
 return {transition,show(on){visible=on;clearTimeout(timer);if(on)void refresh()},
  async enqueue(payload,headers,context){
   const id=payload.missionId,key=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
   const encrypted=await seal(id+'-context',key,context);
   localStorage.setItem(slot(id),JSON.stringify({key,payload:encrypted}));
   try{await request({...payload,id,key,action:'enqueue'},headers);note.textContent='Accepted. Return here on this device to review.'}
   catch(e){if(e.status>=400&&e.status<500)localStorage.removeItem(slot(id));throw Error(e.message+' Check the list before resubmitting.')}
   finally{void refresh()}
  }};
}
