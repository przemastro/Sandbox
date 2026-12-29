const key='qa-public-sources-v1';
export const validRepo=s=>typeof s==='string'&&/^[a-z0-9][a-z0-9-]*\/[a-z0-9_.-]+$/i.test(s)&&!['.','..'].includes(s.split('/')[1]);
export function projectRepository(input){
 let value=input.trim();
 if(/^git@github\.com:/i.test(value))value=value.slice(value.indexOf(':')+1);
 if(validRepo(value))return value.replace(/\.git$/i,'');
 if(/^(www\.)?github\.com\//i.test(value))value='https://'+value;
 let url;
 try{url=new URL(value)}catch{throw Error('Use owner/repository or https://github.com/owner/repository.');}
 if(!['https://github.com','https://www.github.com'].includes(url.origin)||url.username||url.password)
  throw Error('Use a github.com repository link. Enter the access token separately.');
 const [,owner,name,section]=url.pathname.split('/');
 const repo=owner+'/'+(name||'').replace(/\.git$/i,'');
 if(!validRepo(repo)||!owner||!name||(section&&!['tree','blob'].includes(section)))
  throw Error('Use the repository home, file or folder link, including owner and repository name.');
 return repo;
}
export const validRef=s=>typeof s==='string'&&/^[a-z0-9_][a-z0-9_./-]{0,180}$/i.test(s)&&!s.split('/').some(v=>!v||v==='.'||v==='..');
export const validPath=s=>typeof s==='string'&&s.length<=512&&s.split('/').every(v=>v&&v!=='.'&&v!=='..'&&/^[\w. -]+$/u.test(v));
export const activeSource=s=>s.active===undefined||s.active===true
export function readConfig(fallback=[]){
 try{
  const items=JSON.parse(localStorage.getItem(key)||'[]');
  return items.filter(s=>validRepo(s.name)&&validRef(s.ref)&&['skills','knowledge','both'].includes(s.kind)&&(s.kind==='skills'||validPath(s.path)));
 }catch{return fallback}
}
export function saveConfig(sources){localStorage.setItem(key,JSON.stringify(sources));}
export const hasSources=s=>s.some(r=>r.kind==='skills'||r.kind==='both');

export function applicationRepo(target){
 if(target==='pl.asqo.trails')return 'przemastro/asqo-demo-android';
 const repo=target&&localStorage.getItem('qa-app-repository:'+target);
 return validRepo(repo)?repo:null;
}

const projectTokens=new Map();
let unlockedGithubToken='';
export function setUnlockedGithubToken(token){unlockedGithubToken=token||''}
export function clearProjectTokens(){projectTokens.clear();unlockedGithubToken=''}
export async function findingWriteToken(repo){
 if(!validRepo(repo))throw Error('Choose a valid GitHub repository.');
 const token=projectToken(repo)||unlockedGithubToken;
 if(!token)throw Error('Unlock Credential Vault in Connect or connect a write token for '+repo+'.');
 return token;
}
export function setProjectToken(repo,token){
 if(!validRepo(repo))return;
 if(token)projectTokens.set(repo.toLowerCase(),token);
 else projectTokens.delete(repo.toLowerCase());
}
export function projectToken(repo){return validRepo(repo)?projectTokens.get(repo.toLowerCase())||'':''}
export async function restoreProjectToken(repo,mediation){
 if(!validRepo(repo)||!globalThis.PasswordCredential||!navigator.credentials)return '';
 const saved=await navigator.credentials.get({password:true,mediation});
 if(saved?.type!=='password'||saved.id.toLowerCase()!=='github:'+repo.toLowerCase())return '';
 return saved.password;
}

export function sourceGithubToken(repo){
 return validRepo(repo)?unlockedGithubToken.trim():'';
}
