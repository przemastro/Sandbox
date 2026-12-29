async function run(input) {
  function check(ok) {
    if (!ok) throw Error('Check the article and evidence against the example.')
  }
  function clean(value, max) {
    check(typeof value === 'string' && value.length <= max)
    const result = value.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim()
    check(result)
    return result
  }
  function link(value) {
    check(typeof value === 'string' && value.length <= 500)
    const match = /^https:\/\/([a-z0-9.-]+)(?::(\d{1,5}))?(\/[^\s\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069\\<>"?#]*)?$/i.exec(value)
    check(match && match[1].length <= 253 && match[1].split('.').every(label =>
      /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)) &&
      !/%(?![a-f0-9]{2})/i.test(value))
    const port = Number(match[2] || 443)
    check(port > 0 && port <= 65535)
    return 'https://' + match[1].toLowerCase() + (port === 443 ? '' : ':' + port) + (match[3] || '/')
  }
  function list(value, limit) {
    check(Array.isArray(value) && value.length <= limit)
    return value
  }
  check(input && typeof input === 'object' && JSON.stringify(input).length <= 95000)
  const title = clean(input.title, 200)
  const article = clean(input.text, 8000)
  const {source, url, date, claims = []} = input
  if (date !== undefined) {
    check(typeof date === 'string' && !date.startsWith('0000') && /^\d{4}-\d\d-\d\d$/.test(date) &&
      Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date)
  }
  const lines = ['Article review · supplied material only', 'Headline · ' + title]
  if (source !== undefined) lines.push('Source · ' + clean(source, 120))
  if (url !== undefined) lines.push(link(url))
  if (date !== undefined) lines.push('Published · ' + date)
  const opening = article.split(/(?<=[.!?])\s+/u).slice(0, 3).join(' ').slice(0, 650).replace(/[\ud800-\udbff]$/, '')
  lines.push('Opening extract · ' + opening + (opening.length < article.length ? '…' : ''))
  if (opening.length < article.length) lines.push('Remaining text · ' + article.slice(opening.length).trim())

  if (!list(claims, 8).length) lines.push('No evidence supplied. The headline and article claims remain unverified.')
  else lines.push('Evidence labels and origin IDs are supplied. They do not establish independent verification.')
  for (const [i, claim] of claims.entries()) {
    check(claim && typeof claim === 'object')
    const {kind = 'fact', evidence = []} = claim
    check(['fact', 'opinion', 'forecast'].includes(kind))
    lines.push('', 'Claim ' + (i + 1) + ' · ' + kind + ' · ' + clean(claim.text, 400))
    const origins = new Set(), links = new Set(), relations = new Set()
    let repeated = false
    for (const row of list(evidence, 3)) {
      check(row && typeof row === 'object')
      const {relation} = row
      check(['supports', 'contradicts', 'qualifies', 'context'].includes(relation))
      const origin = clean(row.origin, 120)
      const ref = link(row.url)
      if (origins.has(origin) || links.has(ref)) repeated = true
      origins.add(origin)
      links.add(ref)
      relations.add(relation)
      lines.push('  ' + relation + ' · ' + clean(row.source, 120) + ' · ' + origin,
        '  ' + ref, '  Finding · ' + clean(row.finding, 600))
      if (row.limitations !== undefined) lines.push('  Limitations · ' + clean(row.limitations, 300))
    }
    if (repeated) lines.push('Repeated source or origin. Do not count as separate confirmation.')
    if (kind !== 'fact') lines.push('Assess the underlying facts separately from this ' + kind + '.')
    else if (relations.has('supports') && relations.has('contradicts')) lines.push('Conflicting evidence · unresolved.')
    else if (relations.has('qualifies')) lines.push('Scope or interpretation needs review.')
    else if (!relations.has('supports') && !relations.has('contradicts')) lines.push('Unresolved · no direct evidence.')
  }
  const out = lines.join('\n')
  check(encodeURIComponent(JSON.stringify(out)).replace(/%[0-9A-F]{2}/g, '.').length <= 49152)
  return out
}
