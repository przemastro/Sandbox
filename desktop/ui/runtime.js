import {verifyLessonContext,lessonPath} from './lesson-policy.js';
import {rawSource,githubRequest} from './network-policy.js';
import {update} from './device-store.js';
import {readWithRetry} from './retry.js';
import {sourceGithubToken,validRepo,validRef,validPath,hasSources} from './source-config.js';
import {repo as demo,localRead,localTree} from './offline.js';
export async function read(repo,ref,path=''){
 if(repo===demo||!globalThis.desktopHost?.connected)return localRead(repo,ref,path);
 if(!validRepo(repo)||!validRef(ref)||(path&&!validPath(path)))throw Error('Invalid public source location.');
 const pinned=/^[a-f0-9]{40}$/i.test(ref);
 if(!path&&pinned)return ref;
 // Authenticated files stay off raw.githubusercontent.com and out of the public cache.
 if(path&&sourceGithubToken(repo)){
  const {sha,tree}=await skillTree({name:repo,ref});
  return readTreeFile(repo,sha,tree,path);
 }
 const cacheKey='public:'+repo+'@'+ref+'/'+path;
 if(pinned){
  const cached=await update(cacheKey,row=>row.value).catch(()=>undefined);
  if(typeof cached==='string')return cached;
 }
 const url=path?'https://raw.githubusercontent.com/'+repo+'/'+ref+'/'+path.split('/').map(encodeURIComponent).join('/'):'commits/'+encodeURIComponent(ref);
 const get=async url=>{
  const res=path?await readWithRetry(url,{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(12000)},(_,opts)=>rawSource(repo,ref,path,opts)):await sourceApi(repo,url);
  if(!res.ok)throw await sourceError(res,repo+' · '+(path||ref));
  const value=await res.text();
  if(path)return value;
  const sha=JSON.parse(value).sha;
  if(!/^[a-f0-9]{40}$/.test(sha))throw Error('Invalid GitHub revision');
  return sha;
 };
 const result=await get(url);
 if(pinned&&result.length<524288)await update(cacheKey,row=>{row.value=result}).catch(()=>{});
 return result;
}

export async function definition(config){
 if(!hasSources(config))throw Error('Add a skills and workflows source in Connect → Sources.');
 const revisions=await Promise.all(config.map(async source=>({...source,sha:await read(source.name,source.ref)})));
 const skills=revisions.filter(s=>s.kind!=='knowledge');
 const knowledge=await Promise.all(revisions.filter(s=>s.kind!=='skills').map(async s=>{
  if(lessonPath(s.path))throw Error('Review skill lessons in Maintenance instead of importing them as documents.');
  const text=await read(s.name,s.sha,s.path);
  if(!text.trim()||text.length>262144)throw Error(s.name+' · choose a nonempty knowledge document under 256 KB.');
  return {...s,text};
 }));
 let w,origin;
 for(const source of skills){
  try{w=JSON.parse(await read(source.name,source.sha,'workflows/android-stories.json'));origin=source;break}
  catch(e){if(e.status!==404)throw e}
 }
 if(!origin)throw Error('No configured skills repository contains workflows/android-stories.json.');
 if(w.id!=='android-stories'||w.steps?.length!==5||w.steps.some((s,i)=>s.id!==['load','prepare','review','execute','report'][i]||!s.title||!/^[a-z0-9-]+$/.test(s.use)&&!(i===0&&s.use==='orchestrator.load-stories')&&!(i===2&&s.use==='orchestrator.approval-gate')||(i>0&&s.input!==w.steps[i-1].output)))throw Error('Unsupported workflow contract');
 return {...w,sha:origin.sha,repo:origin.name,skills,knowledge};
}
export async function moduleFor(w,i,onVerified){
 const step=w.steps[i],base='skills/'+step.use+'/';
 let origin,doc;
 for(const source of w.pins?.[i]?[w.pins[i]]:w.skills){
  try{doc=await read(source.name,source.sha,base+'SKILL.md');origin=source;break}catch(e){if(e.status!==404)throw e}
 }
 if(!origin)throw Error('Add the repository containing '+step.use+' in Connect → Sources.');
 const [contract,code]=await Promise.all(['runtime.json','run.js'].map(p=>read(origin.name,origin.sha,base+p)));
 const m=JSON.parse(contract);
 if(!doc.includes('name: '+step.use+'\n')||m.id!==step.use||m.input!==step.input||m.output!==step.output||m.entry!=='run.js'||m.runtime!=='isolated-js-v1'||JSON.stringify(m.capabilities)!==(step.use==='app-inspector'?'["android-exploration"]':i===3?'["android"]':i===0?'["story-repository-read"]':'[]')||!code.includes('async function run('))throw Error('Invalid skill contract: '+step.use);
 if(typeof m.version!=='string'||!m.version.trim())throw Error('Missing skill version');
 const modelCapabilities=[];
 for(const entry of [w,step,m]){
  const list=entry.requirements?.model_capabilities;
  if(list!==undefined&&!Array.isArray(list))throw Error('Invalid model capabilities for '+step.use);
  if(list)modelCapabilities.push(...list);
 }
 const routeHints={...w.routing,...step.routing,...m.routing};
 if([w,step,m].some(e=>e.routing?.fallback!==undefined&&e.routing.fallback!=='allow-one-step-up'))routeHints.fallback='disabled';
 if([w,step,m].some(e=>e.routing?.cost_tier==='low'))routeHints.cost_tier='low';
 if(step.version!==undefined&&step.version!==m.version)throw Error(step.use+' requires v'+step.version+', found '+m.version);
 onVerified?.({requiresSkills:m.requiresSkills,name:step.use,instructions:doc,modelCapabilities,routeHints,complexity:[w,step,m].some(e=>e.complexity==='high'||e.requirements?.complexity==='high')?'high':'standard',version:m.version,revision:origin.sha,repo:origin.name,workflowRevision:w.sha,entry:m.entry,runtime:m.runtime});
 return code;
}
// Run downloaded source only in a disposable worker with opaque origin and no network.
export async function invoke(source,input,device,signal,context){
 if(context)await verifyLessonContext(context);
 return new Promise((resolve,reject)=>{
  const box=document.createElement('iframe');
  box.hidden=true;box.setAttribute('sandbox','allow-scripts');
  const token=crypto.randomUUID();
  const finish=(err,data)=>{
   clearTimeout(timer);window.removeEventListener('message',receive);
   signal?.removeEventListener('abort',cancel);box.remove();
   if(err)reject(Error(err));else resolve(data);
  };
  const cancel=()=>finish('Stopped by user');
  const timer=setTimeout(()=>finish('Skill timeout'),device?120000:18000);
  let busy=false,requests=0;
  async function receive(e){
   if(e.source!==box.contentWindow||!box.isConnected||e.data?.token!==token)return;
   const m=e.data.message;
   if(m.type==='result')return finish(null,m.value);
   if(m.type==='error')return finish(String(m.error||'Skill failed'));
   if(m.type!=='device'||!device||busy||++requests>130)return finish('Unexpected skill request');
   busy=true;
   try{
    const value=await device(m.op,m.arg);
    if(box.isConnected)box.contentWindow.postMessage({token,value},'*');
   }catch(e){finish(e.message)}finally{busy=false}
  }
  if(signal?.aborted)return cancel();
  signal?.addEventListener('abort',cancel);
  window.addEventListener('message',receive);
  box.srcdoc=`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; worker-src blob:; connect-src 'none'"><script>
  let worker;
  onmessage=({data:d})=>{
   if(worker){worker.postMessage(d.value);return}
   const send=message=>parent.postMessage({token:d.token,message},'*');
   try{
    worker=new Worker(URL.createObjectURL(new Blob([d.program],{type:'text/javascript'})));
    worker.onerror=()=>send({type:'error',error:'Skill worker unavailable'});
    worker.onmessage=e=>send(e.data);
    worker.postMessage({input:d.input,context:d.context});
   }catch(e){send({type:'error',error:e.message})}
  }<\/script>`;
  box.onload=()=>box.contentWindow.postMessage({input,context,token,program:source+'\n'+`
  onmessage=async e=>{
   const device=(op,arg)=>new Promise(ok=>{onmessage=e=>ok(e.data);postMessage({type:'device',op,arg})});
   try{postMessage({type:'result',value:await run(e.data.input,device,e.data.context)})}
   catch(e){postMessage({type:'error',error:e.message})}
  }`},'*');
  document.body.append(box);
 });
}
export function adapter(bridge,images,signal){
 return async(op,arg)=>{
  if(signal.aborted||!bridge.connected()||bridge.target.value!=='pl.asqo.trails'||bridge.report()?.status==='running')throw Error('Select Szlak QA in Connections and stop exploration.');
  const shot=op==='evidence';
  let snap;
  try{snap=await bridge.command(shot?'screen':'inspect')}catch(e){if(shot)return false;throw e}
  if(signal.aborted||snap.packageName!==bridge.target.value)throw Error('Target changed. Stopped.');
  if(shot){
   if(Number.isInteger(arg)&&arg>=0&&arg<30&&/^data:image\/jpeg;base64,[a-z0-9+/=]+$/i.test(snap.screenshot))images[arg]=snap.screenshot;
   return !!images[arg];
  }
  const visible=snap.nodes.filter(n=>n.bounds?.[3]>snap.originY&&n.bounds[1]<snap.originY+snap.height);
  if(op==='inspect')return visible.map(n=>n.text).filter(Boolean);
  if(op==='scroll')return bridge.command('scroll',{direction:'down'});
  if(op!=='tap'||!['Zmień trasę','Oblicz trasę','Skrzyczne','Bez dodatkowego punktu'].includes(arg))throw Error('Action outside approved scope');
  const node=visible.find(n=>n.text===arg&&n.enabled);
  if(!node)throw Error('Not visible: '+arg);
  const [l,t,r,b]=node.bounds;
  return bridge.command('tap',{x:(l+r)/2-snap.originX,y:(t+b)/2-snap.originY});
 };
}

export async function readTreeFile(repo,sha,tree,path){
 if(!validRepo(repo)||!/^[a-f0-9]{40}$/i.test(sha)||!validPath(path))throw Error('Invalid source location.');
 const token=sourceGithubToken(repo);
 if(!token)throw Error('Unlock Vault to read private sources.');
 const file=tree.tree.find(row=>row.path===path&&row.type==='blob'&&['100644','100755'].includes(row.mode));
 if(!file)throw Object.assign(Error('Missing source file at selected revision.'),{status:404});
 if(!/^[a-f0-9]{40}$/.test(file.sha)||file.size>524288)throw Error('Invalid or oversized source file.');
 const res=await sourceApi(repo,'git/blobs/'+file.sha);
 if(!res.ok)throw await sourceError(res,repo+' · Source file');
 const data=await res.json();
 if(sourceGithubToken(repo)!==token||data.sha!==file.sha||data.encoding!=='base64'||typeof data.content!=='string'||data.content.length>750000)throw Error('Invalid source file or Vault session changed.');
 const bytes=Uint8Array.from(atob(data.content),c=>c.charCodeAt(0));
 if(bytes.length!==data.size||bytes.length>524288)throw Error('Invalid source size.');
 return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
}

export async function skillTree(source,fresh=false){
 if(source.name===demo||!globalThis.desktopHost?.connected)return localTree(source);
 const sha=await read(source.name,source.ref);
 const key='tree:'+source.name+'@'+sha;
 const authenticated=Boolean(sourceGithubToken(source.name));
 const cached=fresh||authenticated?null:await update(key,row=>row.value).catch(()=>null);
 if(cached)return {sha,tree:cached};
 const res=await sourceApi(source.name,'git/trees/'+sha+'?recursive=1');
 if(!res.ok)throw await sourceError(res,source.name+' · Skill catalogue');
 const tree=await res.json();
 if(tree.truncated)throw Error('Incomplete repository tree');
 if(!Array.isArray(tree.tree))throw Error('Invalid repository tree');
 if(!authenticated&&tree.tree.length<5000)await update(key,row=>{row.value=tree}).catch(()=>{});
 return {sha,tree};
}


export async function sourceError(res,location){
 const get=name=>res.headers?.get?.(name);
 let detail=res.status===401?'GitHub authentication failed. Check the token in Credential Vault.':'';
 if(res.status===404)detail='Repository, revision or file not found. For private repositories unlock Vault and check GitHub Contents read access.';
 if([403,429].includes(res.status)){
  let reason='';
  try{reason=(await res.json()).message||''}catch{}
  const exhausted=get('x-ratelimit-remaining')==='0';
  const limited=exhausted||res.status===429||/rate limit/i.test(reason);
  detail=limited?'GitHub rate limit reached':'Access denied by GitHub';
  const after=get('retry-after');
  const until=after?(/^\d+$/.test(after)?Date.now()+1000*Number(after):Date.parse(after)):0;
  const time=Math.max(until||0,exhausted?Number(get('x-ratelimit-reset'))*1000||0:0);
  if(time>Date.now())detail+=' · Retry after '+new Date(time).toLocaleString('en-GB');
 }
 return Object.assign(Error(location+' · HTTP '+res.status+(detail?' · '+detail:'')),{status:res.status});
}

async function sourceApi(repo,path){
 if(!validRepo(repo))throw Error('Invalid repository.');
 const url='https://api.github.com/repos/'+repo+'/'+path;
 return readWithRetry(url,{cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(12000)},async (url,options)=>{
  const token=sourceGithubToken(repo);
  const res=await githubRequest(repo,token,url,options);
  const get=k=>res.headers?.get?.(k);
  const remaining=get('x-ratelimit-remaining'),limit=get('x-ratelimit-limit'),reset=Number(get('x-ratelimit-reset'));
  const info=[repo,token?'Vault token':'Anonymous','HTTP '+res.status];
  if(remaining!=null)info.push(remaining+(limit?'/'+limit:'')+' remaining');
  if(reset>0)info.push('Reset '+new Date(reset*1000).toLocaleString('en-GB'));
  const node=globalThis.document?.getElementById?.('github-source-usage');
  if(node)node.textContent='Last GitHub API request · '+info.join(' · ');
  return res;
 });
}
