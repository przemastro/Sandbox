import test from 'node:test'
import assert from 'node:assert/strict'
import {reviewBenchmark,scoreReview,weeklyExperiment,readinessReview,addMonthly,readMonthly,nextReview,mountReadiness} from './ui/readiness.js'

const fixture=()=>reviewBenchmark(()=>0.25)
const perfect=cases=>cases.map(c=>c.broken?'reject':'accept')
const storage=()=>({value:null,getItem(){return this.value},setItem(k,v){this.value=v}})

test('review-benchmark tests each case on the clean, broken and restyled views',()=>{
 const first=fixture()
 assert.deepEqual(first,fixture())
 assert.notDeepEqual(first,reviewBenchmark(()=>0.9))
 for(let i=0;i<30;i++){
  const cases=reviewBenchmark()
  assert.equal(new Set(cases.map(c=>c.title)).size,10)
  assert.equal(cases.filter(c=>c.broken).length,5)
  for(const c of cases){
   assert.ok(c.clean&&c.restyled)
   assert.match(c.code,/getByTestId/)
   assert.equal(c.code===c.solution,!c.broken)
  }
 }
})
test('unanswered decisions never count as a miss or rejection',()=>{
 const cases=fixture()
 const empty=scoreReview(cases,[])
 assert.equal(empty.rated,0)
 assert.equal(empty.rejected,0)
 assert.deepEqual(empty.misses,[0,0,0,0,0])
 assert.match(readinessReview(empty),/Pending review/)
 assert.throws(()=>scoreReview(cases,['other']))
 const result=scoreReview(cases,perfect(cases))
 assert.equal(result.found,5)
 assert.equal(result.rejected,0)
 const wrong=scoreReview(cases,cases.map(c=>c.broken?'accept':'reject'))
 assert.equal(wrong.rejected,5)
 assert.equal(wrong.found,0)
 assert.equal(wrong.misses.reduce((a,b)=>a+b),5)
})
test('recurring problem drives one exercise, false rejections reported separately',()=>{
 const cases=fixture()
 const answers=perfect(cases)
 answers[cases.findIndex(c=>c.broken)]='accept'
 answers[cases.findIndex(c=>!c.broken)]='reject'
 const result=scoreReview(cases,answers)
 assert.equal(result.found,4)
 assert.equal(result.rejected,1)
 assert.match(readinessReview(result,result),/Recurring issue/)
 assert.match(weeklyExperiment(result,result),/2 out of 2/)
 const rejectAll=scoreReview(cases,cases.map(()=>'reject'))
 assert.match(weeklyExperiment(rejectAll),/at most 4/)
})
test('first full result is a baseline; only aggregate months from the first Monday onward',()=>{
 const db=storage(),cases=fixture()
 assert.equal(addMonthly(db,new Date(2026,11,30),scoreReview(cases,[])),false)
 assert.equal(db.value,null)
 const result=scoreReview(cases,perfect(cases))
 assert.equal(addMonthly(db,new Date(2026,11,30),{...result,cases}),true)
 assert.equal(addMonthly(db,new Date(2026,11,31),result),false)
 assert.deepEqual(nextReview('2026-12'),new Date(2027,0,4))
 assert.equal(addMonthly(db,new Date(2027,0,3),result),false)
 assert.equal(addMonthly(db,new Date(2027,0,4),result),true)
 assert.deepEqual(nextReview('2027-01'),new Date(2027,1,1))
 assert.deepEqual(readMonthly(db).map(x=>x.month),['2026-12','2027-01'])
 assert.doesNotMatch(db.value,/cases|page|title|answers|code/)
 const invalid=storage()
 invalid.value='[{"month":"2026-12","found":15}]'
 assert.throws(()=>readMonthly(invalid))
 assert.throws(()=>addMonthly(invalid,new Date(),result))
})

class Node {
 constructor(tag){this.tag=tag;this.children=[];this.textContent=''}
 append(child){this.children.push(child)}
 contains(child){return child===this||this.children.some(c=>c.contains(child))}
 replaceChildren(){this.children=[]}
 setAttribute(){}
 addEventListener(){}
 focus(){}
 get all(){return [this,...this.children.flatMap(n=>n.all)]}
 get content(){return this.all.map(n=>n.textContent).join(' ')}
 click(label){
  const button=this.all.find(n=>n.tag==='button'&&n.textContent===label)
  assert.ok(button,label)
  button.onclick()
 }
}
function screen(){
 const parent=new Node('main')
 parent.ownerDocument={createElement:tag=>new Node(tag)}
 return parent
}
test('interactive review keeps key hidden; pause, skip, explicit save and gated actions',()=>{
 const view=screen(),db=storage()
 let halt=false,enabled=false
 const fresh=mountReadiness(view,{enabled:()=>enabled,storage:db,halted:()=>halt})
 view.click('Start review')
 assert.doesNotMatch(view.content,/Test 1 of 10/)
 enabled=true;fresh()
 view.click('Start review')
 view.click('Skip')
 halt=true
 view.click('Yes, accept')
 assert.match(view.content,/Test 2 of 10/)
 halt=false
 for(let i=1;i<10;i++)view.click('No, reject')
 assert.match(view.content,/Reviewed 9 of 10/)
 assert.doesNotMatch(view.content,/Answer key and explanations/)
 view.click('Back to questions')
 for(let i=0;i<10;i++)view.click('Yes, accept')
 view.click('Show results')
 assert.match(view.content,/Weak tests identified · 0 of 5/)
 assert.match(view.content,/Answer key and explanations/)
 assert.equal(db.value,null)
 view.click('Save monthly score')
 assert.equal(readMonthly(db).length,1)
 view.click('Back to summary')
 assert.match(view.content,/First complete review · [A-Za-z]+ [0-9]{4}/)
})
