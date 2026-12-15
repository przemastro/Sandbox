export function parseFeature(text,scope,file){
 const mode=String(scope||'').trim().toLowerCase();
 if(!['sanity','smoke','regression','selected files'].includes(mode))throw Error('Choose Sanity, Smoke, Regression or Selected files.');
 let tags=[],shared=[],current,header=false,phase=0;
 const rows=[];
 const fail=msg=>{throw Error(file+' · '+msg)};
 for(const raw of text.split(/\r?\n/)){
  const line=raw.trim();
  if(!line||line.startsWith('#'))continue;
  if(line.startsWith('@')){
   const add=line.toLowerCase().split(/\s+/);
   if(add.some(t=>!/^@[^@\s]+$/.test(t)))fail('Invalid tags');
   tags.push(...add);continue;
  }
  if(/^Feature:\s*\S/.test(line)){
   if(header||current)fail('Unexpected Feature');
   shared=tags;tags=[];header=true;continue;
  }
  if(/^Scenario:\s*\S/.test(line)){
   if(!header&&mode!=='selected files')fail('Missing Feature header');
   current={file,name:line.slice(9).trim(),lines:[line],tags:[...shared,...tags]};
   tags=[];phase=0;rows.push(current);continue;
  }
  const op=line.match(/^(Given|When|Then|And|But)\s+\S/)?.[1];
  if(!current||tags.length||!op)fail('Unsupported Gherkin line: '+line.slice(0,100));
  const next=['','Given','When','Then'].indexOf(op);
  if(next<0?!phase:next!==phase+1)fail('Expected Given, When, Then in order · '+current.name);
  if(next>0)phase=next;
  current.lines.push(line);
 }
 if(tags.length)fail('Orphan tags');
 if(!rows.length||rows.some(r=>!r.lines.some(l=>/^Then\s/.test(l))))fail('Missing or incomplete scenario');
 return rows.filter(r=>matchesScope(r,mode));
}
export function matchesScope(row,scope){
 const mode=scope.toLowerCase();
 return mode==='selected files'||row.tags.includes('@'+mode)||(mode==='sanity'&&row.tags.includes('@smoke'));
}

export function exportFeature(scenarios){
 if(!scenarios.length)throw Error('Missing scenarios');
 return '@regression\nFeature: Android stories\n\n'+scenarios.join('\n\n');
}
export function validDraft(s){
 if(typeof s!=='string'||!s.trim().startsWith('Scenario:'))return false;
 try{return parseFeature(s,'Selected files','draft').length===1}catch{return false}
}
