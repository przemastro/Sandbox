import {requireRunning} from './safety-stop.js';
import {audit} from './security-audit.js';
import {validRepo,validRef,validPath} from './source-config.js';

const deny=()=>{audit('network','request','DENY','invalid-destination');throw Error('Network policy blocked this destination or operation.')};
function secure(url,method,token,{signal,body}={}){
 const headers={};
 if(token){
  if(typeof token!=='string'||!/^[!-~]+$/.test(token))deny();
  headers.Authorization='Bearer '+token;
 }
 if(body!==undefined){
  if(method==='GET'||typeof body!=='string')deny();
  headers['Content-Type']='application/json';
 }
 const action=url.startsWith('https://api.openai.com/v1/')?'model-request':url.startsWith('https://raw.githubusercontent.com/')?'raw-read':method==='PUT'?'github-write':'github-read';
 if(method!=='GET'){
  try{requireRunning();signal?.throwIfAborted()}
  catch(error){audit('network',action,'DENY','stopped');throw error}
 }
 audit('network',action,'ALLOW');
 return fetch(url,{method,signal,body,headers,cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});
}
const artifact=/^contents\/(?:qa\/(?:runs(?:\/[a-f0-9-]{36})?|maps)\/[\w.-]+\.json|qa\/features\/[\w.-]+\.feature|qa\/knowledge\/[\w.-]+\.md|skills\/[\w-][\w.-]*\/lessons\/[\w.-]+\.md)$/;
export function githubRequest(repo,token,url,options={}){
 const method=options.method??'GET';
 if(method==='PUT'&&globalThis.desktopHost&&!desktopHost.publish){audit('network','github-write','DENY','policy');throw Error('GitHub writes disabled. Use npm run publish-qa for approved QA repositories.')}
 if(!validRepo(repo)||typeof url!=='string')deny();
 const root='https://api.github.com/repos/'+repo;
 if(url===root&&method==='GET')return secure(root,method,token,options);
 if(!url.startsWith(root+'/')||new URL(url).href!==url)deny();
 const path=url.slice(root.length+1);
 if(artifact.test(path)&&['GET','PUT'].includes(method))return secure(url,method,token,options);
 if(method!=='GET')deny();
 let ok=path==='contents/qa/runs'||/^git\/(?:blobs\/[a-f0-9]{40}|trees\/[a-f0-9]{40}(?:\?recursive=1)?)$/i.test(path);
 try{
  if(path.startsWith('commits/'))ok=validRef(decodeURIComponent(path.slice(8)));
  const prefix='commits?per_page=1&path=';
  if(path.startsWith(prefix))ok=artifact.test('contents/'+decodeURIComponent(path.slice(prefix.length)));
 }catch{deny()}
 if(!ok)deny();
 return secure(url,method,token,options);
}
export function listRepos(token,page,options){
 if(!Number.isSafeInteger(page)||page<1)deny();
 return secure('https://api.github.com/user/repos?per_page=100&page='+page,'GET',token,options);
}
export function rawSource(repo,ref,path,options){
 if(!validRepo(repo)||!validRef(ref)||!validPath(path))deny();
 return secure('https://raw.githubusercontent.com/'+repo+'/'+ref+'/'+path.split('/').map(encodeURIComponent).join('/'),'GET',null,options);
}
export const modelEndpoint='https://api.openai.com/v1/chat/completions';
export function modelRequest(endpoint,key,body,signal){
 if(endpoint!==modelEndpoint||!key)deny();
 return secure(modelEndpoint,'POST',key,{body:JSON.stringify(body),signal});
}

// No caller-supplied destinations or alternate models in the paid Radar path.
const radarRoutes=Object.freeze({
 access:'https://api.openai.com/v1/models/gpt-6.3-astra',
 count:'https://api.openai.com/v1/responses/input_tokens',
 analyze:'https://api.openai.com/v1/responses'
})
export function radarRequest(op,key,body,signal){
 if(!globalThis.desktopHost?.connected||!Object.hasOwn(radarRoutes,op)||!key)deny()
 requireRunning()
 signal.throwIfAborted()
 if(op==='access'){
  if(body!==undefined)deny()
  return secure(radarRoutes.access,'GET',key,{signal})
 }
 if(body?.model!=='gpt-6.3-astra'||body.tools||body.previous_response_id||body.conversation)deny()
 return secure(radarRoutes[op],'POST',key,{body:JSON.stringify(body),signal})
}
