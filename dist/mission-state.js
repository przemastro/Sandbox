const transitions={
 Ready:['Executing','Awaiting approval','Paused'],
 'Awaiting approval':['Executing','Paused','Stopped','Blocked'],
 Replanning:['Executing','Blocked','Stopped'],
 Executing:['Replanning','Ready','Awaiting approval','Validating','Blocked','Stopped'],
 Validating:['Ready','Awaiting approval','Completed','Failed','Inconclusive','Blocked','Stopped'],
 Paused:['Ready','Awaiting approval'],
 Blocked:['Executing','Ready'],Stopped:['Executing','Ready'],
 Completed:[],Failed:[],Inconclusive:[]
};
export function transition(from,to){
 if(!Object.hasOwn(transitions,from)||!transitions[from].includes(to))throw Error('Invalid mission transition: '+from+' → '+to);
 return to;
}
export function missionControls(progress,lock){
 const bar=document.createElement('div'),label=document.createElement('strong'),button=document.createElement('button');
 bar.className='mission-current';label.setAttribute('role','status');button.className='secondary';button.type='button';
 bar.append(label,button);progress.panel.prepend(bar);
 let state='Ready',detail='',previous,save,pending=false;
 function paint(){
  label.textContent=state+(detail?' · '+detail:'');
  button.hidden=!save;button.disabled=pending;
  button.textContent=pending?'Saving…':state==='Paused'?'Resume mission':'Pause mission';
  progress.panel.hidden=false;
  lock(pending||state==='Paused');
 }
 function move(to){state=transition(state,to);paint()}
 button.onclick=async()=>{
  if(pending||!save)return;
  pending=true;paint();
  try{
   if(state==='Paused'){progress.pause(false);move(previous)}
   else{await save();progress.pause(true);previous=state;move('Paused')}
  }catch(e){progress.notice(e.message)}
  finally{pending=false;paint()}
 };
 return {
  get locked(){return pending||state==='Paused'},
  refresh:paint,
  reset(){save=null;detail='';state='Ready';paint()},
  begin(title){
   if(this.locked)return false;
   if(['Completed','Failed','Inconclusive'].includes(state))this.reset();
   save=null;detail=title;move('Executing');return true;
  },
  replan(title){detail=title;move('Replanning')},
  accept(title){detail=title;move('Executing')},
  gate(){move('Awaiting approval')},
  approved(){move('Executing')},
  validate(){move('Validating')},
  ready(title,approval,write){
   detail=title;save=write;
   if(state==='Validating'||state==='Executing')move(approval?'Awaiting approval':'Ready');
   else{state=approval?'Awaiting approval':'Ready';paint()}
  },
  finish(result){save=null;detail='';if(state==='Executing')move('Validating');move(result)}
 };
}
