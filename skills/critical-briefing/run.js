async function run(input) {
  const articles = input?.articles
  if (!Array.isArray(articles) || articles.length < 2 || articles.length > 8)
    throw Error('Provide 2 to 8 articles.')

  const links = new Set(), groups = new Map(), figures = new Map(), disputes = []
  for (const [i, item] of articles.entries()) {
    const ref = '[' + (i + 1) + ']'
    function check(ok, field) {
      if (!ok) throw Error(ref + ' Check ' + field + '.')
    }
    function field(key, limit, optional = false) {
      const raw = item?.[key]
      if (optional && raw === undefined) return ''
      check(typeof raw === 'string' && raw.length <= limit, key)
      const value = raw.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, ' ')
        .trim().replace(/\s+/g, ' ')
      check(optional || value, key)
      return value
    }
    const title = field('title', 200), source = field('source', 120), text = field('text', 8000)
    const origin = field('origin', 120, true), limitations = field('limitations', 300, true)
    const {date, url} = item
    check(typeof date === 'string' && /^\d{4}-\d\d-\d\d$/.test(date) && !date.startsWith('0000') &&
      Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date, 'date')
    check(typeof url === 'string' && url.length <= 500, 'url')
    const match = /^https:\/\/([a-z0-9.-]+)(?::(\d{1,5}))?(\/[^\s\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069\\<>"?#]*)?$/i.exec(url)
    check(match && match[1].length <= 253 && match[1].split('.').every(label =>
      /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)) &&
      !/%(?![a-f0-9]{2})/i.test(url), 'HTTPS URL')
    const port = Number(match[2] || 443)
    check(port > 0 && port <= 65535, 'port')
    const key = match[1].toLowerCase() + ':' + port + (match[3] || '/')
    check(!links.has(key), 'duplicate URL')
    links.add(key)

    // Unknown origins stay separate. A publication name is never a provenance ID.
    const chain = origin || i
    if (!groups.has(chain)) groups.set(chain, [])
    groups.get(chain).push({ref, title, source, text, date, url, limitations})

    const rates = text.match(/(?<![\d.,])[-+−]?\d{1,12}(?:[.,]\d{1,6})?\s*%/g) || []
    for (const rate of new Set(rates.map(x => x.replace(' ', '').replace(',', '.')))) {
      if (!figures.has(rate) && figures.size >= 8) continue
      if (!figures.has(rate)) figures.set(rate, [])
      figures.get(rate).push(ref)
    }
    const at = text.search(/\b(disput\w*|disagree\w*|contradict\w*|refut\w*|denies|zaprzecza|kwestionuj|podważa|sprzeczn|nie potwierdz)/i)
    if (at >= 0) {
      const sentence = text.slice(0, at).split(/[.!?] /).at(-1)
      disputes.push(ref + ' ' + excerpt(text, at - Math.min(50, sentence.length), 160))
    }
  }

  function excerpt(text, start, size) {
    if (start && text[start - 1] !== ' ') {
      const gap = text.indexOf(' ', start)
      if (gap >= start && gap - start < 40) start = gap + 1
      else if (/[\udc00-\udfff]/.test(text[start])) start--
    }
    let end = start + size
    if (/[\udc00-\udfff]/.test(text[end])) end--
    return '“' + (start ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '') + '”'
  }
  const lines = ['Critical briefing · ' + articles.length + ' supplied articles',
    'Treat excerpts as evidence to check. Different outlets or IDs do not establish independence.']
  for (const [id, rows] of groups) {
    lines.push('', (typeof id === 'string' ? 'Origin · ' + id : 'Origin unknown') +
      (rows.length > 1 ? ' · ' + rows.length + ' accounts of one source' : ''))
    for (const a of rows) {
      lines.push(a.ref + ' ' + a.source + ' · ' + a.date + ' · ' + a.title, '  ' + a.url,
        '  Extract · ' + excerpt(a.text, 0, 300), '  Caveats · ' + (a.limitations || 'none supplied'))
    }
  }
  lines.push('', 'Possible disagreements to check')
  if (figures.size > 1) lines.push('Selected figures · ' +
    [...figures].map(([value, refs]) => value + ' ' + refs.join(' ')).join(' · '))
  lines.push(...disputes)
  if (!disputes.length && figures.size <= 1) lines.push('No matching cues. Agreement remains unverified.')
  lines.push('Check the original wording, measures, denominators, dates and methods before judging any conflict.')
  return lines.join('\n')
}
