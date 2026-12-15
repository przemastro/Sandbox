import {reading} from './reading.js';
import {failurePanel} from './evidence.js';

const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export function resultView(row,index=0){
 const source=String(row.scenario||'').trim();
 const title=row.title||source.split('\n')[0].replace(/^Scenario:\s*/,'');
 const trace=String(row.note||'').trim();
 const failure=row.result==='Fail';
 const verdict=failure?failurePanel([row],index,true):
  '<strong class="verdict '+(row.result==='Pass'?'v-pass':'v-uncertain')+'">'+escape(row.result)+'</strong>';
 const message=!failure&&trace&&!trace.split('\n')[0].endsWith(' ✓')?trace.split('\n')[0]:'';
 const extra=trace.split('\n').filter(line=>line!==message&&line!=='Bridge reported failure'&&!line.startsWith('Visible:')&&!/^(Given|When|Then|And|But) .+ — /.test(line)).join('\n').trim();
 const section=(name,body)=>'<details class="read-toggle"><summary>'+name+'</summary>'+body+'</details>';
 return '<div class="scenario-result">'+(title?'<strong>'+escape(title)+'</strong>':'')+verdict+
  (message?'<p>'+escape(message)+'</p>':'')+
  (source.includes('\n')?section('Gherkin',reading(source)):'')+
  (extra?section('Execution log',reading(extra)):'')+'</div>';
}
export function showValue(host,value){
 if(value?.rows?.length&&Array.isArray(value.rows)&&value.rows.every(r=>r?.result&&r.scenario)){
  host.innerHTML=value.rows.map(resultView).join('');return;
 }
 if(Array.isArray(value)&&value.length&&value.every(v=>typeof v==='string'&&/^\s*(Scenario:|Feature:|@)/.test(v))){
  host.innerHTML=value.map(v=>reading(v)).join('');return;
 }
 host.textContent=JSON.stringify(value,null,2);
}
