import {modelRequest,modelEndpoint} from './network-policy.js';
import {localCall} from './ollama.js';
const local=Object.freeze({
 request(_,model,instruction,content){
  return {body:{model,messages:[{role:'system',content:instruction},{role:'user',content}]}}
 },
 choice:data=>({message:{content:data.content}})
});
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
 if(id==='ollama')return local;
 if(id==='openai')return openai;
 throw Error('Unsupported provider.');
}
Object.freeze(openai);
export async function sendModelRequest(route,args,signal){
  if(route===local){
   const {model,messages,response_format}=args.body;
   const content=await localCall('chat',{model,messages,format:response_format.json_schema.schema},signal);
   return Response.json({model,content});
  }
  if(globalThis.document?.getElementById?.('model-engine')?.value==='ollama')throw Error('Cloud disabled');
  return modelRequest(route.url,credentials.get(args),args.body,signal);
}

