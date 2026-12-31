import {planError} from './report-plan.js'
// Fixed vocabulary shared by the renderer, bridge and MCP. Never echo model values.
const rules={
 report_shape:['format','Supply 1–6 sections, headings up to 96 and findings up to 900 characters.',true],
 report_reference:['evidence','Choose distinct available bases and matching chart types from report. Include data if available.',true],
 shape:['schema','Expected exactly action, skill and text as strings.'],
 unknown_action:['schema','Unknown action.'],
 unsafe_text:['privacy','Decision contains restricted content.'],
 scope:['permission','Skill outside the permitted selection.'],
 refresh_denied:['permission','Refresh requires approval and qa-it-report.'],
 tool_limit:['limit','Three skills already used.'],
 final_call:['limit','Last call cannot start a tool or question.'],
 question_limit:['limit','Question allowance exhausted.'],
 missing_skill:['selection','Choose an available skill for tool use.',true],
 repeated_skill:['selection','Skill already used. Rely on existing evidence.',true],
 tool_text:['format','Tool calls require empty text.',true],
 unexpected_skill:['format','Use an empty skill for questions and reports.',true],
 empty_text:['format','Question or report requires text.',true],
 long_text:['format','Shorten question to 700 or report to 5500 characters.',true],
 premature_question:['evidence','Inspect permitted evidence before asking.',true],
 missing_evidence:['evidence','Finish requires evidence. Use a tool or explain limits.',true]
}
export function diagnostic(d){
 if(typeof d?.rule!=='string'||!Object.hasOwn(rules,d.rule)||!Number.isInteger(d.call)||d.call<1||d.call>6)return
 const [stage,message]=rules[d.rule]
 return {rule:d.rule,call:d.call,stage,message}
}
export function options(input){
 const used=new Set((input.events||[]).filter(e=>e.skill).map(e=>e.skill))
 const more=input.callsRemaining!==1
 const skills=more&&used.size<3?input.tools.map(t=>t.id).filter(id=>!used.has(id)):[]
 const actions=input.graphic&&!used.size&&skills.length?[]:['limited']
 if(skills.length)actions.push('use')
 if(input.canRefresh&&skills.includes('qa-it-report'))actions.push('refresh')
 if(used.size)actions.push('finish')
 if(more&&(!input.requirement||used.has('qa-it-report'))&&(input.events||[]).filter(e=>e.question).length<2)actions.push('ask')
 return {actions,skills}
}
export function validate(d,input,key,privateText){
 if(!d||typeof d!=='object'||Array.isArray(d)||Object.keys(d).length!==(input.report&&Object.hasOwn(d,'sections')?4:3)||
    !['action','skill','text'].every(k=>Object.hasOwn(d,k)&&typeof d[k]==='string'))return 'shape'
 const {action,skill,text}=d
 if(privateText.test(text)||text.includes(key))return 'unsafe_text'
 if(!['use','refresh','ask','finish','limited'].includes(action))return 'unknown_action'
 if(input.report){
  if(['finish','limited'].includes(action)){
   const error=planError(d.sections,input.report.refs,privateText,key)
   if(error)return error
  }else if(!Array.isArray(d.sections)||d.sections.length)return 'report_shape'
 }
 if(skill&&!input.tools.some(t=>t.id===skill))return 'scope'
 if(action==='refresh'&&(!input.canRefresh||skill!=='qa-it-report'))return 'refresh_denied'
 const {actions,skills}=options(input)
 if(action==='use'||action==='refresh'){
  if(input.callsRemaining===1)return 'final_call'
  if(input.events.filter(e=>e.skill).length>=3)return 'tool_limit'
  if(!skill)return 'missing_skill'
  if(!skills.includes(skill))return 'repeated_skill'
  if(text!=='')return 'tool_text'
  return
 }
 if(action==='ask'&&!actions.includes(action)){
  if(input.callsRemaining===1)return 'final_call'
  if(input.events.filter(e=>e.question).length>=2)return 'question_limit'
  return 'premature_question'
 }
 if(input.graphic&&!input.events.some(e=>e.skill)&&action==='limited'&&input.callsRemaining>1)return 'missing_evidence'
 if(skill)return 'unexpected_skill'
 if(!text.trim())return 'empty_text'
 if(text.length>(action==='ask'?700:5500))return 'long_text'
 if(action==='finish'&&!actions.includes(action))return 'missing_evidence'
}
export const repairable=rule=>rules[rule]?.[2]===true
