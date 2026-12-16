import {files,revision} from './snapshot.js';
import {readConfig,saveConfig} from './source-config.js';
import {check} from './quarantine.js';
export const repo='local/qa-demo';
export function localRead(name,ref,path=''){
  if(name!==repo||ref!==revision)throw Error('Offline profile · source or revision unavailable');
  if(!path)return revision;
  if(!Object.hasOwn(files,path))throw Object.assign(Error('Missing local file'),{status:404});
  return files[path];
}
export function localTree(source){
  localRead(source.name,source.ref);
  return {sha:revision,tree:{truncated:false,tree:Object.keys(files).map(path=>({path,type:'blob'}))}};
}
export function authorize(m){
  if(m.repo!==repo&&globalThis.desktopHost?.connected){
    if(!/^[a-f0-9]{40}$/i.test(m.sha))throw Error('Pinned revision required')
    const isolated=!m.capabilities?.length
    return check([{id:m.repo+'/'+m.id,revision:m.sha,isolated,version:isolated?m.version:undefined}])
  }
  localRead(m.repo,m.sha);
  check([{id:repo+'/'+m.id,revision,isolated:true,version:m.version}]);
}
export function setup(){
  if(!localStorage.getItem('qa-public-sources-v1'))saveConfig([{name:repo,ref:revision,id:repo,kind:'skills',path:''}]);
  document.querySelector('#local-demo').onclick=()=>{
    saveConfig([...readConfig().filter(s=>s.name!==repo),{name:repo,ref:revision,id:repo,kind:'skills',path:''}]);
    location.reload();
  };
}
