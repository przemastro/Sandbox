async function missionAPI(request,env,ctx){
 const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
 const url=new URL(request.url),owner=request.headers.get('oai-authenticated-user-id');
 if(!owner)return reply({error:'Sign in first.'},401);
 const read=request.method==='GET';
 if(!read&&(request.method!=='POST'||request.headers.get('origin')!==url.origin||!request.headers.get('content-type')?.startsWith('application/json')))return reply({error:'Invalid request.'},403);
 const body=read?{}:await request.json().catch(()=>null);
 const id=read?url.searchParams.get('id'):body?.id;
 if(!(read&&id===null)&&!(/^[a-f0-9-]{36}$/i.test(id||'')))return reply({error:'Invalid mission.'},400);
 const sql=(q,...args)=>env.DB.prepare(q).bind(...args);
 const conflict=()=>reply({error:'Another plan is pending or the mission changed. Refresh the list.'},409);
 const change=async(from,to,result=null)=>(await sql('UPDATE qa_missions SET status=?,updated=?,result=? WHERE owner=? AND id=? AND status=?',to,Date.now(),result,owner,id,from).run()).meta.changes;
 try{
  const now=Date.now();
  await sql("UPDATE qa_missions SET status='interrupted',updated=? WHERE owner=? AND status IN ('queued','planning') AND updated<?",now,owner,now-90000).run();
  if(read){
   if(id===null)return reply((await sql("SELECT id,status,created FROM qa_missions WHERE owner=? AND status!='dismissed' ORDER BY created DESC",owner).all()).results);
   const item=await sql('SELECT status,result FROM qa_missions WHERE owner=? AND id=?',owner,id).first();
   return item?reply(item):reply({error:'Mission unavailable.'},404);
  }
  if(body.action==='enqueue'){
   if(!ctx?.waitUntil)return reply({error:'Background planning unavailable.'},503);
   if(body.task!=='mission-chat'||body.missionId!==id||!/^([A-Za-z0-9+/]{43})=$/.test(body.key||''))return reply({error:'Invalid planning data.'},400);
   const {key,action,...payload}=body;
   const headers=new Headers({'content-type':'application/json',origin:url.origin,'oai-authenticated-user-id':owner});
   const apiKey=request.headers.get('x-project-openai-key');
   if(apiKey)headers.set('x-project-openai-key',apiKey);
   const detached=new Request(url.origin+'/api/model-task',{method:'POST',headers,body:JSON.stringify(payload)});
   if(!(await sql("INSERT OR IGNORE INTO qa_missions(owner,id,created,updated,status) VALUES(?,?,?,?,'queued')",owner,id,now,now).run()).meta.changes)return conflict();
   ctx.waitUntil((async()=>{
    try{
     if(!await change('queued','planning'))return;
     const response=await modelTask(detached,env);
     const data=await response.json();
     const aes=await crypto.subtle.importKey('raw',Uint8Array.from(atob(key),c=>c.charCodeAt(0)),'AES-GCM',false,['encrypt']);
     const iv=crypto.getRandomValues(new Uint8Array(12)),encoder=new TextEncoder();
     const bytes=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(id)},aes,encoder.encode(JSON.stringify(data))));
     let raw=String.fromCharCode(...iv);
     for(let i=0;i<bytes.length;i+=16384)raw+=String.fromCharCode(...bytes.subarray(i,i+16384));
     await change('planning',response.ok&&data.status==='ready'?'review':'notice',btoa(raw));
    }catch{await change('planning','interrupted')}
   })());
   return reply({id},202);
  }
  if(body.action==='dismiss'){
   const r=await sql("UPDATE qa_missions SET status='dismissed',result=NULL WHERE owner=? AND id=? AND status NOT IN ('planning','queued','executing')",owner,id).run();
   return r.meta.changes?reply({id}):conflict();
  }
  const transitions=new Map([['claim',['review','executing']],['complete',['executing','completed']],['fail',['executing','failed']],['inconclusive',['executing','inconclusive']],['unconfirmed',['executing','unconfirmed']]]);
  const step=transitions.get(body.action);
  return step&&await change(...step)?reply({id}):conflict();
 }catch{return reply({error:'Mission storage unavailable.'},503)}
}
