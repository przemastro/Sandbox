'use strict'
// No webContents network exception. Fixed provider, model ids and operation.
async function provider({model,key,input},signal,request=fetch){
 const {supported,isVersion}=await import('./ui/models.js')
 const {payload,privateText}=await import('./ui/agent-contract.js')
 let stage='provider_payload',timeout,http,usage,attempted=false
 function failure(error,code=error){
  return {error,detail:{stage,code,http,attempted},...(usage?{usage}:{})}
 }
 if(!supported(model)||typeof key!=='string'||!key.trim()||key.length>1024)return failure('model_unavailable')

 try{
  const body=input?JSON.stringify(payload(model,input)):undefined
  if(body&&(Buffer.byteLength(body)>40000||privateText.test(JSON.stringify(input))))return failure('unsafe_data')
  stage='provider_connection'
  timeout=AbortSignal.timeout(60000)
  signal.throwIfAborted()
  attempted=true
  const res=await request('https://api.openai.com/v1/'+(body?'responses':'models/'+model),{
   method:body?'POST':'GET',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
   body,redirect:'error',signal:AbortSignal.any([signal,timeout])
  })
  http=res.status
  stage='provider_http'
  if(!res.ok)return failure(res.status===429?'rate_limit':[401,403].includes(res.status)?'provider_denied':res.status===404?'model_unavailable':'provider_http')
  if(Number(res.headers.get('content-length'))>512000)return failure('provider_response_size')
  stage='provider_response_read'
  const reader=res.body.getReader(),decoder=new TextDecoder()
  let raw='',size=0
  for(;;){
   const {done,value}=await reader.read()
   if(done)break
   size+=value.byteLength
   if(size>512000){await reader.cancel();return failure('provider_response_size')}
   raw+=decoder.decode(value,{stream:true})
  }
  stage='provider_response_json'
  const data=JSON.parse(raw+decoder.decode())
  stage='provider_response_shape'
  if(!body)return data.id===model?{ok:true}:failure('model_unavailable')
  if(!isVersion(data.model,model))return failure('model_unavailable')
  const u=data.usage
  if([u?.input_tokens,u?.output_tokens].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=1e8)&&
     (u.total_tokens===undefined||u.total_tokens===u.input_tokens+u.output_tokens)){
   usage={prompt_tokens:u.input_tokens,completion_tokens:u.output_tokens}
   const cached=u.input_tokens_details?.cached_tokens
   if(Number.isSafeInteger(cached)&&cached>=0&&cached<=u.input_tokens)usage.prompt_tokens_details={cached_tokens:cached}
  }
  if(data.status==='incomplete'){
   const why=data.incomplete_details?.reason
   return failure('provider_incomplete',['max_output_tokens','content_filter'].includes(why)?why:'incomplete')
  }
  if(data.status==='failed'||data.status==='cancelled')return failure('provider_incomplete',data.status)
  if(data.status!=='completed'||!Array.isArray(data.output))return failure('provider_response_shape')
  if(data.output.some(m=>m?.content?.some?.(c=>c?.type==='refusal')))return failure('provider_denied','refusal')
  if(!usage)return failure('provider_response_shape','invalid_usage')
  const messages=data.output.filter(x=>x.type==='message')
  if(messages.length!==1||messages[0].content.length!==1||messages[0].content[0].type!=='output_text')return failure('provider_response_shape')
  stage='provider_decision_json'
  return {decision:JSON.parse(messages[0].content[0].text),usage}
 }catch{return failure(signal.aborted?'cancelled':timeout?.aborted?'provider_timeout':stage)}
}
function install({ipcMain,resource,connected,windowRef}){
 const pending=new Map()
 ipcMain.handle('assistant:provider',async(e,id,params)=>{
  if(!connected||!e.senderFrame||e.sender!==windowRef()?.webContents||e.senderFrame!==e.sender.mainFrame||resource(e.senderFrame.url)!=='index.html'||typeof id!=='string'||id.length!==36)return {error:'provider_denied',detail:{stage:'ipc',code:'provider_denied',attempted:false}}
  if(params===null){pending.get(id)?.abort();return}
  if(pending.size>=3||pending.has(id))return {error:'busy',detail:{stage:'ipc',code:'busy',attempted:false}}
  const controller=new AbortController()
  pending.set(id,controller)
  const stop=()=>controller.abort()
  e.sender.once('destroyed',stop)
  e.sender.once('did-start-navigation',stop)
  try{
   const root=require('./radar-store.cjs').defaultDirectory()
   if(!await require('./radar-client.cjs').registered(root)||controller.signal.aborted)return {error:'revoked',detail:{stage:'ipc',code:'revoked',attempted:false}}
   return await provider(params,controller.signal)
  }finally{
   e.sender.removeListener('destroyed',stop)
   e.sender.removeListener('did-start-navigation',stop)
   pending.delete(id)
  }
 })
}
module.exports={install,provider}
