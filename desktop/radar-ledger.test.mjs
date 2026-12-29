import test from 'node:test'
import assert from 'node:assert/strict'
import {balance,reserve} from './ui/device-ai.js'
import {reserveRadar,settleRadar,holdRadar,verifyRadar} from './ui/radar-ledger.js'

const ledger=()=>({limits:[100,200,300]})
const blocked=fn=>assert.throws(fn,e=>e.budget===true&&!e.message.includes('PRIVATE_INPUT'))

test('Radar requires three positive saved limits and a valid integer reservation',()=>{
  for(const limits of [undefined,null,{},[],[1,2],Array(3),[1,2,3,4],...[
    '',0,-1,null,undefined,NaN,Infinity,'10',true,1.1,Number.MAX_SAFE_INTEGER+1
  ].flatMap(value=>[[value,1,1],[1,value,1],[1,1,value]])]){
    const row={limits}
    blocked(()=>reserveRadar(row,'radar',1))
    assert.ok(!Object.hasOwn(row,'usage'))
  }
  for(const mission of ['',null,'PRIVATE_INPUT /','a'.repeat(161),42])
    blocked(()=>reserveRadar(ledger(),mission,1))
  for(const amount of [0,null,undefined,NaN,Infinity,'1',true,1.1,-1,Number.MAX_SAFE_INTEGER+1])
    blocked(()=>reserveRadar(ledger(),'radar',amount))
})

test('each reservation counts the full cap, other models and concurrent holds',()=>{
  const row=ledger()
  const a=reserveRadar(row,'a',100)
  assert.equal(a.model,'gpt-6.3-astra')
  assert.equal(a.day,balance(row,'a').day)
  assert.equal(a.amount,100)
  assert.notEqual(a,row.usage[0])
  assert.throws(()=>reserveRadar(row,'a',1),/mission budget/)
  reserveRadar(row,'b',100)
  assert.throws(()=>reserveRadar(row,'c',1),/daily budget/)
  assert.equal(row.usage.length,2)
  assert.equal(balance(row,'c').pending,200/1e7)
  const shared={limits:[100000,100000,100000]}
  const qa=reserve(shared,'qa',{model:'gpt-4.1-mini',max_completion_tokens:100,messages:[]})
  const left=100000-qa.amount
  assert.throws(()=>reserveRadar(shared,'radar',left+1),/daily budget/)
  reserveRadar(shared,'radar',left)
  assert.equal(balance(shared,'qa').pending,0.01)
})

test('Warsaw midnight resets daily limits, month rollover resets monthly limits and preserves mission totals',t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-03-30T21:59:59Z')})
  const row=ledger()
  assert.equal(reserveRadar(row,'a',100).day,'2026-03-30')
  reserveRadar(row,'b',100)
  t.mock.timers.tick(1000)
  assert.equal(reserveRadar(row,'c',100).day,'2026-03-31')
  assert.throws(()=>reserveRadar(row,'d',1),/monthly budget/)
  t.mock.timers.tick(86400000)
  assert.equal(reserveRadar(row,'d',1).day,'2026-04-01')
  assert.throws(()=>reserveRadar(row,'a',1),/mission budget/)
})

test('invalid or ambiguous usage always blocks a new reservation without mutation',()=>{
  const item=reserveRadar(ledger(),'a',1)
  for(const row of [null,undefined,[],true])blocked(()=>reserveRadar(row,'a',1))
  for(const usage of [null,{},'bad',Array(1),[null],[{}],[item,{...item}],...[{id:''},{mission:''},
    {model:undefined},{day:'2026-02-31'},{day:'9999-12-30'},{amount:-1},{amount:NaN},
    {amount:0},{amount:0.1},{amount:'100'},{pending:1}].map(fields=>[{...item,...fields}])]){
    const row={...ledger(),usage},before=structuredClone(row)
    blocked(()=>reserveRadar(row,'a',1))
    assert.deepEqual(row,before)
  }
})

test('known cancellation releases once and uncertain charges leave the cap pending',()=>{
  const row=ledger(),hold=reserveRadar(row,'radar',100)
  for(const charge of [undefined,null,NaN,-1,'0',Infinity,1.1,Number.MAX_SAFE_INTEGER+1]){
    blocked(()=>settleRadar(row,hold,charge))
    assert.equal(balance(row,'radar').pending,100/1e7)
  }
  assert.equal(settleRadar(row,hold,0),true)
  assert.equal(settleRadar(row,hold,15),false)
  assert.equal(balance(row,'radar').pending,0)
  assert.equal(balance(row,'radar').scopes[0].spent,0)
  reserveRadar(row,'radar',100)
})

test('only the matching hold can settle and later limit changes cannot erase a bill',()=>{
  const row=ledger(),hold=reserveRadar(row,'a',100)
  for(const changed of [{mission:'other'},{id:'missing'},{day:'2001-01-01'},{amount:50},{model:'gpt-4.1-mini'},{pending:false}]){
    blocked(()=>settleRadar(row,{...hold,...changed},0))
    assert.deepEqual(row.usage,[hold])
  }
  row.limits=[1,1,1]
  assert.equal(settleRadar(row,hold,33),true)
  assert.equal(settleRadar(row,hold,0),false)
  assert.equal(balance(row,'a').scopes[1].spent,33/1e7)
  assert.throws(()=>reserveRadar(row,'b',1),/daily budget/)
})

test('the shared hold uses the smallest remaining allowance, including exact minimums',()=>{
  for(const [limits,cap,expected] of [
    [[100,200,300],10,10],
    [[100,200,300],200,80],
    [[100,60,300],200,30],
    [[100,200,50],200,20]
  ]){
    const row={limits}
    reserveRadar(row,'other',10)
    reserveRadar(row,'radar',20)
    const hold=holdRadar(row,'radar',cap,10)
    assert.equal(hold.amount,expected)
    assert.equal(row.usage.length,3)
    const before=structuredClone(row)
    assert.equal(verifyRadar(row,hold),true)
    assert.deepEqual(row,before)
  }
})

test('bad caps and insufficient funds do not create a reservation',()=>{
  const row=ledger()
  reserveRadar(row,'a',91)
  const before=structuredClone(row)
  for(const [cap,minimum] of [[10,10],[100,10],[1,2],[0,0],[1,0],[1,-1],['10',1],
      [NaN,1],[10,undefined],[Infinity,1],[1.1,1],[2,1.1],[Number.MAX_SAFE_INTEGER+1,1]])
    blocked(()=>holdRadar(row,'a',cap,minimum))
  assert.deepEqual(row,before)
})

test('verification fails closed after a ledger, limit, or pending hold change',()=>{
  const row=ledger()
  reserveRadar(row,'other',40)
  const hold=holdRadar(row,'radar',80,10)
  for(const limits of [[79,200,300],[100,119,300],[100,200,119],[null,200,300],[0,200,300],[]])
    blocked(()=>verifyRadar({...row,limits},hold))
  for(const changed of [{id:'other'},{amount:79},{mission:'another'},{model:'gpt-4.1'},
      {pending:false},{day:'2001-01-01'}]){
    blocked(()=>verifyRadar(row,{...hold,...changed}))
    blocked(()=>verifyRadar({...row,usage:[{...hold,...changed}]},hold))
  }
  for(const usage of [[],[hold,hold],[hold,null],{},[hold,{...row.usage[0],amount:-1}]])
    blocked(()=>verifyRadar({...row,usage},hold))
  row.limits=[80,120,120]
  assert.equal(verifyRadar(row,hold),true)
  settleRadar(row,hold,0)
  blocked(()=>verifyRadar(row,hold))
})

test('a count crossing midnight in Warsaw cannot authorise the next request',t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-12-31T22:59:59Z')})
  const row=ledger(),hold=holdRadar(row,'a',100,10)
  assert.equal(verifyRadar(row,hold),true)
  t.mock.timers.tick(1000)
  assert.throws(()=>verifyRadar(row,hold),/Warsaw budget day changed/)
  assert.equal(settleRadar(row,hold,0),true)
})
