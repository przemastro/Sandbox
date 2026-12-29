const origin='qaapp://desktop';
function resource(raw){
  try{
    const url=new URL(raw);
    if(url.protocol!=='qaapp:'||url.host!=='desktop'||url.username||url.password||url.search)return null;
    return /^\/(?:index\.html|[a-z0-9-]+\.(?:css|js)|icons\/[\w-]+\.(?:png|svg))$/.test(url.pathname)?url.pathname.slice(1):null;
  }catch{return null}
}
module.exports={resource,origin};

function allowedRequest({url,method,resourceType},connected){
 if(resource(url)||url.startsWith('blob:')||url.startsWith('data:')||['about:blank','about:srcdoc'].includes(url))return true
 if(!connected)return false
 if(resourceType==='webSocket')return false
 if(resourceType!=='xhr'&&resourceType!=='other')return false
 try{
  const u=new URL(url)
  if(u.username||u.password||u.protocol!=='https:'||u.port)return false
  if(u.hostname==='api.openai.com'){
   if(u.search||u.hash)return false
   if(u.pathname==='/v1/models/gpt-6.3-astra')return ['OPTIONS','GET'].includes(method)
   return ['/v1/chat/completions','/v1/responses/input_tokens','/v1/responses'].includes(u.pathname)&&['OPTIONS','POST'].includes(method)
  }
  if(u.hostname==='raw.githubusercontent.com')return ['OPTIONS','GET'].includes(method)
  if(u.hostname==='api.github.com'){
   if(method==='PUT')return connected==='publish'&& /^\/repos\/[^/]+\/[^/]+\/contents\/(qa\/(runs|maps|features|knowledge)\/|skills\/[\w.-]+\/lessons\/)/.test(u.pathname)
   return ['OPTIONS','GET'].includes(method)&&(/^\/repos\//.test(u.pathname)||u.pathname==='/user/repos')
  }
 }catch{}
 return false
}
module.exports.allowedRequest=allowedRequest
