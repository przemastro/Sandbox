import {audit} from './security-audit.js';
import {checkCommand} from './safety-stop.js';
import {authorizeSuite} from './mission-policy.js';

const id=v=>typeof v==='string' && v.length<=256 && /^[\w.:-]+$/.test(v);
const count=v=>Number.isSafeInteger(v)&&v>=0;
const coord=v=>Number.isFinite(v)&&v>=0;
const app={packageName:id};
const run={runId:id};
const session={id};
const url=value=>{
 if(typeof value!=='string')return false;
 try{
  const u=new URL(value);
  return u.protocol==='https:'&&u.origin!==globalThis.location?.origin&&!u.username&&!u.password;
 }catch{return false}
};
const android={
 'recent-apps':{},'select-app':app,'prepare-scenario-app':app,'exploration-ticket':app,
 'run-exploration':{...app,maxScreens:v=>count(v)&&v>0&&v<=6,maxInteractions:v=>count(v)&&v<=8},
 'stop-exploration':{},'exploration-result':run,
 'exploration-finished':{...run,ticket:id,status:v=>['completed','failed','stopped'].includes(v),'scenario?':v=>v===true},
 'forget-browser':{token:v=>typeof v==='string'&&v.length>0},
 'run-scenarios':{...run,...app,scenarios:Array.isArray,plans:Array.isArray,skillDigest:v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v),managedReturn:v=>typeof v==='boolean'},
 'stop-scenarios':run,'scenario-result':{...run,'image?':v=>count(v)&&v<30},
 inspect:{},screen:{},back:{},tap:{x:coord,y:coord},scroll:{direction:v=>['up','down'].includes(v)}
};
const browser={
 ping:{},open:{...session,url,manual:v=>v===true},preview:session,capture:session,focus:session,
 sync:{...session,offset:count,persisted:count},finish:{...session,persisted:count},
 click:{...session,index:count,captureId:id}
};

// Store only fixed vocabulary. Never record URLs, tokens, labels or input.
const events=[];
export function decisions(){return [...events]}
export function authorizeBridge(adapter,type,fields={}){
 const rules=adapter==='android'?android:adapter==='browser'?browser:null;
 const known=rules&&typeof type==='string'&&Object.hasOwn(rules,type);
 let allowed=false,reason=known?'invalid-fields':'invalid-command';
 try{
  if(!known||!fields||Object.getPrototypeOf(fields)!==Object.prototype)throw Error();
  checkCommand(adapter,type);
  const schema=rules[type],payload={};
  for(const [key,validate] of Object.entries(schema)){
   const name=key.replace(/\?$/,'');
   if(key.endsWith('?')&&!Object.hasOwn(fields,name))continue;
   if(!Object.hasOwn(fields,name))throw Error();
   const value=fields[name];
   if(!validate(value))throw Error();
   payload[name]=value;
  }
  if(Object.keys(fields).length!==Object.keys(payload).length)throw Error();
  if(type==='run-scenarios'){
   payload.scenarios=[...payload.scenarios];
   payload.plans=authorizeSuite(payload.scenarios,payload.plans);
  }
  allowed=true;
  return {type,...payload};
 }catch(error){
  if(error.name==='AbortError'){reason='stopped';throw error}
  throw Error('Bridge policy denied '+(known?type:'unknown command')+'. Check the action and its parameters.');
 }finally{
  events.unshift([new Date().toISOString(),allowed?'ALLOW':'DENY',rules?adapter:'unknown',known?type:'unknown'].join(' · '));
  if(events.length>100)events.pop();
  audit(rules?adapter:'unknown',known?type:'unknown',allowed?'ALLOW':'DENY',allowed?'policy':reason,
   allowed?{runId:fields.runId,sessionId:fields.id}:{});
 }
}
