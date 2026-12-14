// Fixed A4 layout, measured in points. Encode one page at a time on mobile.
const W=595,H=842,ink='#13243c',muted='#506580',teal='#006c63',wash='#edf3f8';
const num=n=>String(n).padStart(2,'0');
export function wrap(ctx,value,width){
 const lines=[];let line='';
 for(const word of String(value||'').trim().split(/\s+/)){
  if(line&&ctx.measureText(line+' '+word).width>width){lines.push(line);line=''}
  for(const char of (line?' ':'')+word){
   if(line&&ctx.measureText(line+char).width>width){lines.push(line);line=''}
   line+=char;
  }
 }
 if(line)lines.push(line);
 return lines;
}
export function fit(w,h,x,y,width,height){
 const scale=Math.min(width/w,height/h);
 return [x+(width-w*scale)/2,y+(height-h*scale)/2,w*scale,h*scale];
}
export function encodePDF(pages,width,height){
 const parts=[],offsets=[0];let size=0;
 function put(value){parts.push(value);size+=typeof value==='string'?value.length:value.size}
 function object(id,body,bytes){
  offsets[id]=size;put(id+' 0 obj\n'+body);
  if(bytes){put('\nstream\n');put(bytes);put('\nendstream')}
  put('\nendobj\n');
 }
 const page=i=>3+i*3;
 put('%PDF-1.4\n');
 object(1,'<< /Type /Catalog /Pages 2 0 R >>');
 object(2,'<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>page(i)+' 0 R').join(' ')+'] >>');
 pages.forEach(({image,links},i)=>{
  const id=page(i),stream='q '+W+' 0 0 '+H+' 0 0 cm /A Do Q';
  const annotations=links.map(([x,y,w,h,n])=>'<< /Type /Annot /Subtype /Link /Rect ['+[x,H-y-h,x+w,H-y].join(' ')+'] /Border [0 0 0] /Dest ['+page(n)+' 0 R /Fit] >>').join(' ');
  object(id,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+W+' '+H+'] /Resources << /XObject << /A '+(id+1)+' 0 R >> >> /Contents '+(id+2)+' 0 R /Annots ['+annotations+'] >>');
  object(id+1,'<< /Type /XObject /Subtype /Image /ColorSpace /DeviceRGB /BitsPerComponent 8 /Width '+width+' /Height '+height+' /Filter /DCTDecode /Length '+image.size+' >>',image);
  object(id+2,'<< /Length '+stream.length+' >>',new Blob([stream]));
 });
 const xref=size;put('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
 for(const off of offsets.slice(1))put(String(off).padStart(10,'0')+' 00000 n \n');
 put('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
 return new Blob(parts,{type:'application/pdf'});
}
async function load(src){
 if(!/^data:image\/(jpeg|png|webp);base64,/.test(src||''))return null;
 const img=new Image();img.src=src;await img.decode();return img;
}
export async function makePDF(run,map,canvas=document.createElement('canvas'),read=load){
 if(!map.length)throw Error('No screens recorded.');
 canvas.width=W*3;canvas.height=H*3;
 const c=canvas.getContext('2d',{alpha:false}),pages=[],indexPages=Math.ceil(map.length/6),targets=[];
 c.scale(3,3);
 const face=(size,bold=false)=>{c.font=(bold?'bold ':'')+size+'px Arial, sans-serif'};
 function text(value,x,y,size,color=ink,bold=false,width=525){
  face(size,bold);c.fillStyle=color;
  let str=String(value??'');
  if(c.measureText(str).width>width){
   const chars=Array.from(str).slice(0,240);while(chars.length&&c.measureText(chars.join('')+'…').width>width)chars.pop();
   str=chars.join('')+'…';
  }
  c.fillText(str,x,y);
 }
 function rect(x,y,w,h,color){c.fillStyle=color;c.fillRect(x,y,w,h)}
 function start(kind){
  rect(0,0,W,H,'white');rect(0,0,W,6,teal);
  text(pages.length>=indexPages?'←   APPLICATION MAP':'QA  /  APPLICATION MAP',32,40,10,teal,true);text(kind,365,40,10,muted,true,198);
  rect(32,53,531,1,'#d7e2ea');
 }
 async function finish(links){
  rect(32,790,531,1,'#d7e2ea');
  text((run.packageName||'Application')+'   /   '+(run.build||'Build unknown'),32,812,9,muted,false,375);
  text('PAGE  '+num(pages.length+1),502,812,9,teal,true);
  const image=await new Promise((ok,no)=>canvas.toBlob(b=>b?ok(b):no(Error('Page encoding failed')),'image/jpeg',.93));
  pages.push({image,links});
 }
 async function picture(i,x,y,w,h,loaded){
  rect(x,y,w,h,wash);
  try{
   const img=loaded===undefined?await read(run.screens[i]?.screenshot):loaded;
   if(img&&img.width&&img.height){c.drawImage(img,...fit(img.width,img.height,x+5,y+5,w-10,h-10));return}
  }catch{}
  text('No screenshot',x+12,y+h/2,10,muted,true,w-24);
 }
 for(let part=0;part<indexPages;part++){
  start('OVERVIEW   /   '+num(map.length)+' SCREENS');
  text(run.appLabel||run.packageName||'Application map',32,91,23,ink,true);
  text('Build '+(run.build||'unknown')+'   ·   '+(run.status||'Recorded')+'   ·   '+(run.runId||''),32,114,10,muted);
  text('Select a screen to open its details',32,140,11,teal,true);
  const links=[];
  for(const [j,s] of map.slice(part*6,part*6+6).entries()){
   const x=32+(j%3)*181,y=158+Math.floor(j/3)*312;
   await picture(s.screen-1,x,y,169,221);
   text(num(s.screen)+'   '+(s.window||'Screen'),x,y+239,10,ink,true,167);
   text(s.next?'To '+num(s.next.screen)+'  →  '+s.next.action:'No recorded transition',x,y+258,10,teal,true,167);
   text(s.labels.length+' labels',x,y+275,9,muted);
   links.push([x,y,169,280,s.screen-1]);
  }
  await finish(links);
 }
 for(const s of map){
  const i=s.screen-1;targets[i]=pages.length;
  const overview=Math.floor(i/6),back=[[32,19,170,32,overview]];
  start('SCREEN   /   '+num(s.screen)+' OF '+num(map.length));
  text(s.window||'Screen '+s.screen,32,89,19,ink,true);
  const img=run.screens[i]?.screenshot;
  let loaded;try{loaded=await read(img)}catch{loaded=null}
  const wide=loaded&&loaded.width>loaded.height;
  await picture(i,32,113,wide?531:270,wide?287:635,loaded);
  let left=wide?32:322,width=wide?531:241;
  let y=wide?430:124;
  async function room(h){
   if(y+h<=766)return false;
   await finish(back);start('SCREEN   /   '+num(s.screen)+'   ·   CONTINUED');
   text(s.window||'Screen',32,87,17,ink,true);
   y=122;left=32;width=531;return true;
  }
  const action=s.next?'Next · Screen '+num(s.next.screen):'No recorded transition';
  text(action,left,y,12,teal,true,width);y+=21;
  face(11);for(const line of wrap(c,s.next?.action,width-5)){await room(16);text(line,left,y,11,ink,false,width);y+=16}
  y+=20;await room(42);text('VISIBLE LABELS   /   '+s.labels.length,left,y,10,muted,true,width);y+=22;
  if(!s.labels.length)text('No labels recorded',left,y,11,muted);
  for(const [k,label] of s.labels.entries()){
   face(11);let lines=wrap(c,label,width-29);
   if(await room(Math.min(590,lines.length*15+10))){
    face(11);lines=wrap(c,label,width-29);
   }
   text(num(k+1),left,y,9,teal,true);
   for(const line of lines){await room(15);text(line,left+26,y,11,ink,false,width-26);y+=15}
   y+=8;
  }
  await finish(back);
 }
 for(const p of pages.slice(0,indexPages))for(const link of p.links)link[4]=targets[link[4]];
 const result=encodePDF(pages,canvas.width,canvas.height);canvas.width=canvas.height=1;
 return result;
}
