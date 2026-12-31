// Fixed identifiers cross the provider boundary. No points, paths or markup.
export const charts={weekly:['timeline'],daily:['bars','line','table'],unique:['line','bars','table'],outlook:['bars','table'],quality:['table'],limits:['note']}
export function reportSchema(refs){
 const properties={heading:{type:'string'},finding:{type:'string'},basis:{type:'string',enum:refs},chart:{type:'string',enum:[...new Set(refs.flatMap(k=>charts[k]))]}}
 return {type:'array',items:{type:'object',additionalProperties:false,required:Object.keys(properties),properties}}
}
export function planError(sections,refs,privateText,key){
 if(!Array.isArray(sections)||!sections.length||sections.length>6)return 'report_shape'
 const seen=new Set()
 for(const s of sections){
  if(!s||Object.keys(s).length!==4||!['heading','finding','basis','chart'].every(k=>typeof s[k]==='string'))return 'report_shape'
  if([s.heading,s.finding].some(v=>privateText.test(v)||(key&&v.includes(key))))return 'unsafe_text'
  if(!s.heading.trim()||s.heading.length>96||!s.finding.trim()||s.finding.length>900)return 'report_shape'
  if(!refs.includes(s.basis)||!Object.hasOwn(charts,s.basis)||!charts[s.basis].includes(s.chart)||seen.has(s.basis))return 'report_reference'
  seen.add(s.basis)
 }
 if(!refs.includes('weekly')&&refs.some(k=>['daily','unique','outlook'].includes(k))&&
    refs.filter(k=>['daily','unique','outlook'].includes(k)).every(k=>sections.some(s=>s.basis===k&&s.chart==='table')))return 'report_reference'
 if(refs.length>1&&sections.every(s=>s.chart==='note'))return 'report_reference'
}
