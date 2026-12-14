const openai={
 url:'https://api.openai.com/v1/chat/completions',
 request(key,model,instruction,content){
  return {headers:{Authorization:'Bearer '+key},body:{model,store:false,max_completion_tokens:3000,
   messages:[{role:'system',content:instruction},{role:'user',content}]}};
 },
 choice:data=>data?.choices?.[0]
};
export function providerAdapter(id){
 if(id==='openai')return openai;
 throw Error('Unsupported provider.');
}
export function sendModelRequest(route,args,signal,redirect='error'){
  return fetch(route.url,{method:'POST',headers:{...args.headers,'Content-Type':'application/json'},body:JSON.stringify(args.body),signal,redirect});
}

