import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {homedir,tmpdir} from 'node:os'
import {mkdtemp,rm,chmod,lstat,readdir,readFile,writeFile,symlink,link,unlink} from 'node:fs/promises'
import {join} from 'node:path'
import {createRadarStore,defaultDirectory} from './radar-store.cjs'

const report='AI Radar · 12 Mar 2026 – 18 Mar 2026 UTC\n\nMarket context\nNo data.\n\nCoverage and limits\nPublic feeds.'
async function fixture(t){
  const dir=await mkdtemp(join(tmpdir(),'asqo-state-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const root=join(dir,'.asqo-radar')
  return {dir,root,latest:join(root,'latest.json'),store:createRadarStore(root)}
}

test('the latest state survives restarts with private permissions and no history',async t=>{
  const {root,store,latest}=await fixture(t)
  assert.equal(defaultDirectory(),join(homedir(),'.asqo-radar'))
  assert.deepEqual(await store.read(),{status:'empty'})
  assert.equal(await store.ensure(),root)
  assert.equal((await lstat(root)).mode&0o777,0o700)
  const id=randomUUID(),start=await store.begin(id)
  assert.equal(start.status,'running')
  assert.equal(start.finishedAt,null)
  assert.ok(!('report' in start))
  assert.equal(new Date(start.startedAt).toISOString(),start.startedAt)
  const saved=await store.finish(id,'completed',report)
  assert.equal(saved.startedAt,start.startedAt)
  assert.equal(new Date(saved.finishedAt).toISOString(),saved.finishedAt)
  assert.equal(saved.report,report)
  assert.deepEqual(await createRadarStore(root).read(),saved)
  assert.equal((await lstat(latest)).mode&0o777,0o600)
  const next=await store.begin(randomUUID())
  assert.deepEqual(await store.read(),next)
  assert.deepEqual(await readdir(root),['latest.json'])
  assert.doesNotMatch(await readFile(latest,'utf8'),/AI Radar|Public feeds/)
})

test('late and repeated completions cannot replace a newer run or disclose failed output',async t=>{
  const {store}=await fixture(t)
  const old=randomUUID(),id=randomUUID()
  assert.deepEqual(await store.finish(old,'failed'),{status:'empty'})
  await store.begin(old)
  const current=await store.begin(id)
  assert.deepEqual(await store.finish(old,'completed',report),current)
  for(const status of ['cancelled','failed']){
    const runId=randomUUID()
    await store.begin(runId)
    const result=await store.finish(runId,status,'DO_NOT_RETAIN')
    assert.equal(result.status,status)
    assert.ok(!('report' in result))
    assert.deepEqual(await store.finish(runId,'completed',report),result)
    assert.deepEqual(await store.read(),result)
    assert.doesNotMatch(JSON.stringify(result),/DO_NOT_RETAIN/)
  }
})

test('invalid IDs, manual drafts, oversized output and credentials stay out of public reports',async t=>{
  const {store,root}=await fixture(t)
  for(const id of ['','../fake',undefined,null,12])await assert.rejects(store.begin(id))
  const runId=randomUUID(),running=await store.begin(runId)
  for(const status of ['running','oops','empty'])await assert.rejects(store.finish(runId,status))
  for(const bad of [null,undefined,'','AI Radar · draft for review\nPrivate notes',report.replace('AI Radar','Private notes'),
    report+'\0',report+'\nAuthorization: Bearer DO_NOT_RETAIN',report+'\nsk-'+'a'.repeat(25),report.padEnd(100001,'.')]){
    await assert.rejects(store.finish(runId,'completed',bad),e=>!e.message.includes('DO_NOT_RETAIN'))
    assert.deepEqual(await store.read(),running)
  }
  const exact=report.padEnd(100000,'漢')
  assert.equal((await store.finish(runId,'completed',exact)).report,exact)
  assert.equal((await store.read()).report,exact)
  assert.deepEqual(await readdir(root),['latest.json'])
})

test('unsafe directories, link targets and insecure report files are rejected',async t=>{
  const {root,dir,store,latest}=await fixture(t)
  await symlink(dir,root)
  await assert.rejects(store.ensure())
  await unlink(root)
  await store.ensure()
  await chmod(root,0o755)
  await assert.rejects(store.begin(randomUUID()))
  await chmod(root,0o700)
  const external=join(dir,'external')
  await writeFile(external,'private',{mode:0o600})
  for(const create of [symlink,link]){
    await create(external,latest)
    await assert.rejects(store.read())
    await assert.rejects(store.begin(randomUUID()))
    await unlink(latest)
  }
  await symlink(external,join(root,'.writing'))
  await assert.rejects(store.begin(randomUUID()))
  assert.equal(await readFile(external,'utf8'),'private')
  await writeFile(latest,'{}',{mode:0o600})
  await chmod(latest,0o644)
  await assert.rejects(store.read(),/private/)
})

test('malformed, oversized or unexpected state cannot pass through a stdio read',async t=>{
  const {store,latest}=await fixture(t)
  const running=await store.begin(randomUUID())
  for(const payload of ['DO_NOT_RETAIN','x'.repeat(400001),JSON.stringify({...running,report}),
    JSON.stringify({...running,credentials:'DO_NOT_RETAIN'}),JSON.stringify({...running,startedAt:'invalid'}),
    JSON.stringify({...running,status:'completed',finishedAt:running.startedAt})]){
    await writeFile(latest,payload)
    await assert.rejects(store.read(),e=>e.message==='Invalid local AI Radar state.')
  }
})

test('independent readers see whole states and a competing stale completion never wins',async t=>{
  const {root,store}=await fixture(t),other=createRadarStore(root)
  const id=randomUUID(),next=randomUUID()
  await store.begin(id)
  await Promise.all([other.begin(next),store.finish(id,'completed',report),...Array.from({length:8},()=>other.read())])
  const latest=await store.read()
  assert.equal(latest.runId,next)
  assert.equal(latest.status,'running')
  assert.ok(!('report' in latest))
})
