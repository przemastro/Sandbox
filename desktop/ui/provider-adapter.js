import {modelRequest,modelEndpoint} from './network-policy.js';
const credentials=new WeakMap();
const openai={
 url:modelEndpoint,
 request(key,model,instruction,content){
  const args={body:{model,store:false,max_completion_tokens:3000,
   messages:[{role:'system',content:instruction},{role:'user',content}]}};
  credentials.set(args,key);
  return args;
 },
 choice:data=>data?.choices?.[0]
};
export function providerAdapter(id){
 if(id==='openai')return openai;
 throw Error('Unsupported provider.');
}
Object.freeze(openai);
export function sendModelRequest(route,args,signal){
  return modelRequest(route.url,credentials.get(args),args.body,signal);
}

