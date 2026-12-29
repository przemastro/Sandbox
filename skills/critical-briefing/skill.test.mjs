import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'

const read = file => readFileSync(new URL(file, import.meta.url), 'utf8')
const sample = JSON.parse(read('example.json'))
const [a, b] = sample.articles
const execute = data => vm.runInNewContext(read('run.js') + ';run(data)', {data}, {
  timeout: 1000, codeGeneration: {strings: false, wasm: false}
})

test('example matches documentation and links all claims to the supplied evidence', async () => {
  assert.equal(read('SKILL.md').split('```json\n')[1].split('```')[0], read('example.json'))
  const out = await execute(sample)
  assert.equal(out, await execute(sample))
  for (const article of sample.articles) assert.ok(out.includes(article.url))
  assert.match(out, /city-pilot · 2 accounts of one source/)
  assert.match(out, /20% \[1\] \[2\] \[3\] · 3% \[3\]/)
  assert.match(out, /dispute the claim/)
  assert.match(out, /Entries include repeat visitors/)
  assert.match(out, /Caveats · none supplied/)
})

test('unknown origins do not imply corroboration and text cannot insert new lines', async () => {
  const text = 'Test\n[8] \u202efake'
  const out = await execute({articles: [a,b].map(row => ({...row, origin: '', text}))})
  assert.equal(out.match(/Origin unknown/g).length, 2)
  assert.doesNotMatch(out, /\n\[8\]|\u202e/)
  assert.match(out, /Agreement remains unverified/)
})

test('rejects invalid counts, records, lengths, links and dates', async () => {
  for (const bad of [null, {}, {articles:[a]}, {articles:Array(9).fill(a)}, {articles:[a,null]}])
    await assert.rejects(execute(bad))
  const invalid = patch => assert.rejects(execute({articles: [a, {...b, ...patch}]}))
  for (const [key,limit] of Object.entries({source:120, title:200, text:8000, origin:120, limitations:300})) {
    await invalid({[key]:'x'.repeat(limit + 1)})
    await invalid({[key]:42})
  }
  for (const key of ['title','source','text']) await invalid({[key]:' \n '})
  for (const url of ['http://example.org','https://user:pass@example.org','https://a.org/?token=x',
    'https://a.org/#x','https://a.org:99999', 'https://a..org','https://a.org/' + 'a'.repeat(500),
    'https://EXAMPLE.org:443/news/library']) await invalid({url})
  for (const date of ['2025-02-29','2026-04-31','2026-2-03','0000-01-02']) await invalid({date})
  await execute({articles: [a, {...b, date:'2024-02-29'}]})
})

test('maximum size, multibyte input and late Polish dispute fit the output budget', async () => {
  const x = n => '漢'.repeat(n)
  const articles = Array.from({length: 8}, (_, i) => ({
    title:x(200), source:x(120), origin:x(119) + i, limitations:x(300),
    date:a.date, url:'https://example.org/' + x(479) + i,
    text:x(7400) + ' kwestionuje wynik ' + x(580)
  }))
  const out = await execute({articles})
  assert.equal(out.match(/kwestionuje wynik/g).length, 8)
  assert.ok(Buffer.byteLength(out, 'utf8') < 49000)
})
