// Only read operations qualify. The same cancellation signal bounds the entire retry window.
export async function readWithRetry(url,options={},send=fetch,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
 if((options.method||'GET')!=='GET')return send(url,options);
 for(let n=0;;n++){
  options.signal?.throwIfAborted();
  let response;
  try{response=await send(url,options)}
  catch(e){if(n>=2||e.name!=='TypeError'||options.signal?.aborted)throw e}
  if(response&&(n>=2||![408,429,500,502,503,504].includes(response.status)))return response;
  const after=response?.headers.get('Retry-After');
  let delay=400*3**n;
  if(after){
   const wait=/^\d+$/.test(after)?Number(after)*1000:Date.parse(after)-Date.now();
   if(!Number.isFinite(wait)||wait>3000)return response;
   delay=Math.max(delay,wait);
  }else if(response?.status===429)return response;
  await response?.body?.cancel().catch(()=>{});
  await sleep(delay);
 }
}
