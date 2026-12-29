import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'

const read = file => readFileSync(new URL(file, import.meta.url), 'utf8')
const sample = JSON.parse(read('example.json'))
const execute = data => vm.runInNewContext(read('run.js') + ';run(data)', {data}, {
  timeout: 1000, codeGeneration: {strings: false, wasm: false}
})

test('links each finding to a claim and flags shared origins and qualifications', async () => {
  const out = await execute(sample)
  assert.equal(out, await execute(sample))
  assert.ok(read('SKILL.md').includes(read('example.json').trim()))
  assert.match(out, /Opening extract .*fewer failures.*Claim 1.*Ten failures.*Limitations.*Claim 2.*Repeated source.*Scope/s)
  assert.doesNotMatch(out, /proven|lie\b|confirmed/i)
})

test('raw article, missing evidence, forecast and conflicting reports', async () => {
  const raw = {title: 'A new tool', text: 'First. Second! Third? Fourth.'}
  assert.match(await execute(raw), /Third\?…\nRemaining text · Fourth\.\nNo evidence supplied/)
  const [claim] = sample.claims, [study] = claim.evidence
  const other = {...study, origin: 'trial-b', relation: 'contradicts', url: 'https://example.org/2'}
  const out = await execute({...raw, claims: [
    {text: 'One'}, {text: 'Two', kind: 'forecast'}, {...claim, evidence: [study, other]}
  ]})
  assert.match(out, /Unresolved.*separately from this forecast.*Conflicting evidence/s)
  assert.doesNotMatch(out, /Repeated source/)
})

test('reject invalid sources, annotations, dates and excess input', async () => {
  for (const bad of [null, [], {}, {...sample, text:'  '}, {...sample, title:'x'.repeat(201)},
    {...sample, date:'2026-02-29'}, {...sample, url:'https://example.org/private?token=redacted'},
    {...sample, url:'https://user@example.org/path'}, {...sample, claims: Array(9).fill({text:'a'})},
    {...sample, claims:[{text:'A', evidence:[{...sample.claims[0].evidence[0], relation:'true'}]}]}
  ]) await assert.rejects(execute(bad))
})
