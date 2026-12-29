import {pins} from './skill-pins.js'
import {skillSource} from './assistant-plan.js'
import {sourceGithubToken} from './source-config.js'
import {githubRequest} from './network-policy.js'
import {invoke} from './runtime.js'
import {requireRunning,missionController} from './safety-stop.js'
import {validateAll,passed,label} from './skill-validator.js'
import {decide,check,partition} from './quarantine.js'

export const titles={
 'test-plan-designer':'Zaprojektuj plan testów','gherkin-to-appium':'Gherkin → Appium',
 'audit-log-review':'Przeanalizuj wpisy audytu','device-baseline':'Porównaj ustawienia urządzenia',
 'market-brief':'Porównaj indeksy tygodniowe','qa-job-monitor':'Porównaj oferty QA',
 'skill-gap-review':'Wskaż luki kompetencyjne','project-review':'Sprawdź kryteria akceptacji',
 'change-proposal':'Zaproponuj zmianę','permission-review':'Sprawdź uprawnienia',
 'footprint-review':'Przejrzyj widoczność profili','energy-balance':'Oblicz bilans energii',
 'seasonal-check':'Zaplanuj prace sezonowe','habit-review':'Podsumuj tydzień',
 'activity-reminder':'Znajdź terminy aktywności'
}
const filenames=['SKILL.md','runtime.json','run.js']
const guard=(signal,enabled)=>{
 signal.throwIfAborted()
 requireRunning()
 if(!enabled())throw Error('Profil jest wyłączony.')
}
async function download(repo,hash,signal){
 if(!globalThis.desktopHost?.connected)throw Error('Włącz tryb Connected lub wybierz pliki lokalne.')
 const url='https://api.github.com/repos/'+repo+'/git/blobs/'+hash
 const response=await githubRequest(repo,sourceGithubToken(repo),url,{signal})
 if(!response.ok)throw Error('GitHub '+response.status+' · Sprawdź dostęp do '+repo+' w Vault lub wybierz pliki lokalne.')
 const data=await response.json()
 if(data.encoding!=='base64'||data.sha!==hash||data.size>150000)throw Error('Niepoprawny plik GitHub.')
 return new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(data.content),c=>c.charCodeAt(0)))
}
export async function prepareSkill(id,name,files,signal,enabled,execute=invoke){
 guard(signal,enabled)
 const ref=skillSource(id,name)
 if(!ref||!Object.hasOwn(pins,name))throw Error('Skill niedostępny dla profilu.')
 const {revision,blobs,digest}=pins[name]
 const sources=await Promise.all(filenames.map(async (file,i)=>{
  if(!files)return download(ref.repository,blobs[i],signal)
  const item=files.find(f=>f.name===file)
  if(!item||item.size>150000)throw Error('Wybierz razem SKILL.md, runtime.json i run.js.')
  return item.text()
 }))
 guard(signal,enabled)
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(sources)))
 if(Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')!==digest)
  throw Error('Pliki nie odpowiadają wersji '+revision.slice(0,8)+'.')
 const [doc,manifest,code]=sources
 const {version,input,output}=JSON.parse(manifest)
 const skill={id:ref.repository+'/'+name,revision,isolated:true,version,input,output}
 const read=async(repo,sha,path)=>{
  const index=filenames.findIndex(f=>path==='skills/'+name+'/'+f)
  if(repo!==ref.repository||sha!==revision||index<0)throw Error('Nieznane źródło.')
  return sources[index]
 }
 guard(signal,enabled)
 await validateAll([skill],read,(src,data,device,timeout)=>execute(src,data,undefined,AbortSignal.any([signal,timeout])),undefined,true)
 guard(signal,enabled)
 if(!passed(skill))throw Error(label(skill))
 const example=name==='test-plan-designer'?{files:[{name:'Logowanie',text:'Użytkownik może się zalogować.'}]}:JSON.parse(doc.match(/^```json\r?\n([\s\S]*?)\r?\n```/m)[1])
 return {skill,example,review:sources.join('\n\n'),async run(data,abort){
  guard(abort,enabled)
  check([skill])
  const result=await execute(code,data,undefined,abort)
  guard(abort,enabled)
  check([skill])
  if(typeof result!=='string'||result.length>100000)throw Error('Błędny format wyniku.')
  return result
 }}
}

export function mountSkills(card,id,enabled){
 const panel=document.createElement('fieldset')
 panel.className='am-skill'
 panel.innerHTML='<legend>Skill z repozytorium</legend><small></small><div class="am-actions"><button type="button" class="secondary">Pobierz z GitHuba</button><label>lub wybierz SKILL.md, runtime.json i run.js <input type="file" multiple></label></div><p role="status"></p><details hidden><summary>Sprawdź opis i kod</summary><pre></pre></details><div class="am-actions"><button type="button" hidden class="secondary">Zatwierdź wersję</button><button type="button" hidden class="secondary">Wstaw przykład</button></div><label>Dane wejściowe (JSON)<textarea rows="7" spellcheck="false" autocomplete="off"></textarea></label>'
 card.querySelector('.am-hint').before(panel)
 const [fetchBtn,approve,example]=panel.querySelectorAll('button')
 const picker=panel.querySelector('input'),input=panel.querySelector('textarea')
 const status=panel.querySelector('[role=status]'),details=panel.querySelector('details')
 let task,ready,loading,locked=false
 const drafts=new Map(),session=new Map()
 function showDecision(){
  const approved=partition([ready.skill]).approved.length>0
  approve.hidden=false
  approve.textContent=approved?'Cofnij zgodę':'Zatwierdź wersję'
  status.textContent=approved?'Wersja zatwierdzona. Dane są przetwarzane lokalnie.':'Walidacja zakończona. Sprawdź kod przed zatwierdzeniem wersji.'
 }
 async function load(files){
  if(locked||loading)return
  const control=missionController()
  loading=control
  fetchBtn.disabled=picker.disabled=true
  session.delete(task)
  ready=null
  details.hidden=approve.hidden=example.hidden=true
  status.textContent='Weryfikacja plików i test na danych przykładowych…'
  try{
   const item=await prepareSkill(id,task,files,AbortSignal.any([control.signal,AbortSignal.timeout(30000)]),enabled)
   if(loading!==control)return
   session.set(task,item)
   ready=item
   details.hidden=example.hidden=false
   details.querySelector('pre').textContent=item.review
   showDecision()
  }catch(e){if(loading===control)status.textContent=e.message}
  finally{if(loading===control){loading=null;fetchBtn.disabled=picker.disabled=false}}
 }
 fetchBtn.onclick=()=>load()
 picker.onchange=()=>{const files=Array.from(picker.files);picker.value='';if(files.length)void load(files)}
 approve.onclick=()=>{
  try{
   requireRunning()
   if(locked||!enabled()||!ready)return
   decide(ready.skill,partition([ready.skill]).approved.length?'held':'approved')
   window.dispatchEvent(new Event('skill-decisions-changed'))
   showDecision()
  }catch(e){status.textContent=e.message}
 }
 example.onclick=()=>{
  if(ready&&(!input.value.trim()||confirm('Zastąpić bieżące dane przykładem?')))input.value=JSON.stringify(ready.example,null,2)
 }
 return {
  update(next,disabled){
   locked=disabled
   panel.disabled=disabled
   if(task!==next||disabled&&loading){
    loading?.abort();loading=null
    if(task)drafts.set(task,input.value)
    task=next
    ready=null
    panel.hidden=!Object.hasOwn(pins,task)
    if(panel.hidden)return
    input.value=drafts.get(task)||''
    fetchBtn.disabled=picker.disabled=false
    details.hidden=approve.hidden=example.hidden=true
    details.open=false
    details.querySelector('pre').textContent=''
    panel.querySelector('small').textContent=skillSource(id,task).repository+' · '+task+' @ '+pins[task].revision.slice(0,8)
    status.textContent='Wczytaj kod raz na sesję dla wybranego zadania. Dane formularza nie są wysyłane do GitHuba.'
    if(session.has(task)){
     ready=session.get(task)
     details.hidden=example.hidden=false
     details.querySelector('pre').textContent=ready.review
     try{showDecision()}catch(e){status.textContent=e.message}
    }
   }
  },
  capture(){
   if(!ready||locked)throw Error('Najpierw wczytaj i sprawdź wersję skilla.')
   showDecision()
   if(!partition([ready.skill]).approved.length)throw Error('Zatwierdź sprawdzoną wersję przed wykonaniem.')
   if(!input.value.trim()||input.value.length>100000)throw Error('Wpisz dane JSON lub wstaw przykład.')
   const data=JSON.parse(input.value)
   if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Wymagany obiekt JSON.')
   const item=ready
   return async signal=>{
    try{return await item.run(data,signal)}
    catch(e){if(!signal.aborted)status.textContent=e.message;throw e}
   }
  }
 }
}
