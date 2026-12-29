// One consent, one local timer. No user data, task engine or persistence.
export function mountReminder(container,{enabled,halted,clock=globalThis}){
 const doc=container.ownerDocument
 function add(parent,tag,text='',className=''){
  const node=doc.createElement(tag)
  node.className=className
  node.textContent=text
  parent.append(node)
  return node
 }
 const root=add(container,'section')
 add(root,'h3','Break reminder')
 add(root,'p','This reminder appears once while the Hub is open. Closing the app or disabling the profile cancels it. No history is kept.','am-hint')
 const label=add(root,'label','Remind me in ')
 const select=add(label,'select')
 for(const minutes of [15,30,45,60,90])add(select,'option',minutes+' min').value=String(minutes)
 select.value='60'
 const state=add(root,'p','','am-hint')
 state.setAttribute('role','status')
 const controls=add(root,'div','','am-actions')
 const approve=add(controls,'button','Set reminder','primary')
 const reject=add(controls,'button','Not now','secondary')
 const cancel=add(controls,'button','Cancel reminder','secondary')
 const another=add(controls,'button','Choose another time','secondary')

 // The Health card may be hidden while another assistant is in use.
 const banner=add(doc.body,'aside','','panel')
 banner.hidden=true
 banner.setAttribute('aria-label','Reminder')
 Object.assign(banner.style,{position:'fixed',bottom:'1rem',right:'1rem',zIndex:'50',maxWidth:'calc(100vw - 2rem)',padding:'1rem'})
 const message=add(banner,'strong')
 message.setAttribute('role','status')
 message.setAttribute('aria-live','polite')
 const dismiss=add(banner,'button','Dismiss','secondary')
 dismiss.setAttribute('aria-label','Dismiss break reminder')
 for(const button of [approve,reject,cancel,another,dismiss])button.type='button'

 let mode='off',target=0,timer=null,generation=0
 const now=()=>clock.Date.now()
 const permitted=()=>enabled()&&!halted()
 function clear(){
  generation++
  if(timer!==null)clock.clearTimeout(timer)
  timer=null
  target=0
  banner.hidden=true
  message.textContent=''
 }
 function draw(){
  const proposal=mode==='offer'
  label.hidden=approve.hidden=reject.hidden=!proposal
  cancel.hidden=mode!=='waiting'
  another.hidden=mode!=='idle'
  const when=target?new Date(target).toLocaleString('en-GB',{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'}):''
  state.textContent={
   off:'Reminders are off.',
   idle:'No reminder scheduled.',
   offer:'Suggested time · '+when+'.',
   waiting:'Break reminder scheduled for '+when+'.',
   shown:'Reminder displayed.'
  }[mode]
 }
 function reset(){
  clear()
  mode=permitted()?'idle':'off'
  draw()
 }
 function offer(){
  if(!permitted())return reset()
  if(mode==='waiting'||mode==='shown')return
  const minutes=Number(select.value)
  if(![15,30,45,60,90].includes(minutes))return reset()
  target=Math.ceil(now()/60000)*60000+minutes*60000
  mode='offer'
  draw()
 }
 function refresh(){
  if(!permitted()){
   if(mode!=='off'||!state.textContent){clear();mode='off';draw()}
  }else if(mode==='off')offer()
 }
 approve.onclick=()=>{
  if(!permitted())return reset()
  if(mode!=='offer')return
  const delay=target-now()
  if(delay<=0){
   offer()
   state.textContent='The previous time has passed. '+state.textContent
   return
  }
  mode='waiting'
  const ticket=++generation
  timer=clock.setTimeout(()=>{
   if(ticket!==generation||mode!=='waiting')return
   if(!permitted()||!container.isConnected)return reset()
   timer=null
   mode='shown'
   draw()
   banner.hidden=false
   message.textContent='Time for a short break. '
  },delay)
  draw()
 }
 select.onchange=another.onclick=offer
 reject.onclick=cancel.onclick=dismiss.onclick=reset
 refresh()
 return refresh
}
