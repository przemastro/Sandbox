// Fixed loopback endpoint. No renderer-supplied URLs, credentials or tools.
const valid=name=>typeof name==='string' && /^[a-z0-9][a-z0-9_.-]*(?:\/[a-z0-9][a-z0-9_.-]*)*(?::[a-z0-9][a-z0-9_.-]*)?$/i.test(name)&&name.length<=160&&!/cloud/i.test(name)
async function ollama(op,input,signal,transport=fetch){
 async function call(path,body){
  signal.throwIfAborted()
  const res=await transport('http://127.0.0.1:11434/api/'+path,{
   signal,redirect:'error',method:body?'POST':'GET',headers:{'Content-Type':'application/json'},
   body:body?JSON.stringify(body):undefined
  })
  if(!res.ok)throw Error('Ollama HTTP '+res.status)
  return res.json()
 }
 if(!['list','chat'].includes(op))throw Error('Invalid operation')
 const entries=(await call('tags')).models
 const names=entries.filter(m=>valid(m.name)&&!m.remote_host&&!m.remote_model&&m.size>0&&m.details?.format==='gguf').map(m=>m.name)
 if(op==='list')return names
 const {model,messages,format}=input
 if(!names.includes(model)||!Array.isArray(messages)||messages.length!==2||
    messages.some((m,i)=>m.role!==['system','user'][i]||typeof m.content!=='string')||
    format?.type!=='object'||JSON.stringify(input).length>300000)throw Error('Unsupported local request')
 const info=await call('show',{model})
 if(info.remote_host||info.remote_model||info.details?.format!=='gguf'||!info.model_info?.['general.architecture'])throw Error('Local weights required')
 const result=await call('chat',{model,messages:messages.map(({role,content})=>({role,content})),format,
  stream:false,options:{temperature:0,num_predict:3000}})
 if(result.done!==true||result.done_reason==='length'||result.message?.tool_calls?.length||typeof result.message?.content!=='string')throw Error('Incomplete response')
 return result.message.content
}
module.exports={ollama}
