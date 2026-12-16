import test from 'node:test'
import assert from 'node:assert/strict'
test('studio renders six screens and blocks unapproved runs',async()=>{
 const dom={},mem=new Map()
 globalThis.localStorage={getItem:k=>mem.get(k),setItem:(k,v)=>mem.set(k,v)}
 globalThis.document={querySelector:q=>dom[q]??={}}
 await import('./ui/studio.js')
 await new Promise(resolve=>setTimeout(resolve,30))
 const click=op=>document.onclick({target:{closest:()=>({dataset:{op}})}})
 for(const [op,title] of Object.entries({t2:'Title cleanup',t1:'Mission Chat',t0:'Sample map',p1:'Adapters',p2:'Execution snapshot',p3:'Skill quarantine'})){
 await click(op);assert.ok(dom.section?.innerHTML.includes(title),JSON.stringify(dom['#status']))
 }
 await click('p0')
 assert.equal(dom.aside.hidden,true)
 assert.equal(dom.article.hidden,true)
 assert.equal(dom.footer.hidden,true)
 await click('left')
 assert.equal(dom.aside.hidden,false)
 await click('n1')
 assert.equal(dom.aside.hidden,true)
 assert.equal(dom.article.hidden,false)
 await click('right')
 assert.equal(dom.article.hidden,true)
 await click('logs')
 assert.equal(dom.footer.hidden,false)
 await click('logs')
 assert.equal(dom.footer.hidden,true)
 await click('run')
 assert.ok(!mem.has('studio.history.02'))
})
