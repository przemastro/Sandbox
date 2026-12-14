const budgets = [1,4,8,6,3,8];
const skippedActions = /(?:^|[\s/_-])(?:delete|remove|sign-?in|log-?in|log-?out|sign-?out|unsubscribe|revoke|purchase|checkout|approve|confirm|activate|cancel|reset|destroy|wyloguj|usuń)(?:$|[\s/_-])/i;

function target(value, serviceOrigin) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.port ||
      !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]+$/i.test(url.hostname) ||
      /\.(?:localhost|local|internal|test|invalid|onion|home|lan)$/i.test(url.hostname) ||
      url.origin === serviceOrigin) throw new Error('Enter a public HTTPS application URL.');
  return url;
}

function publicAddress(address,type) {
  if (type === 28) return /^[23][0-9a-f]{3}:/i.test(address) && !/^(?:2001:0{0,3}(?:[0-9a-f]|1[a-f])(?::|$)|2001:db8:|2002:|3fff:)/i.test(address);
  const [a,b,c] = address.split('.').map(Number);
  return a > 0 && a < 224 && ![10,127].includes(a) &&
    !(a===100 && b>=64 && b<=127) && !(a===169 && b===254) && !(a===172 && b>=16 && b<=31) &&
    !(a===192 && (b===168 || (b===0 && [0,2].includes(c)) || (b===88 && c===99))) &&
    !(a===198 && ([18,19].includes(b) || (b===51 && c===100))) && !(a===203 && b===0 && c===113);
}

const dnsUnavailable = 'The diagnostic server cannot resolve public domains right now. Try again shortly.';
const invalidAddress = 'The hostname must resolve to public addresses.';

async function workerDns(host, type, signal) {
  const { Resolver } = await import('node:dns/promises');
  const resolver = new Resolver();
  const cancel = () => resolver.cancel();
  signal.throwIfAborted();
  signal.addEventListener('abort',cancel,{once:true});
  try {
    const addresses = await (type === 'A' ? resolver.resolve4(host) : resolver.resolve6(host));
    return addresses.map(data=>({data,type:type === 'A' ? 1 : 28}));
  } catch (error) {
    if (['ENODATA','ENOTFOUND'].includes(error?.code)) return [];
    throw error;
  } finally {
    signal.removeEventListener('abort',cancel);
  }
}

async function dnsRecords(host, type, signal) {
  const failures = [];
  for (const endpoint of ['https://dns.google/resolve','https://cloudflare-dns.com/dns-query']) {
    const url = new URL(endpoint);
    url.search = new URLSearchParams({name:host,type});
    try {
      const response = await fetch(url.href,{
        headers:{accept:'application/dns-json'},
        signal:AbortSignal.any([signal,AbortSignal.timeout(2_000)]),redirect:'error'
      });
      if (!response.ok) {
        failures.push(url.hostname + ': HTTP ' + response.status);
        await response.body?.cancel();
        continue;
      }
      const data = await response.json();
      if (!data.TC && (data.Status === 0 || data.Status === 3)) return data.Answer ?? [];
      failures.push(url.hostname + ': invalid DNS response');
    } catch (error) {
      signal.throwIfAborted();
      failures.push(url.hostname + ': ' + (error?.name || 'request failed'));
    }
  }
  try { return await workerDns(host,type,signal); }
  catch (error) {
    signal.throwIfAborted();
    failures.push('Worker DNS: ' + (error?.code || error?.name || 'request failed'));
    console.warn('Public DNS lookup failed',type,failures.join(', '));
    throw new Error(dnsUnavailable);
  }
}

async function verifyPublic(host, signal) {
  const deadline = AbortSignal.any([signal,AbortSignal.timeout(8_000)]);
  const records = await Promise.all(['A','AAAA'].map(type=>dnsRecords(host,type,deadline)));
  const addresses = records.flat().filter(record=>[1,28].includes(record.type));
  if (!addresses.length || addresses.some(record=>!publicAddress(record.data,record.type))) {
    throw new Error(invalidAddress);
  }
}

async function boundedText(response) {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let length = 0;
  let html = '';
  try {
    while (true) {
      const {done,value} = await reader.read();
      if (done) return html + decoder.decode();
      length += value.byteLength;
      if (length > 1_000_000) throw new Error('The HTML document exceeded the capture limit.');
      html += decoder.decode(value,{stream:true});
    }
  } finally { await reader.cancel().catch(()=>{}); }
}

async function observe(html, url) {
  const text = value=>String(value ?? '').replace(/\s+/g,' ').trim().slice(0,140);
  const headings = [], paragraphs = [], links = [], controls = [];
  let title = '', language = '';
  const rewriter = new HTMLRewriter().on('html',{element(el){language=text(el.getAttribute('lang'));}})
    .on('title',{text(chunk){title=(title + chunk.text).slice(0,140);}})
    .on('h1,h2,h3,[role=heading]',{text(chunk){
      if (chunk.text && headings.length < 20) headings.push(text(chunk.text));
    }})
    .on('main p,article p,body > p',{text(chunk){
      if (text(chunk.text) && paragraphs.length < 8) paragraphs.push(text(chunk.text));
    }})
    .on('button,input,textarea,select,[role=button]',{element(el){
      if (controls.length >= 55 || el.hasAttribute('hidden') || el.getAttribute('type') === 'hidden') return;
      const control = {
        label:text(el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.getAttribute('title')),
        type:text(el.getAttribute('type') || el.getAttribute('role') || el.tagName),
        disabled:el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true'
      };
      controls.push(control);
    }})
    .on('a[href]',{element(el){
      if (links.length >= 45 || el.hasAttribute('download') ||
          el.getAttribute('aria-hidden') === 'true' || el.hasAttribute('hidden')) return;
      try {
        const to = new URL(el.getAttribute('href'),url);
        if (to.origin !== url.origin || to.search || to.hash || to.username || to.password) return;
        const label = text(el.getAttribute('aria-label') || el.getAttribute('title'));
        if (skippedActions.test(decodeURIComponent(to.pathname) + ' ' + label)) return;
        if (!links.some(link=>link.path === to.pathname)) links.push({path:to.pathname,label});
      } catch {}
    }});
  await rewriter.transform(new Response(html,{headers:{'content-type':'text/html; charset=utf-8'}})).text();
  return {title:text(title),language,headings:headings.filter(Boolean),paragraphs,links,controls};
}

function check(label,expected,actual,pass) {
  return {label,expected,actual,pass};
}

async function collect(initial,level,emit = () => {}) {
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(),22_000);
  try { return await collectWithSignal(initial,level,controller.signal,emit); }
  finally { clearTimeout(timer); }
}

async function collectWithSignal(initial,level,signal,emit) {
  await verifyPublic(initial.hostname,signal);
  const views = [], runs = [];
  const queue = [{url:initial}];
  const visited = new Set([initial.href]);

  while (queue.length && !signal.aborted) {
    const {url,fromPath,via} = queue.shift();
    const started = Date.now();
    const capturedAt = new Date().toISOString();
    const checks = [];
    let captureId;
    emit('visit',{path:url.pathname,fromPath,via});
    try {
      const response = await fetch(url.href,{
        redirect:'manual',signal,headers:{accept:'text/html,application/xhtml+xml'}
      });
      checks.push(check('Page response','HTTP 2xx',String(response.status),response.ok));
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        checks.push(check('Redirect','Capture the selected origin only',location ? 'Redirect reported' : 'No destination supplied',null));
        if (location && visited.size <= budgets[level-1]+2) {
          const next = new URL(location,url);
          if (next.origin === initial.origin && !next.username && !next.password && !visited.has(next.href) && !skippedActions.test(next.pathname)) {
            visited.add(next.href);
            queue.unshift({url:next,fromPath:url.pathname,via:'redirect'});
          }
        }
        await response.body?.cancel();
      } else if (response.ok && /text\/html|application\/xhtml\+xml/i.test(response.headers.get('content-type') || '')) {
        const evidence = await observe(await boundedText(response),url);
        captureId = crypto.randomUUID();
        const view = {...evidence,id:captureId,path:url.pathname,origin:initial.origin,capturedAt};
        views.push(view);
        emit('capture',{view});
        checks.push(check('Page title','Non-empty title',evidence.title || '(empty)',Boolean(evidence.title)));
        if (level >= 2) checks.push(check('Headings in server HTML','Record available headings',String(evidence.headings.length),null));
        for (const link of evidence.links) {
          const next = new URL(link.path,url);
          if (next.origin !== initial.origin || visited.has(next.href) || visited.size >= budgets[level-1]) continue;
          visited.add(next.href);
          queue.push({url:next,fromPath:url.pathname,via:'link'});
        }
      } else {
        await response.body?.cancel();
      }
      if (level === 4) checks.push(check('HTML inspection time','Measurement',Date.now()-started+' ms',null));
      if (level === 5) checks.push(check('Content-Security-Policy header','Record presence',response.headers.has('content-security-policy')?'Present':'Absent',null));
    } catch {
      checks.push(check('Read page','The public page responds within the run limit','Capture failed',false));
    }
    const entry = {captureId,path:url.pathname,fromPath,via,createdAt:capturedAt,checks};
    runs.push(entry);
    emit('checked',{entry});
    if (views.length >= budgets[level-1]) break;
  }
  const plan = views.length && level >= 2 ? {
    createdAt:new Date().toISOString(),
    summary:'Draft from ' + views.length + ' server HTML capture(s). JavaScript-rendered views require browser execution.',
    assumptions:[
      'Confirm expected behavior of each workflow before execution.',
      ...(level === 6 ? ['Release status: Needs review. Confirm the build and required acceptance evidence.'] : [])
    ],
    scenarios:views.slice(0,8).map(view=>({
      title:'Verify ' + (view.title || view.path) + ' opens',
      viewIds:[view.id], requiresWrite:false,
      steps:['Open the observed view at ' + view.path, 'Check the title and confirm the expected page content.'],
      expected:view.title ? 'The browser title reads “' + view.title + '”.' : 'The view has a meaningful title.'
    }))
  } : null;
  if (plan) emit('plan',{plan});
  return {views,runs,level,plan};
}

function json(data,status=200) {
  return Response.json(data,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
}

function diagnosticFailure(error) {
  if (error?.message === invalidAddress) return {message:invalidAddress,status:422};
  console.warn('Diagnostics could not verify public DNS',error?.name);
  return {message:dnsUnavailable,status:503};
}

function liveRun(initial,level) {
  const encoder = new TextEncoder();
  let closed = false;
  const body = new ReadableStream({
    start(controller) {
      const emit = (type,data) => {
        if (!closed) controller.enqueue(encoder.encode(JSON.stringify({type,...data})+'\n'));
      };
      emit('activity',{entry:{at:new Date().toISOString(),stage:'Workflow',message:'Level '+level+' · read-only HTML diagnostics'}});
      void collect(initial,level,emit)
        .then(result=>emit('complete',{result}))
        .catch(error=>emit('error',{message:diagnosticFailure(error).message}))
        .finally(()=>{ if (!closed) controller.close(); });
    },
    cancel() { closed = true; }
  });
  return new Response(body,{headers:{
    'content-type':'application/x-ndjson; charset=utf-8','cache-control':'no-store, no-transform',
    'x-content-type-options':'nosniff'
  }});
}

async function run(request,url) {
  if (request.method !== 'POST') return json({error:'Method not allowed.'},405);
  if (request.headers.get('origin') !== url.origin || request.headers.get('content-type') !== 'application/json') {
    return json({error:'Run diagnostics from QA Orchestrator.'},403);
  }
  let initial, level;
  try {
    const body = await boundedText(request);
    if (body.length > 4096) throw Error();
    const input = JSON.parse(body);
    level = input.level;
    if (typeof input.url !== 'string' || !Number.isInteger(level) || !budgets[level-1]) throw Error();
    initial = target(input.url,url.origin);
  } catch { return json({error:'Enter a public HTTPS application URL and select a level.'},400); }
  if (request.headers.get('accept') === 'application/x-ndjson') return liveRun(initial,level);
  try { return json(await collect(initial,level)); }
  catch (error) {
    const {message,status} = diagnosticFailure(error);
    return json({error:message},status);
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if(url.pathname==='/api/quality-feedback')return qualityFeedback(request,env);
    if(url.pathname==='/api/missions')return missionAPI(request,env,ctx);
    if(url.pathname==='/api/checkpoint')return checkpointAPI(request,env);
    if(url.pathname==='/api/budget')return budgetAPI(request,env);
    if(url.pathname==='/api/model-task' && request.method==='HEAD')return modelTransportCheck();
    if(url.pathname==='/api/model-task')return modelTask(request, env);
    if(url.pathname==='/api/source')return publicSource(url);
    if (url.pathname === '/api/diagnostics') return run(request,url);
    const aliases = {'/':'/index.html','/downloads/holodeck-browser-bridge.zip':'/downloads/browser-bridge.zip'};
    const path = Object.hasOwn(aliases,url.pathname) ? aliases[url.pathname] : url.pathname;
    if (!Object.hasOwn(assets,path) || !['GET','HEAD'].includes(request.method)) return new Response('Not found',{status:404});
    const [type,body] = assets[path];
    const archive=type==='application/zip';
    const binary=archive || type==='image/png';
    const headers={'content-type':binary ? type : type+'; charset=utf-8','x-content-type-options':'nosniff'};
    if (archive) headers['content-disposition']='attachment; filename="browser-bridge.zip"';
    const result=request.method==='HEAD' ? null : binary ? Uint8Array.from(atob(body),character=>character.charCodeAt(0)) : body;
    return new Response(result,{headers});
  }
};

async function publicSource(url){
 const repo=url.searchParams.get('repo'),ref=url.searchParams.get('ref'),path=url.searchParams.get('path');
 if(!/^[a-z0-9][a-z0-9-]*\/[a-z0-9_.-]+$/i.test(repo||'')||['.','..'].includes(repo.split('/')[1])||
   !/^[a-z0-9_][a-z0-9_./-]{0,180}$/i.test(ref||'')||ref.split('/').some(v=>!v||v==='.'||v==='..')||
   (path&&(path.length>512||path.split('/').some(v=>!v||v==='.'||v==='..'||!/^[\w. -]+$/.test(v)))))return new Response(null,{status:400});
 const remote=path?'https://raw.githubusercontent.com/'+repo+'/'+ref+'/'+path.split('/').map(encodeURIComponent).join('/'):'https://api.github.com/repos/'+repo+'/commits/'+encodeURIComponent(ref);
 const upstream=await fetch(remote,{headers:{'User-Agent':'ASQO-Source-Reader'},redirect:'error',cache:'no-store'});
 return new Response(upstream.body,{status:upstream.status,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
}
