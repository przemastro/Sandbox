// Optional host adapter. Only public, unfiltered pages in a fresh browser.
const url='https://justjoin.it/job-offers/all-locations'
export function counters(body) {
  const text = body.replace(/[\s\u00a0]+/g,' ')
  const total = /(\d(?:[\d ]*\d)?)\s*(?:job offers|ofert pracy)\b/i
  const filter = /\bTesting\s*(\d(?:[\d ]*\d)?)/i
  const read = re => Number(text.match(re)?.[1].replaceAll(' ',''))
  const it = read(total), qa = read(filter)
  if (!Number.isSafeInteger(it) || !Number.isSafeInteger(qa) || it<=0 || qa>it)
    throw Error('Missing or inconsistent counters')
  return {it,qa}
}
export async function collect(chromium,signal,report,details=false) {
  signal.throwIfAborted()
  const browser=await chromium.launch({channel:'chromium',headless:true,args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE justjoin.it, EXCLUDE *.justjoin.it']})
  const cancel=()=>{void browser.close().catch(()=>{})}
  signal?.addEventListener("abort",cancel,{once:true})
  const date = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Warsaw'}).format(new Date())
  const sample = {date:date()}
  try {
    const k='jj'
    signal?.throwIfAborted()
    try {
      const page = await browser.newPage({locale:'pl-PL',serviceWorkers:'block'})
      const response = await page.goto(url,{waitUntil:'domcontentloaded'})
      if(!response?.ok()){
        const status=response?.status()
        throw Error([401,403,429].includes(status)?'http_'+status:'http_error')
      }
      if(page.url().replace(/\/$/,'')!==url)throw Error('unexpected_url')
      await page.getByText(/Testing\s*\d/i).first().waitFor({timeout:12000})
      sample.jj=counters(await page.title()+' '+await page.locator('body').innerText())
      if(details)sample.market=await (await import('./testing.mjs')).scan(browser,sample.jj.qa,signal)
      report(k,'ok')
    }catch(error){
      signal.throwIfAborted()
      const state=['http_401','http_403','http_429','http_error','unexpected_url'].includes(error.message)?error.message:
        error.name==='TimeoutError'?'timeout':error.message.startsWith('Missing or inconsistent')?'invalid_counters':'network_error'
      report(k,state)
      throw Error(k+': '+state)
    }
    if(sample.date!==date()) throw Error('Date changed during collection')
    return sample
  } finally {signal?.removeEventListener("abort",cancel);await browser.close()}
}

