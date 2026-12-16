const {execFile}=require('node:child_process')
const {promisify}=require('node:util')
const {join}=require('node:path')
const {existsSync}=require('node:fs')
const {homedir}=require('node:os')
const execute=promisify(execFile)
function candidates(env=process.env,home=homedir()){
 const {delimiter,isAbsolute}=require('node:path')
 const roots=[env.ANDROID_HOME,env.ANDROID_SDK_ROOT,join(home,'Library/Android/sdk'),join(home,'Android/Sdk')]
 const dirs=[...roots.filter(Boolean).map(p=>join(p,'platform-tools')),'/opt/homebrew/bin','/usr/local/bin',...(env.PATH||'').split(delimiter)]
 return [...new Set(dirs.filter(isAbsolute).map(p=>join(p,'adb')))]
}
async function discover(paths=candidates()){
 let found=false
 for(const file of paths){
  if(!existsSync(file))continue
  found=true
  try{
   const {stdout}=await execute(file,['version'],{timeout:3500,maxBuffer:16384})
   if(/^Android Debug Bridge version /m.test(stdout))return {file,version:stdout.trim()}
  }catch{}
 }
 throw Error(found?'ADB found but version check failed':'ADB missing · check Android SDK Platform-Tools')
}
async function run(binary,args){
 try{return (await execute(binary,args,{timeout:12000,maxBuffer:4194304,windowsHide:true})).stdout.trim()}
 catch(e){throw Error(e.code==='ENOENT'?'ADB missing · install Android SDK Platform-Tools or set ANDROID_HOME':e.killed?'ADB timeout · retry':'ADB failed · check connection and authorization')}
}
function devices(raw){
 return raw.split(/\r?\n/).flatMap(line=>{
  const m=line.match(/^([a-zA-Z0-9_:.%[\]-]+)\s+(device|unauthorized|offline|recovery|bootloader|sideload|no permissions|authorizing)\b/)
  if(!m)return []
  const [,serial,state]=m,emulator=/^emulator-\d+$/.test(serial)
  return [{serial,state,model:line.match(/\bmodel:(\S+)/)?.[1]?.replaceAll('_',' ')||'—',
   type:emulator?'Emulator':'Unknown',link:emulator?'Local':/\busb:/.test(line)?'USB':serial.includes(':')||serial.includes('_adb-tls')?'Network':'—'}]
 })
}
async function adapter(op,serial,adb,pkg,move,signal){
 if(!['list','inspect','launch','capture','observe','move'].includes(op))throw Error('Unsupported device action')
 const local=adb?null:await discover()
 if(local)adb=args=>run(local.file,args)
 const version=local?.version||await adb(['version'])
 const rows=devices(await adb(['devices','-l']))
 const shell=(id,...args)=>adb(['-s',id,'shell',...args])
 if(op==='list'){
  for(const d of rows.filter(r=>r.state==='device')){
   try{
    d.release=await shell(d.serial,'getprop','ro.build.version.release')
    const q=await shell(d.serial,'getprop','ro.kernel.qemu')
    if(q==='1')d.type='Emulator'
    else if(d.type==='Unknown')d.type='Physical'
   }catch{d.state='unreachable'}
  }
  return {path:local?.file||"test",version:version.split(/\r?\n/)[0],rows}
 }
 if(rows.filter(r=>r.serial===serial).length!==1||!rows.some(r=>r.serial===serial&&r.state==='device'))throw Error('Device unavailable · refresh devices')
 const policy=await shell(serial,'dumpsys','window','policy')
 const lock=/\b(?:mShowingLockscreen|isStatusBarKeyguard|showing|mKeyguardShowing)=true\b/.test(policy)
 const unlocked=/\b(?:mShowingLockscreen|isStatusBarKeyguard|showing|mKeyguardShowing)=false\b/.test(policy)
 const power=await shell(serial,'dumpsys','power')
 const screen=lock?'Locked':/mWakefulness=(Asleep|Dozing)|state=OFF/.test(power)?'Off':unlocked&&/mWakefulness=Awake|state=ON/.test(power)?'Unlocked':'Unknown'
 if(screen!=='Unlocked')return {screen,apps:[],nodes:null}
 const apps=(await shell(serial,'pm','list','packages','--user','current')).split(/\r?\n/).filter(x=>/^package:[\w.]+$/.test(x)).map(x=>x.slice(8)).sort()
 const mapping=op!=='inspect'
 async function focused(){
  const output=await shell(serial,'dumpsys','window')
  return output.match(/mCurrentFocus=Window\{[^\n}]*?\s([\w.]+)\//)?.[1]===pkg
 }
 async function foreground(){
  if(!await focused())throw Error('Open the selected app on the phone and retry')
 }
 if(mapping){
  if(typeof pkg!=='string'||!/^[a-zA-Z]\w*(?:\.\w+)+$/.test(pkg)||!apps.includes(pkg))throw Error('Selected package unavailable')
  if(op==='launch'&&!await focused()){
   const intent=['-a','android.intent.action.MAIN','-c','android.intent.category.LAUNCHER']
   const manual='Open '+pkg+' manually, then press Start again'
   let resolved=''
   try{
    resolved=await shell(serial,'cmd','package','resolve-activity','--brief','--user','current',...intent,'-p',pkg)
   }catch{}
   const component=resolved.split(/\r?\n/).map(x=>x.trim()).find(x=>
    x.startsWith(pkg+'/')&&/^[\w.]+\/\.?[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*$/.test(x))
   const target=component?['-n',component]:['-p',pkg]
   let result
   try{
    result=await shell(serial,'am','start','-W','--user','current',...intent,...target)
   }catch(e){throw Error(e.message+' · '+manual)}
   const failure=result.match(/^\s*(?:Error|SecurityException|Permission Denial|Status:\s*timeout)[^\r\n]*/im)
   if(failure)throw Error(failure[0].trim().slice(0,240)+' · '+manual)
   for(let i=0;i<5&&!await focused();i++)await new Promise(resolve=>setTimeout(resolve,300))
  }
  await foreground()
 }
 let nodes=null
 try{
  const file='/data/local/tmp/qa-'+require('node:crypto').randomUUID()+'.xml'
  let xml
  try{
   await shell(serial,'uiautomator','dump',file)
   xml=await adb(['-s',serial,'exec-out','cat',file])
  }finally{await shell(serial,'rm','-f',file)}
  if(xml.includes('</hierarchy>'))nodes=xml.match(/<node\b/g)?.length||null
  if(mapping){
   await foreground()
   const tags=(xml.match(/<node\b[^>]*>/g)||[]).filter(tag=>tag.includes(' package="'+pkg+'"'))
   if(!nodes||!tags.length)throw Error('No UI hierarchy for the selected app')
   const shape=tags.map(tag=>tag.match(/ (?:resource-id|class|clickable|scrollable|checkable|index)="[^"]*"/g))
   const id=require('node:crypto').createHash('sha256').update(JSON.stringify(shape)).digest('hex')
   if(op==='observe'||op==='move'){
    const {restricted}=await import('./ui/mission-policy.js')
    const choices=[]
    let scroll
    for(const [index,tag] of tags.entries()){
     const attr=name=>tag.match(new RegExp(' '+name+'="([^"]*)"'))?.[1]
     if(attr('password')!=='false'||attr('enabled')!=='true'||attr('checkable')==='true'||/EditText|Switch/.test(attr('class')))continue
     const bounds=attr('bounds')?.match(/^\[(\d+),(\d+)\]\[(\d+),(\d+)\]$/)?.slice(1).map(Number)
     if(!bounds||bounds.some(v=>v>16384))continue
     const [l,t,r,b]=bounds
     if(l>=r||t>=b)continue
     if(attr('scrollable')==='true'&&b-t>100)scroll=bounds
     const label=(attr('text')||attr('content-desc')||'').trim()
     if(attr('clickable')==='true'&&label&&label.length<=120&&!restricted(label)&&!restricted(attr('content-desc'))&&!/[\d]{6}|@|&#/.test(label))
      choices.push({id:String(index),label,bounds})
    }
    const token=require('node:crypto').createHash('sha256').update(JSON.stringify([serial,pkg,id,choices,scroll])).digest('hex')
    const visible=choices.slice(0,160)
    if(op==='observe')return {id,token,choices:visible.map(({id,label})=>({id,label})),scroll:!!scroll,nodes:tags.length,controls:visible.length}
    if(move?.token!==token)throw Error('Screen changed. Resume to inspect again.')
    const item=visible.find(c=>move.action==='tap '+c.id)
    await foreground()
    signal?.throwIfAborted()
    if(item){
     const [l,t,r,b]=item.bounds
     await shell(serial,'input','tap',String((l+r)>>1),String((t+b)>>1))
    }else if(move.action==='scroll'&&scroll){
     const [l,t,r,b]=scroll,x=String((l+r)>>1)
     await shell(serial,'input','swipe',x,String(b-30),x,String(t+30),'400')
    }else if(move.action==='back')await shell(serial,'input','keyevent','4')
    else throw Error('Unavailable navigation action')
    return {ok:true}
   }
   return {id,nodes:tags.length,controls:tags.filter(t=>/ (?:clickable|checkable|scrollable)="true"/.test(t)).length}
  }
 }catch(e){if(mapping)throw e}
 return {screen,apps,nodes}
}
module.exports={adapter,devices,candidates,discover}
