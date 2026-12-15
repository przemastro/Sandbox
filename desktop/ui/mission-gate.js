import {audit} from './security-audit.js';
import {partition,savedApprovals} from './quarantine.js';
import {validateAll} from './skill-validator.js';

// Workflow adapters use the same revision identity as discoverChatSkills.
function adapter(meta){
 return {id:meta.repo+'/'+meta.name,revision:meta.revision};
}
export async function restoreChecks(metadata,read,invoke,workflow){
 const skills=metadata.filter(Boolean).map(adapter);
 await validateAll(savedApprovals(skills),read,invoke,workflow);
}
export function gateReason(meta){
 if(!meta?.revision||!meta.repo||!meta.name)return 'Skill revision unavailable';
 try{
  const {approved,rejected}=partition([adapter(meta)]);
  if(approved.length)return '';
  return meta.name+' · '+(rejected.length?'Rejected':'Quarantined')+' · '+meta.revision.slice(0,8)+' · Connections → Sources → Review skills';
 }catch{return 'Skill approval unavailable. Check browser storage.'}
}
export function requireApproval(meta,missionId){
 const reason=gateReason(meta);
 audit('skills','execution',reason?'DENY':'ALLOW',reason?'approval-required':'approved',{revision:meta?.revision,missionId});
 if(reason)throw Error(reason);
}
