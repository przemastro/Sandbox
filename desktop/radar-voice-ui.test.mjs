import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {manager} from './ui/assistant-core.js'
import {listenForRadar} from './ui/radar.js'

function bridge(){
 let receive,execute
 const replies=[],reads=[]
 const state={enabled:true,model:'free',ack:()=>true,read:async()=>'Public report'}
 const host={
  connected:true,
  onRadarCommand(fn){receive=fn},
  async radarReply(...args){
   replies.push(args)
   return args[1]==='running'?state.ack():true
  }
 }
 const jobs=manager({intelligence:(_,signal)=>execute(signal)},()=>false,()=>{})
 listenForRadar(host,{
  get voiceModel(){return state.model},
  capture(manual){
   reads.push([manual,state.model])
   return state.read
  }
 },{
  enabled:()=>state.enabled,
  busy:()=>jobs.running('intelligence'),
  start(fn){
   execute=fn
   return jobs.start('intelligence','ai-research-radar',state.enabled)
  }
 })
 return {host,state,replies,reads,jobs,send:receive}
}

test('only the public report from the acknowledged job reaches Codex',async()=>{
 const {send,replies,reads,jobs}=bridge()
 const runId=randomUUID()
 await send({runId,model:'astra',manual:true,input:'ignored'})
 assert.deepEqual(reads,[[false,'free']])
 assert.deepEqual(replies,[[runId,'running'],[runId,'completed','Public report']])
 assert.equal(jobs.history()[0].status,'completed')
 assert.doesNotMatch(JSON.stringify(jobs.history()),/Public report/)
})

test('offline, disabled and unavailable models reject before dispatch',async()=>{
 const {host,state,send,replies,reads}=bridge()
 await send({runId:'invalid'})
 host.connected=false
 await send({runId:randomUUID()})
 host.connected=true
 state.enabled=false
 await send({runId:randomUUID()})
 state.enabled=true
 state.model=null
 await send({runId:randomUUID()})
 assert.deepEqual(replies.map(r=>r.slice(1)),[['unavailable'],['unavailable'],['unavailable']])
 assert.deepEqual(reads,[])
})

test('acknowledgement must be true and the selected model must be unchanged',async()=>{
 const {state,send,replies,reads}=bridge()
 state.ack=()=>false
 await send({runId:randomUUID()})
 state.ack=()=>{throw Error('IPC rejected')}
 await send({runId:randomUUID()})
 state.ack=()=>{state.model='astra';return true}
 await send({runId:randomUUID()})
 assert.deepEqual(replies.map(r=>r[1]),['running','running','running','unavailable'])
 assert.deepEqual(reads,[])
})

test('a local job winning the acknowledgement race cannot supply the voice response',async()=>{
 const {state,send,replies,reads,jobs}=bridge()
 let release
 state.ack=()=>{
  void jobs.routine('intelligence','ai-research-radar',true,()=>new Promise(resolve=>{release=resolve}))
  return true
 }
 const runId=randomUUID()
 await send({runId})
 assert(jobs.running('intelligence'))
 release({state:'completed',text:'Local only'})
 assert.deepEqual(replies,[[runId,'running'],[runId,'busy']])
 assert.deepEqual(reads,[])
})

test('a concurrent request is busy and Stop discards even a late public result',async()=>{
 const {state,send,replies,reads,jobs}=bridge()
 const runId=randomUUID(),other=randomUUID()
 state.read=signal=>new Promise(resolve=>signal.addEventListener('abort',()=>resolve('Late result')))
 const pending=send({runId})
 await new Promise(resolve=>setImmediate(resolve))
 await send({runId})
 await send({runId:other})
 jobs.stop('intelligence')
 await pending
 assert.deepEqual(replies,[[runId,'running'],[other,'busy'],[runId,'cancelled']])
 assert.equal(reads.length,1)
})

test('Astra failure does not retry for free or disclose error details',async()=>{
 const {state,send,replies,reads}=bridge()
 state.model='astra'
 state.read=async()=>{throw Error('Internal details')}
 const runId=randomUUID()
 await send({runId})
 assert.deepEqual(replies,[[runId,'running'],[runId,'failed']])
 assert.deepEqual(reads,[[false,'astra']])
})
