import test from 'node:test'
import assert from 'node:assert/strict'
import {tmpdir} from 'node:os'
import {join,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {mkdtemp,rm,readFile,writeFile,readdir,lstat,symlink,unlink,chmod} from 'node:fs/promises'
import {setup} from './radar-setup.cjs'
import {createRadarStore} from './radar-store.cjs'

const directory=dirname(fileURLToPath(import.meta.url))
const script=join(directory,'radar-mcp.cjs')
const name='asqo-radar'
const get=['mcp','get',name,'--json']
const add=['mcp','add',name,'--',process.execPath,script]
const hidden='PRIVATE_PROCESS_OUTPUT'
const absent={status:1,stderr:"Error: No MCP server named 'asqo-radar' found."}
const success={status:0,stdout:hidden,stderr:hidden}
const config={name,enabled:true,transport:{type:'stdio',command:process.execPath,args:[script]}}
const found={status:0,stdout:JSON.stringify(config)}
async function fixture(t,...results){
  const parent=await mkdtemp(join(tmpdir(),'asqo-setup-'))
  t.after(()=>rm(parent,{recursive:true,force:true}))
  const root=join(parent,'.asqo-radar'),path=join(root,'bridge.json')
  const store=createRadarStore(root)
  const calls=[]
  const spawn=(cmd,args,options)=>{
    assert.equal(cmd,'codex')
    assert.equal(options.shell,false)
    assert.deepEqual(options.stdio,['ignore','pipe','pipe'])
    assert.ok(options.timeout>0)
    calls.push(args)
    assert.ok(results.length,'unexpected CLI operation')
    return results.shift()
  }
  return {run:args=>setup(args,{store,spawn}),calls,root,path,store,parent}
}

test('setup verifies the exact command and argument before publishing a private marker',async t=>{
  const {run,calls,root,path}=await fixture(t,absent,success,found,found)
  const result=await run()
  assert.match(result,/registration verified/)
  assert.doesNotMatch(result,/PRIVATE_PROCESS_OUTPUT/)
  assert.deepEqual(calls,[get,add,get])
  assert.deepEqual(JSON.parse(await readFile(path,'utf8')),{directory})
  assert.equal((await lstat(path)).mode&0o777,0o600)
  const inode=(await lstat(path)).ino
  await run()
  assert.deepEqual(calls,[get,add,get,get])
  assert.equal((await lstat(path)).ino,inode)
  assert.deepEqual(await readdir(root),['bridge.json'])
})

test('setup refuses to replace other, disabled or unreadable entries',async t=>{
  for(const entry of [{...config,enabled:false},{...config,name:'other'},
    {...config,transport:{...config.transport,command:'other'}},
    {...config,transport:{...config.transport,args:[script,'--extra']}},
    {...config,transport:{type:'streamable_http',url:'https://example.org'}}]){
    const {run,calls,root}=await fixture(t,{status:0,stdout:JSON.stringify(entry)})
    await assert.rejects(run(),/not replaced/)
    assert.deepEqual(calls,[get])
    assert.deepEqual(await readdir(root),[])
  }
})

test('CLI errors, bad JSON and unverified writes cannot enable access or leak process output',async t=>{
  for(const attempts of [[success],[{status:1,stderr:hidden}],[{error:{code:'ETIMEDOUT'},stderr:hidden}],
    [absent,{status:1,stderr:hidden}],[absent,success,absent],[absent,success,success]]){
    const {run,calls,root}=await fixture(t,...attempts)
    await assert.rejects(run(),error=>!error.message.includes(hidden))
    assert.equal(calls.length,attempts.length)
    assert.deepEqual(await readdir(root),[])
  }
})

test('a missing CLI suggests manual setup but requires separate explicit opt-in',async t=>{
  const {run,calls,root,path}=await fixture(t,{error:{code:'ENOENT'}})
  await assert.rejects(run(),error=>error.message.includes('--manual')&&error.message.includes('Settings → MCP servers')&&
    error.message.includes(process.execPath)&&error.message.includes(script))
  assert.deepEqual(await readdir(root),[])
  const guide=await run(['--manual'])
  assert.match(guide,/STDIO/)
  assert.ok(guide.includes(script))
  assert.doesNotMatch(guide,/registration verified/)
  assert.deepEqual(JSON.parse(await readFile(path,'utf8')),{directory})
  assert.deepEqual(calls,[get])
})

test('disable removes only this copy’s marker, without invoking Codex or deleting reports',async t=>{
  const {run,calls,root,store}=await fixture(t)
  const current=await store.begin(crypto.randomUUID())
  await run(['--manual'])
  await run(['--disable'])
  await run(['--disable'])
  assert.deepEqual(await store.read(),current)
  assert.deepEqual(await readdir(root),['latest.json'])
  assert.deepEqual(calls,[])
})

test('invalid flags and unsafe markers stop setup before any CLI action',async t=>{
  const {run,calls,root,path,store,parent}=await fixture(t)
  await store.ensure()
  for(const args of [['--other'],['--manual','--disable']])await assert.rejects(run(args))
  const other=join(parent,'other')
  await writeFile(other,JSON.stringify({directory}),{mode:0o600})
  await symlink(other,path)
  for(const args of [[],['--manual'],['--disable']])await assert.rejects(run(args))
  await unlink(path)
  await writeFile(path,JSON.stringify({directory:root}),{mode:0o600})
  for(const args of [[],['--manual'],['--disable']])await assert.rejects(run(args))
  await chmod(path,0o644)
  await assert.rejects(run(),/Unsafe/)
  assert.equal((await readdir(root)).length,1)
  assert.deepEqual(JSON.parse(await readFile(other,'utf8')),{directory})
  assert.deepEqual(calls,[])
})
