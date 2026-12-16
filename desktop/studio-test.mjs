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
 const tools=dom['#tools'].innerHTML
 for(const metric of ['$0 / $5.00','Skills 0/1','Links 0/3','Runs 0'])assert.ok(tools.includes(metric))
 await click('budget')
 assert.equal(dom.article.hidden,false)
 for(const limit of ['$0.25','$1.00','$5.00','Provider balance unavailable'])assert.ok(dom.article.innerHTML.includes(limit))
 await click('budget')
 assert.equal(dom.article.hidden,true)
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
