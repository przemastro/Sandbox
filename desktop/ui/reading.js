const safe=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
function tokens(s){
 return s.split(/("[^"]*"|„[^”]*”|“[^”]*”|`[^`]*`|\*\*[^*]+\*\*|\b\d+(?:[.,:]\d+)*\b)/g).map((part,i)=>{
  if(i%2===0)return safe(part);
  if(part.startsWith('**'))return '<b>'+safe(part.slice(2,-2))+'</b>';
  return '<span class="'+(/^\d/.test(part)?'qty':'literal')+'">'+safe(part)+'</span>';
 }).join('');
}
export function reading(source,kind='gherkin'){
 const story=kind==='story';
 const lines=String(source??'').trim().split(/\r?\n/).map(raw=>{
  const line=raw.trim();
  if(!line)return '<div class="read-gap"></div>';
  if(story){
   if(/^#{1,6}\s/.test(line))return '<div class="read-title">'+tokens(line.replace(/^#+\s+/,''))+'</div>';
   const bullet=line.match(/^([-*+] |\d+[.)] )(.+)$/);
   if(bullet)return '<div class="read-point"><b>'+(/\d/.test(bullet[1])?bullet[1]:'• ')+'</b><span>'+tokens(bullet[2])+'</span></div>';
  }else if(/^[@#]/.test(line))return '<div class="read-meta">'+safe(line)+'</div>';
  const match=line.match(/^(Feature:|Background:|Scenario(?: Outline)?:|Examples:|Given|When|Then|And|But|Zakładając|Mając|Jeżeli|Kiedy|Wtedy|Oraz|Ale|I)(?=\s|$)(.*)$/);
  if(!match)return '<div>'+tokens(line)+'</div>';
  const [_,word,body]=match;
  const type=word.endsWith(':')?'read-title':/^(Then|Wtedy)$/.test(word)?'read-step check':'read-step';
  return '<div class="'+type+'"><b>'+word+'</b>'+tokens(body)+'</div>';
 });
 return '<div class="qa-reading '+(story?'prose':'syntax')+'">'+lines.join('')+'</div>';
}
