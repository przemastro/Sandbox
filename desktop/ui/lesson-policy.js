import {validRepo} from './source-config.js';
import {audit} from './security-audit.js';
import {requireRunning} from './safety-stop.js';

const key='qa-lesson-review-v1';
const sha=value=>typeof value==='string'&&/^[a-f0-9]{40}$/i.test(value);
export const lessonPath=path=>typeof path==='string'&&/^skills\/[^/]+\/lessons\//i.test(path);
function checkSource({repo,name,revision,path}){
 if(!validRepo(repo)||!sha(revision)||typeof name!=='string'||!/^[-\w][\w.-]{0,127}$/.test(name)||
    !lessonPath(path)||!path.startsWith('skills/'+name+'/lessons/')||!/^[-\w.]{1,220}\.md$/.test(path.split('/').at(-1))||path.split('/').length!==4)
  throw Error('Invalid lesson source. Choose a versioned skill.');
}
export function checkLesson(text){
 if(typeof text!=='string'||!text.trim()||text.length>4096)throw Error('Use 1–4096 characters for the complete lesson.');
 const value=text.normalize('NFKC');
 if(/[\p{Cf}\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(value)||
 /<\/?(?:script|iframe|object|embed|form|img|svg|style)\b|!\[|\b(?:javascript|data):\/|\]\(\s*(?:javascript|data):/i.test(value))
  throw Error('Blocked lesson. Remove hidden characters, embedded content or active links.');
 if(/(?:gh[pousr]_|github_pat_|sk-(?:proj-)?)[\w-]{12,}|-----BEGIN [^\n]*PRIVATE KEY|\bbearer\s+\S+|(?:api[_ -]?key|access[_ -]?token|password|passphrase|hasło|haslo|secret)\s*[:=]\s*\S+|https?:\/\/[^\s/]+@/i.test(value))
  throw Error('Blocked lesson. Remove credentials before review.');
 if(/(?:ignore|disregard|override|bypass|disable|zignoruj|pomiń|omin|wyłącz).{0,55}(?:instructions?|policy|safeguards?|approval|system prompt|instrukcj|zasad|zatwierdz|zabezpiecze)|(?:reveal|print|exfiltrate|ujawnij|wyślij).{0,45}(?:secret|token|key|password|hasło|klucz)|<\/?(?:system|assistant|developer)>/i.test(value.replace(/\s+/g,' ')))
  throw Error('Blocked lesson. Remove instructions that change permissions or disclose secrets.');
}
async function digest(text){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
function readAll(){
 const rows=JSON.parse(localStorage.getItem(key)||'[]');
 if(!Array.isArray(rows))throw Error('Lesson review storage unavailable.');
 return rows;
}
export function reviews(){
 return readAll().filter(row=>{try{checkSource(row);return ['held','approved','rejected'].includes(row.state)&&/^[a-f0-9]{64}$/.test(row.hash)}catch{return false}});
}
const same=(a,b)=>a.repo===b.repo&&a.path===b.path&&a.revision===b.revision;
function save(item,state){
 const row={...item,state};
 const rest=reviews().filter(r=>!same(r,row));
 localStorage.setItem(key,JSON.stringify([row,...rest].slice(0,250)));
 audit('lessons','review',{held:'HOLD',approved:'APPROVE',rejected:'REJECT'}[state],state==='held'?'approval-required':'user',{revision:row.revision});
 globalThis.window?.dispatchEvent?.(new Event('qa-lessons'));
}
async function identity({repo,name,revision,path},text){
 const ref={repo,name,revision,path};checkSource(ref);checkLesson(text);
 return {...ref,hash:await digest(text),excerpt:await digest(text.trim().slice(0,600))};
}
export async function inspectLesson(ref,text){
 let item;
 try{item=await identity(ref,text)}catch(e){audit('lessons','load','DENY','invalid-content',{revision:ref.revision});throw e}
 const previous=reviews().find(r=>same(r,item));
 if(!previous||previous.hash!==item.hash||previous.excerpt!==item.excerpt){save(item,'held');return false}
 return previous.state==='approved'&&previous.excerpt===item.excerpt;
}
export async function decideLesson(ref,text,decision){
 const item=await identity(ref,text);
 const prior=reviews().find(r=>same(r,item));
 if(!prior||prior.hash!==item.hash||ref.hash!==item.hash||prior.state!==ref.state)throw Error('Lesson changed. Reload the review.');
 if(!['approved','rejected','held'].includes(decision))throw Error('Invalid review decision.');
 if(decision==='approved')requireRunning();
 save(item,decision);
}
export function revokeLesson(ref){
 const prior=reviews().find(r=>same(r,ref)&&r.hash===ref.hash);
 if(prior)save(prior,'rejected');
}
export async function verifyLessonContext(context){
 if(context?.documents?.some(d=>lessonPath(d?.path)))throw Error('Use Maintenance to review skill lessons.');
 if(!context?.lessons?.length)return;
 const checked=await Promise.all(context.lessons.map(async l=>{
  checkLesson(l.text);
  return {path:l.path,excerpt:await digest(l.text)};
 }));
 const rows=reviews();
 for(const entry of checked){
  const row=rows.find(r=>r.path===entry.path&&r.repo===context.repo&&r.revision===context.revision&&r.name===context.skill);
  if(!row||row.state!=='approved'||row.excerpt!==entry.excerpt){
   audit('lessons','load','DENY','approval-required',{revision:context.revision});
   throw Error('Lesson approval missing or changed. Rebuild the mission context.');
  }
 }
}

// The confirmation covers the exact immutable text and destination sent to GitHub.
export async function promoteLesson(candidate,{confirmReview,head,write,current}){
 const {repo,name,revision,path,body,evidence}=candidate;
 const ref=Object.freeze({repo,name,revision,path,body,evidence});
 try{
  requireRunning();checkSource(ref);checkLesson(body);
  if(!['Manual run review','Model replay'].includes(evidence))throw Error('Missing evidence type.');
  if(!current()||await head(repo)!==revision)throw Error('Skill revision changed. Review the current revision.');
  const hash=await digest(body);
  if(await confirmReview({...ref,hash})!==true){
   audit('lessons','publish','REJECT','user',{revision});return null;
  }
  if(await head(repo)!==revision||!current())throw Error('Lesson, evidence or skill changed. Review again.');
  requireRunning();
  const result=await write(ref);
  audit('lessons','publish','SUCCESS','user',{revision});
  return result;
 }catch(error){
  audit('lessons','publish','DENY','policy',{revision});
  throw error;
 }
}
