import {execFileSync,spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {lstatSync,readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath,pathToFileURL} from 'node:url'
const root=fileURLToPath(new URL('.',import.meta.url))
const git=(cwd,...args)=>execFileSync('git',args,{cwd,maxBuffer:16000000})
export function release(cwd=root,write=false){
 const entries=git(cwd,'ls-files','--stage','-z','--','.').toString().split('\0').filter(Boolean)
 if(!entries.length)throw Error('Missing Git index')
 const rows=[],tests=[]
 for(const entry of entries){
  const m=/^100(?:644|755) ([0-9a-f]+) 0\t([^\r\n\t]+)$/.exec(entry)
  if(!m)throw Error('Unsupported or unmerged entry')
  const [,oid,name]=m
  if(name==='SHA256SUMS'||name==='.gitignore'||name.split('/').includes('node_modules'))continue
  const path=cwd+'/'+name
  if(!lstatSync(path).isFile())throw Error('Missing regular file '+name)
  const data=readFileSync(path)
  const hash=createHash(oid.length===40?'sha1':'sha256').update('blob '+data.length+'\0').update(data).digest('hex')
  if(hash!==oid)throw Error('Review and stage changes first: '+name)
  rows.push(createHash('sha256').update(data).digest('hex')+'  ./'+name+'\n')
  if(/\.[cm]?js$/.test(name)&&(/(?:^|[.\/-])(?:test|spec)\.[cm]?js$/.test(name)||/['"]node:test['"]/.test(data.toString())))tests.push('./'+name)
 }
 const manifest=cwd+'/SHA256SUMS'
 const expected=rows.join('')
 if(!expected||!tests.length)throw Error('Empty release or test suite')
 if(write){
  try{if(!lstatSync(manifest).isFile()||lstatSync(manifest).nlink!==1)throw Error('Unsafe manifest')}catch(e){if(e.code!=='ENOENT')throw e}
  writeFileSync(manifest,expected)
 }
 else if(!entries.some(e=>e.endsWith('\tSHA256SUMS'))||!lstatSync(manifest).isFile()||readFileSync(manifest,'utf8')!==expected||git(cwd,'show',':./SHA256SUMS').toString()!==expected)throw Error('Manifest missing, incomplete or incorrect')
 return {tests,count:rows.length}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const mode=process.argv[2]||'verify'
 if(!['write','verify','test'].includes(mode))throw Error('Invalid release operation')
 if(mode==='test'){
  const tracked=new Set(git(root,'ls-files','-z','--','.').toString().split('\0'))
  const paths=git(root,'ls-files','--cached','--others','--exclude-standard','-z','--','.').toString().split('\0').filter(Boolean)
  const tests=[...new Set(paths.filter(p=>!p.split('/').includes('node_modules')&&/\.[cm]?js$/.test(p)&&(
    /(?:^|[.\/-])(?:test|spec)\.[cm]?js$/.test(p)||tracked.has(p)&&/['"]node:test['"]/.test(readFileSync(root+p,'utf8'))
  )).map(p=>'./'+p))]
  if(!tests.length)throw Error('No tests found')
  console.log('Running',tests.length,'test files')
  const child=spawnSync(process.execPath,['--test',...tests],{cwd:root,stdio:'inherit'})
  if(child.error)throw child.error
  process.exit(child.status??1)
 }
 const {tests,count}=release(root,mode==='write')
 console.log(mode==='write'?'Generated':'Verified',count,'files;',tests.length,'test files')
}
