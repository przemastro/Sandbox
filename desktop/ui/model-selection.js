import {supported} from './models.js'
function branchingStory(text) {
  const conditions = text.match(/(?:^|[^\p{L}])(?:if|unless|except when|jeśli|jeżeli|gdy|chyba że)(?=$|[^\p{L}])/giu) || [];
  const alternative = /(?:^|[^\p{L}])(?:else|otherwise|w przeciwnym razie|w przeciwnym wypadku)(?=$|[^\p{L}])/iu.test(text);
  return conditions.length >= 2 || (conditions.length > 0 && alternative);
}

export function selectModel(input,itemCount,characterCount){
 const mode=input.mode??'manual',mini='gpt-4.1-mini',full='gpt-4.1';
 const blocked=error=>({error,reason:error});
 if(input.provider==='ollama'){
  if(mode!=='manual'||!input.model||/cloud/i.test(input.model))return blocked('Choose an installed local model.')
  if(['execute-android','inspect-app'].includes(input.task)||input.modelCapabilities?.some?.(c=>!['text','structured_output','structured_outputs','json_schema'].includes(c)))return blocked('Local pilot supports text and JSON only.')
  return {model:input.model,reason:'Ollama · local only'}
 }
 if(input.provider!=='openai'||!['auto','resilient','economy','quality','manual'].includes(mode))return blocked('Unsupported provider or routing mode.');
 const capabilities=input.modelCapabilities??[];
 if(!Array.isArray(capabilities)||capabilities.some(c=>!['text','structured_output','structured_outputs','json_schema','tool_use','function_calling'].includes(c)))
  return blocked('Required capability unavailable in this text and tool runtime. Check requirements.model_capabilities.');
 if(mode==='manual'){
  if(!supported(input.model))return blocked('Choose an available OpenAI model.');
  return {model:input.model,reason:'Manual · pinned by user'};
 }
 if(mode==='economy')return {model:mini,reason:'Economy · mini only'};
 if(mode==='quality')return {model:full,reason:'Quality · full model only'};
 const reasons=[],hints=input.routeHints||{};
 const size=characterCount+(input.skill?.length||0)+(input.qaContext?JSON.stringify(input.qaContext).length:0)+(input.applicationMap?JSON.stringify(input.applicationMap).length:0);
 if(input.skillComplexity==='high')reasons.push('high skill complexity');
 if(['maintenance-evaluation','maintenance-candidate'].includes(input.task))reasons.push('skill revision analysis');
 if(input.stories.some(branchingStory))reasons.push('conditional paths');
 if(itemCount>3)reasons.push(itemCount+' records');
 if(size>6000)reasons.push(size+' input characters including context');
 const low=hints.cost_tier==='low',preferFull=hints.preferred_model===full;
 const model=low?mini:reasons.length||preferFull?full:mini;
 const reason=low?'low cost requested by skill':reasons.join(' · ')||(preferFull?'skill preference':'standard input within mini thresholds');
 const fallback=mode==='resilient'&&model===mini&&!low&&[undefined,'allow-one-step-up'].includes(hints.fallback)?full:undefined;
 return {model,reason:'Auto · '+reason,fallback};
}
