// Cloud-only UI. Keep the provider adapter available for future local integration.
export function localSettings(engine,route,model,update){
 const get=id=>document.getElementById(id);
 let saved;
 try{saved=JSON.parse(localStorage.getItem('qa-routing-v1'))}catch{}
 engine.value='openai';
 route.value='manual';
 if(saved?.provider!=='ollama'&&[...model.options].some(o=>o.value===saved?.model))model.value=saved.model;
 else model.selectedIndex=0;
 get('local-panel').hidden=true;
 get('manage-model-key').hidden=false;
 function apply(){
  engine.value='openai';route.value='manual';
  try{localStorage.setItem('qa-routing-v1',JSON.stringify({provider:'openai',mode:'manual',model:model.value}))}catch{}
  update();
  const badge=get('ai-selected-model');
  if(badge)badge.textContent=model.value;
 }
 engine.onchange=route.onchange=model.onchange=apply;
 apply();
}
