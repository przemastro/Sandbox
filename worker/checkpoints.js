async function checkpointAPI(request,env){
 const reply=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
 const url=new URL(request.url),owner=request.headers.get('oai-authenticated-user-id'),id=url.searchParams.get('id');
 if(!owner)return reply({error:'Sign in to restore progress.'},401);
 if(!/^[a-f0-9-]{36}$/i.test(id||''))return reply({error:'Invalid mission.'},400);
 try{
  const db=env.DB;
  if(request.method==='GET'){
   const row=await db.prepare('SELECT revision,payload FROM qa_checkpoints WHERE owner=? AND id=?').bind(owner,id).first();
   return row?reply(row):reply({error:'No saved progress.'},404);
  }
  if(request.method!=='POST'||request.headers.get('origin')!==url.origin||!request.headers.get('content-type')?.startsWith('application/json'))return reply({error:'Invalid request.'},403);
  const {revision,payload}=await request.json();
  if(!Number.isSafeInteger(revision)||revision<0||typeof payload!=='string'||payload.length>1200000)return reply({error:'Invalid or oversized checkpoint.'},400);
  const result=revision===0?
   await db.prepare('INSERT OR IGNORE INTO qa_checkpoints(owner,id,revision,updated,payload) VALUES(?,?,1,?,?)').bind(owner,id,Date.now(),payload).run():
   await db.prepare('UPDATE qa_checkpoints SET revision=revision+1,updated=?,payload=? WHERE owner=? AND id=? AND revision=? AND payload!=?').bind(Date.now(),payload,owner,id,revision,'').run();
  if(!result.meta.changes)return reply({error:'Progress changed in another tab. Reload before continuing.'},409);
  return reply({revision:revision+1});
 }catch{return reply({error:'Checkpoint storage unavailable.'},503)}
}
