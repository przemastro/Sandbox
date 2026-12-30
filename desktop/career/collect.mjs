// Optional host adapter. Only public, unfiltered pages in a fresh browser.
export const urls = {
  jj:'https://justjoin.it/job-offers/all-locations',
  pracuj:'https://it.pracuj.pl/praca'
}
export function counters(key, body) {
  const text = body.replace(/[\s\u00a0]+/g,' ')
  if(!Object.hasOwn(urls,key))throw Error('Unknown board')
  const jj = key==='jj'
  const total = jj ? /(\d(?:[\d ]*\d)?)\s*(?:job offers|ofert pracy)\b/i :
    /Oferty pracy w branży IT\s*[-–—]\s*(\d(?:[\d ]*\d)?)\s*ofert pracy/i
  const filter = jj ? /\bTesting\s*(\d(?:[\d ]*\d)?)/i : /QA\/Testing\s*(\d(?:[\d ]*\d)?)/i
  const read = re => Number(text.match(re)?.[1].replaceAll(' ',''))
  const it = read(total), qa = read(filter)
  if (!Number.isSafeInteger(it) || !Number.isSafeInteger(qa) || it<=0 || qa>it)
    throw Error('Missing or inconsistent counters: '+key)
  return {it,qa}
}
export async function collect(signal) {
  const {chromium} = await import('playwright')
  const browser = await chromium.launch()
  const cancel=()=>{void browser.close().catch(()=>{})}
  signal?.addEventListener("abort",cancel,{once:true})
  const date = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Warsaw'}).format(new Date())
  const sample = {date:date()}
  try {
    for (const [k,url] of Object.entries(urls)) {
      signal?.throwIfAborted()
      const page = await browser.newPage({locale:'pl-PL'})
      const response = await page.goto(url,{waitUntil:'domcontentloaded'})
      if(!response?.ok() || page.url().replace(/\/$/,'')!==url) throw Error('Unexpected page: '+k)
      if(k==='pracuj' && !(await page.getByText(/QA\/Testing\s*\d/i).first().isVisible())) {
        await page.getByText('Specjalizacje',{exact:true}).first().click({timeout:8000})
      }
      await page.getByText(k==='jj'?/Testing\s*\d/i:/QA\/Testing\s*\d/i).first().waitFor({timeout:12000})
      sample[k]=counters(k,(k==='jj'?await page.title()+' ':'')+await page.locator('body').innerText())
    }
    if(sample.date!==date()) throw Error('Date changed during collection')
    return sample
  } finally {signal?.removeEventListener("abort",cancel);await browser.close()}
}

