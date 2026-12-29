export async function localCall(op,input,signal){
 const host=globalThis.desktopHost
 if(!host?.ollama)throw Error('Ollama requires the desktop app.')
 signal?.throwIfAborted()
 const id=crypto.randomUUID()
 const cancel=()=>{void host.ollama('cancel',id).catch(()=>{})}
 signal?.addEventListener('abort',cancel,{once:true})
 try{
  const result=await host.ollama(op,id,input)
  signal?.throwIfAborted()
  return result
 }finally{signal?.removeEventListener('abort',cancel)}
}
