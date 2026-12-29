import test from 'node:test'
import assert from 'node:assert/strict'
import {mountReminder} from './ui/pause-reminder.js'
function fixture(on=true){
 const nodes=[]
 const doc={createElement(tag){
  const n={tag,style:{},ownerDocument:doc,isConnected:true,setAttribute(){},append(){}}
  nodes.push(n)
  return n
 }}
 doc.body=doc.createElement('body')
 const container=doc.createElement('section')
 const status={on,stop:false,now:Date.parse('2026-01-02T10:00:00Z'),timers:new Map()}
 const clock={Date:{now:()=>status.now},setTimeout(fn,delay){status.timers.set(fn,delay);return fn},clearTimeout(fn){status.timers.delete(fn)}}
 const refresh=mountReminder(container,{enabled:()=>status.on,halted:()=>status.stop,clock})
 const button=text=>nodes.find(n=>n.tag==='button'&&n.textContent===text)
 const byTag=tag=>nodes.find(n=>n.tag===tag)
 return {status,button,byTag,refresh,container}
}
test('offer alone, decline and refresh never schedule a notification',()=>{
 const {status,button,refresh}=fixture()
 assert.equal(status.timers.size,0)
 button('Not now').onclick()
 refresh()
 assert(button('Set reminder').hidden)
 assert(!button('Choose another time').hidden)
 assert.equal(status.timers.size,0)
})
test('one approved reminder fires even with its card hidden and never repeats',()=>{
 const {status,button,byTag,container,refresh}=fixture()
 const select=byTag('select')
 select.value='15';select.onchange()
 button('Set reminder').onclick()
 button('Set reminder').onclick()
 assert.equal(status.timers.size,1)
 const [[fire,delay]]=status.timers
 assert.equal(delay,900000)
 container.hidden=true
 status.timers.delete(fire);fire()
 assert.equal(byTag('aside').hidden,false)
 assert.match(byTag('strong').textContent,/short break/)
 button('Dismiss').onclick()
 refresh()
 assert.equal(byTag('aside').hidden,true)
 assert.equal(status.timers.size,0)
})
test('opt out, STOP and stale callbacks cancel even after re-enabling',()=>{
 for(const method of ['cancel','disable','stop','stopAtDelivery','unmounted']){
  const {status,button,refresh,byTag,container}=fixture(false)
  assert(button('Set reminder').hidden)
  status.on=true;refresh()
  button('Set reminder').onclick()
  const [[fire,delay]]=status.timers
  assert.equal(delay,3600000)
  if(method==='cancel')button('Cancel reminder').onclick()
  if(method==='disable')status.on=false
  if(method==='stop')status.stop=true
  refresh()
  if(method==='stopAtDelivery')status.stop=true
  if(method==='unmounted')container.isConnected=false
  fire()
  assert.equal(status.timers.size,0)
  status.on=true;status.stop=false;refresh()
  fire()
  assert.equal(byTag('aside').hidden,true)
  assert.equal(status.timers.size,0)
 }
})
test('an expired suggestion requires a new approval',()=>{
 const {status,button}=fixture()
 status.now+=7200000
 button('Set reminder').onclick()
 assert.equal(status.timers.size,0)
 button('Set reminder').onclick()
 assert.equal(status.timers.size,1)
})
