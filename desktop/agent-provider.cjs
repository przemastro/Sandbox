'use strict'
// No webContents network exception. Fixed provider, model ids and operation.
async function provider({model,key,input},signal,request=fetch){
 const {supported,isVersion}=await import('./ui/models.js')
 const {payload,privateText}=await import('./ui/agent-contract.js')
 if(!supported(model)||typeof key!=='string'||!key.trim()||key.length>1024)return {error:'model_unavailable'}
 let stage='provider_payload', timeout
 try{
  const body=input?JSON.stringify(payload(model,input)):undefined
  if(body&&(Buffer.byteLength(body)>40000||privateText.test(JSON.stringify(input))))return {error:'unsafe_data'}
  stage='provider_connection'
  timeout=AbortSignal.timeout(60000)
  const res=await request('https://api.openai.com/v1/'+(body?'responses':'models/'+model),{
   method:body?'POST':'GET',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
   body,redirect:'error',signal:AbortSignal.any([signal,timeout])
  })
  if(!res.ok)return {error:res.status===429?'rate_limit':[401,403].includes(res.status)?'provider_denied':res.status===404?'model_unavailable':'provider_http'}
  if(Number(res.headers.get('content-length'))>512000)return {error:'provider_response_size'}
  stage='provider_response_read'
  const reader=res.body.getReader(),decoder=new TextDecoder()
  let raw='',size=0
  for(;;){
   const {done,value}=await reader.read()
   if(done)break
   size+=value.byteLength
   if(size>512000){await reader.cancel();return {error:'provider_response_size'}}
   raw+=decoder.decode(value,{stream:true})
  }
  stage='provider_response_json'
  const data=JSON.parse(raw+decoder.decode())
  stage='provider_response_shape'
  if(!body)return data.id===model?{ok:true}:{error:'model_unavailable'}
  if(!isVersion(data.model,model))return {error:'model_unavailable'}
  if(data.status!=='completed')return {error:'provider_incomplete'}
  const messages=data.output.filter(x=>x.type==='message')
  if(messages.length!==1||messages[0].content.length!==1||messages[0].content[0].type!=='output_text')return {error:'provider_response_shape'}
  const usage={prompt_tokens:data.usage.input_tokens,completion_tokens:data.usage.output_tokens}
  if(!Object.values(usage).every(n=>Number.isSafeInteger(n)&&n>=0))return {error:'provider_response_shape'}
  stage='provider_decision_json'
  return {decision:JSON.parse(messages[0].content[0].text),usage}
 }catch{return {error:signal.aborted?'cancelled':timeout?.aborted?'provider_timeout':stage}}
}
function install({ipcMain,resource,connected,windowRef}){
 const pending=new Map()
 ipcMain.handle('assistant:provider',async(e,id,params)=>{
  if(!connected||!e.senderFrame||e.sender!==windowRef()?.webContents||e.senderFrame!==e.sender.mainFrame||resource(e.senderFrame.url)!=='index.html'||typeof id!=='string'||id.length!==36)return {error:'provider_denied'}
  if(params===null){pending.get(id)?.abort();return}
  if(pending.size>=3||pending.has(id))return {error:'busy'}
  const controller=new AbortController()
  pending.set(id,controller)
  const stop=()=>controller.abort()
  e.sender.once('destroyed',stop)
  e.sender.once('did-start-navigation',stop)
  try{
   const root=require('./radar-store.cjs').defaultDirectory()
   if(!await require('./radar-client.cjs').registered(root)||controller.signal.aborted)return {error:'revoked'}
   return await provider(params,controller.signal)
  }finally{
   e.sender.removeListener('destroyed',stop)
   e.sender.removeListener('did-start-navigation',stop)
   pending.delete(id)
  }
 })
}
module.exports={install,provider}
