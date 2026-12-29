export function historyLabel(run){
 const status=String(run.status||'Unknown');
 const completed=status.toLowerCase()==='completed';
 if(run.name==='Map Application'&&completed&&run.context?.evidence?.coverage?.partial)return 'Partial Coverage';
 return completed?'Completed':status.charAt(0).toUpperCase()+status.slice(1);
}
export function stepDetails(events,index){
 const relevant=events.filter(e=>e.index===index||(index===2&&e.index==null&&e.name==='Acceptance criteria review'));
 const calls=relevant.filter(e=>e.requested);
 const known=calls.filter(e=>Number.isFinite(e.usage?.input)&&Number.isFinite(e.usage?.output));
 const input=known.reduce((n,e)=>n+e.usage.input,0),output=known.reduce((n,e)=>n+e.usage.output,0);
 const models=[...new Set(calls.map(e=>e.model||e.routing?.actual||'Unavailable'))];
 const counts=known.length?input.toLocaleString('en-GB')+' input · '+output.toLocaleString('en-GB')+' output · '+(input+output).toLocaleString('en-GB')+' total':'Unavailable';
 return {last:relevant.at(-1),models:models.join(', '),tokens:calls.length?'Tokens · '+counts+(known.length&&known.length<calls.length?' (partial)':''):''};
}
