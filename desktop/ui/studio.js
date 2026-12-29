import {files,revision} from './snapshot.js'
import {repo,authorize} from './offline.js'
import {read,skillTree,invoke} from './runtime.js'
import {discoverChatSkills} from './chat-skills.js'
import {validateAll,passed,label} from './skill-validator.js'
import {decide,reviewStates} from './quarantine.js'

const $=q=>document.querySelector(q)
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const pages=['Orchestrator','Connections','History','Maintenance'],tabs=['Map','Chat','Workflow']
const code=files['skills/normalize-text/run.js']
const manifest={repo,sha:revision,id:'normalize-text',version:'1.0.0'}
const nodes=['Text input','Approval gate','Normalize text','Execution report']
const descriptions=['Enter a synthetic test title.','Inspect the pinned source and approve this revision in Maintenance.','Trim the title and collapse repeated spaces.','Save the result locally in History.']
let page='Orchestrator',tab='Workflow',selected=2,input='  Login    on Android   ',screen=0,adapter=0,record=0,busy=false,logTab='Execution log'
const historyKey='studio.history.02'
const runs=JSON.parse(localStorage.getItem(historyKey)||'[]')
const logs=['Workspace loaded · No outbound connections'],audit=[]
let skill
const btn=(a,t,c='',disabled=false)=>'<button data-op="'+a+'" class="'+c+'" '+(disabled?'disabled':'')+'>'+t+'</button>'
const group=(items,op,current)=>items.map((v,i)=>btn(op+i,v,v===current?'on':'')).join('')
const card=(title,body)=>'<div class="card"><h3>'+title+'</h3>'+body+'</div>'
const title=t=>'<h2>'+t+'</h2>'
const list=()=>runs.map((r,i)=>btn('r'+i,esc(r.output.slice(0,32))+'<br><small>'+esc(r.time)+'</small>',i===record?'on':'')).join('')||'<p>No local runs yet.</p>'
const lines=items=>items.join('<div class="line">↓</div>')
const field=()=>'<label>Synthetic mission title<textarea maxlength="500">'+esc(input)+'</textarea></label>'
const adapters=['Android Bridge','Browser Bridge','iOS Bridge']
const screens=['Home','Trail details','Saved trails']
let panel='',showLog=false
const paths=[
'M3 4h7v7H3z M14 13h7v7h-7z M10 7h7v6',
'M9 3h6v6H9z M3 15h6v6H3z M15 15h6v6h-6z M12 9v3M6 15v-3h12v3',
'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l3 2',
'M4 5h16M4 12h16M4 19h16M8 3v4m8 3v4M9 17v4',
'M4 5h2m4 0h10M4 12h2m4 0h10M4 19h2m4 0h10']
const rail=(op,name,i,on)=>btn(op,'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[i]+'"/></svg>'+name,on?'on':'')
// This build cannot make model calls. Never infer provider usage from saved runs.
const limits={Mission:25,Today:100,Month:500}
const usd=cents=>'$'+(cents/100).toFixed(2)
function budgetPanel(){
 return '<div class="row">'+title('AI budget')+btn('budget','Close')+'</div>'+
 '<p>Desktop only · AI offline<br>Provider balance unavailable</p>'+
 Object.entries(limits).map(([period,limit])=>card(period,
 '<b>$0.00</b> / '+usd(limit)+'<progress value="0" max="'+limit+'"></progress>'+usd(limit)+' remaining')).join('')+
 card('Local usage','0 model calls · 0 tokens<br>Reference limits in USD')
}
function render(){
 const state=reviewStates([skill])[0].status
 const ready=passed(skill)&&state==='approved'
 const badge=ready?'<b>Approved</b>':'<em>Blocked · '+esc(state)+'</em>'
 const run=btn('run','▷　Run','go',busy||!ready)
 const review=btn('review','Review quarantine')
 let left='',center='',right=''
 $('nav').innerHTML=pages.map((v,i)=>rail('p'+i,['Missions','Adapters','History','Maintain'][i],i,page===v)).join('')+rail('logs','Logs',4,showLog)
 $('aside').hidden=panel!=='left'
 $('article').hidden=panel!=='right'&&panel!=='budget'
 $('footer').hidden=!showLog
 $('#tools').innerHTML=btn('left',['Browse','Adapters','Runs · '+runs.length,'Registry'][pages.indexOf(page)],panel==='left'?'on':'')+
 btn('budget','Budget <progress aria-label="Monthly usage" value="0" max="'+limits.Month+'"></progress> $0 / '+usd(limits.Month)+' · 0%',panel==='budget'?'on':'')+
 btn('review','Skills '+Number(ready)+'/1',ready?'safe':'warn')+
 btn('p1','Links 0/'+adapters.length)+btn('p2','Runs '+runs.length)+
 btn('right',['Inspector','Security','Skill details','Audit'][pages.indexOf(page)],panel==='right'?'on':'')+
 btn('logs','Logs',showLog?'on':'')
 if(page==='Orchestrator'){
 center='<div class="row">'+group(tabs,'t',tab)+'</div>'
 if(tab==='Workflow'){
 left=title('Skill library')+'<p>Local demo · 1 skill</p>'+group(nodes,'n',nodes[selected])+card('Sources',repo+'<br><small>'+revision.slice(0,10)+'</small>')
 center+='<div class="row">'+title('Title cleanup')+run+'</div><div class="canvas">'+lines(nodes.map((n,i)=>btn('n'+i,'<span>'+['Input','Human','Action','Report'][i]+'</span> ◇　'+n,'block '+(selected===i?'on':''))))+'</div>'
 right=title('Block settings')+card(nodes[selected],descriptions[selected])+field()+badge+'<p>Network blocked · No device</p>'+review
 }else if(tab==='Chat'){
 left=title('Recent missions')+list()
 center+=title('Mission Chat')+'<p>Local template · AI offline</p>'+card('Your mission',esc(input))+card('Plan · Title cleanup',nodes.map((n,i)=>(i+1)+'　'+n).join('<br>'))+field()+'<div class="row">'+btn('plan','Update plan')+run+review+'</div>'
 right=title('Mission details')+card('Environment','Local sandbox')+card('Status',badge)+card('Permissions','No device access<br>No network access<br>Local history only')+card('AI cost','$0.00 · 0 tokens')
 }else{
 left=title('Device')+card('Android Bridge','Offline')+'<p>Sample map only. Live exploration is unavailable.</p>'+btn('s0','Reset selection')
 center+=title('Szlak · Sample map')+'<div class="canvas">'+lines(screens.map((n,i)=>btn('s'+i,'<span>0'+(i+1)+'</span> ▣　'+n,'block '+(screen===i?'on':''))))+'</div>'
 right=title('Selected screen')+card(screens[screen],['Trail list · Open a trail','Giewont Loop · Save route','Saved routes · Return home'][screen])+'<p>Illustrative data · No capture</p>'
 }
 }else if(page==='Connections'){
 left=title('Connections')+group(adapters,'a',adapters[adapter])
 center=title('Adapters')+adapters.map((n,i)=>card(n,'<em>Offline</em>　'+btn('a'+i,'Details',i===adapter?'on':''))).join('')
 right=title('Workspace security')+card(adapters[adapter],'Unavailable in the offline build.')+card('Local sandbox','External requests blocked<br>Node integration disabled')+card('Mission source',repo+'<br>'+revision)
 }else if(page==='History'){
 const r=runs[record]
 left=title('Mission history')+list()
 center=title('Execution snapshot')+(r?card(esc(r.time),'<b>Completed</b>')+card('Execution timeline',nodes.join('<br>↓<br>'))+card('Evidence','<pre>'+esc(r.input)+' → '+esc(r.output)+'</pre>')+btn('reuse','Open in workflow'):'<p>Run Title cleanup to create a snapshot.</p>'+btn('p0','Open Orchestrator'))
 right=title('Selected skill')+card('Normalize text','1.0.0 · Isolated JS')+card('Revision',esc(r?.revision||revision))+card('AI cost','$0.00')
 }else{
 left=title('Maintenance')+btn('review','Skill quarantine','on')+card('Registry','1 local skill<br>0 external sources')
 center=title('Skill quarantine')+card('Normalize text · 1.0.0',badge+'<p>'+repo+' · '+revision+'</p><pre>'+esc(code)+'</pre>')+card('Validation checks',esc(label(skill)))+card('Declared permissions','None · Text → Text')+'<div class="row">'+btn('validate','Validate','',busy)+btn('held','Quarantine','',busy)+btn('rejected','Reject','',busy)+btn('approved','Approve','go',busy||!passed(skill)||ready)+'</div>'
 right=title('Audit timeline')+card('Current session',audit.map(esc).join('<br>')||'No decisions yet.')+btn('p0','Back to mission')
 }
 $('aside').innerHTML=left
 $('section').innerHTML=center
 $('article').innerHTML=panel==='budget'?budgetPanel():right
 const entries=logTab==='Execution log'?logs:logTab==='Audit log'?audit:runs.map(r=>r.time+' · '+r.output)
 $('footer').innerHTML=group(['Execution log','Evidence','Audit log'],'l',logTab)+'<pre>'+esc(entries.slice(0,3).join('\n')||'No entries yet.')+'</pre>'
 $('#status').textContent='●　Local sandbox　 /　 '+(busy?'Working…':ready?'Skill ready':'Execution blocked')+'　 /　 Desktop 0.3.1'
}
document.oninput=e=>{if(e.target.tagName==='TEXTAREA')input=e.target.value}
document.onclick=async e=>{
 const op=e.target.closest('button')?.dataset.op
 if(!op||busy)return
 if(op==='budget'||op==='left'||op==='right'){panel=panel===op?'':op;render();return}
 if(op==='logs'){showLog=!showLog;render();return}
 if(/^(p|t|r)/.test(op)||op==='reuse'||op==='review')panel=''
 if(/^[nsa]\d$/.test(op))panel='right'
 const i=Number(op.slice(1))
 const note=(msg,security=false)=>{const entry=new Date().toLocaleTimeString('en-GB')+'　'+msg;logs.unshift(entry);if(security)audit.unshift(entry);logTab='Execution log'}
 try{
 if(/^p\d$/.test(op))page=pages[i]
 else if(/^t\d$/.test(op))tab=tabs[i]
 else if(/^n\d$/.test(op))selected=i
 else if(/^s\d$/.test(op))screen=i
 else if(/^a\d$/.test(op))adapter=i
 else if(/^l\d$/.test(op))logTab=['Execution log','Evidence','Audit log'][i]
 else if(/^r\d+$/.test(op)){record=i;page='History'}
 else if(op==='reuse'){input=runs[record].input;page='Orchestrator';tab='Workflow'}
 else if(op==='review')page='Maintenance'
 else if(op==='validate'){
 busy=true;render();await validateAll([skill],read,invoke,undefined,true);note(label(skill),true)
 }else if(['held','approved','rejected'].includes(op)){decide(skill,op);note('normalize-text · '+op,true)}
 else if(op==='run'){
 const value=input
 if(!value.trim())throw Error('Enter a title first.')
 authorize(manifest);busy=true;render()
 const output=await invoke(code,value)
 const r={input:value,output,time:new Date().toLocaleString('en-GB'),revision}
 localStorage.setItem(historyKey,JSON.stringify([r,...runs].slice(0,50)))
 runs.unshift(r);runs.splice(50);record=0;note('Completed · '+output)
 }
 }catch(err){note(err.message,true)}
 finally{busy=false;render()}
}
async function init(){
 const {tree}=await skillTree({name:repo,ref:revision})
 ;[skill]=await discoverChatSkills(repo,revision,tree,null,read)
 render()
}
init().catch(err=>$('#status').textContent=err.message)
