import {randomUUID} from 'node:crypto';

const viewport={width:1280,height:800};
const date=()=>new Date().toISOString();
const navigationLimit=8;
const interactionLimit=12;

function readPage({scope,action}) {
  if (location.origin!==scope || !document.body) return null;
  const text=value=>String(value??'').replace(/\s+/g,' ').trim().slice(0,140);
  const label=node=>text(node.getAttribute('aria-label') || node.innerText || node.getAttribute('title'));
  const visible=node=>node.getClientRects().length && getComputedStyle(node).visibility==='visible' &&
    !node.closest('[hidden],[aria-hidden=true],[inert]');
  const boundary=/(?:^|[^\p{L}])(?:save|submit|send|publish|upload|checkout|pay|buy|delete|remove|revoke|reset|logout|signout|unsubscribe|confirm|zapisz|wyślij|opublikuj|zapłać|kup|usuń|wyloguj|potwierdź)(?:$|[^\p{L}])/iu;
  const path=location.pathname+(location.hash.startsWith('#/') ? location.hash.split('?')[0] : '');
  const links=[...document.querySelectorAll('a[href]')].filter(visible).flatMap(node=>{
    try {
      const url=new URL(node.href);
      if (url.origin!==scope || url.search || (url.hash && !url.hash.startsWith('#/')) ||
          node.hasAttribute('download') || url.href.length>1000 ||
          boundary.test(decodeURIComponent(url.pathname+url.hash)+' '+label(node))) return [];
      return [{path:url.pathname+url.hash,label:label(node)}];
    } catch { return []; }
  }).slice(0,40);
  const candidates=[...document.querySelectorAll('summary,[role="tab"],button[aria-expanded="false"][aria-controls]')]
    .filter(node=>{
      if (!visible(node) || !label(node) || boundary.test(label(node)) ||
          node.closest('form,a') || node.form || node.matches(':disabled,[aria-disabled=true]')) return false;
      if (node.localName==='summary') return node.parentElement?.localName==='details' && !node.parentElement.open;
      const panel=document.getElementById(node.getAttribute('aria-controls'));
      if (node.getAttribute('role')==='tab') return Boolean(node.closest('[role="tablist"]')) &&
        panel?.getAttribute('role')==='tabpanel' && node.getAttribute('aria-selected')!=='true';
      return Boolean(panel);
    }).slice(0,20);
  if (action) {
    const node=candidates[action.index];
    if (location.href!==action.href || !node || label(node)!==action.label ||
        (node.getAttribute('aria-controls') || node.id || label(node))!==action.key) return null;
    node.scrollIntoView({block:'center',inline:'nearest'});
    const rect=node.getBoundingClientRect();
    const x=(Math.max(rect.left,0)+Math.min(rect.right,innerWidth))/2;
    const y=(Math.max(rect.top,0)+Math.min(rect.bottom,innerHeight))/2;
    const hit=document.elementFromPoint(x,y);
    return node===hit || node.contains(hit) ? {x,y,width:innerWidth,height:innerHeight} : null;
  }
  const headings=[...document.querySelectorAll('h1,h2,h3,[role=heading]')].filter(visible).map(label).filter(Boolean).slice(0,20);
  const controls=[...document.querySelectorAll('button,input,textarea,select,[role=button],[role=tab]')].filter(visible)
    .slice(0,45).map(node=>({type:text(node.getAttribute('type') || node.getAttribute('role') || node.localName),
      label:label(node),disabled:node.matches(':disabled,[aria-disabled=true]')}));
  const content=text((document.querySelector('main') ?? document.body).innerText);
  const state=[...document.querySelectorAll('details,[aria-expanded],[aria-selected]')].filter(visible).slice(0,40)
    .map(node=>[label(node),Boolean(node.open),node.getAttribute('aria-expanded'),node.getAttribute('aria-selected')]);
  return {href:location.href,fingerprint:JSON.stringify([path,headings,controls,content,state]),
    view:{origin:scope,path,title:text(document.title),headings,controls,links},
    candidates:candidates.map((node,index)=>({index,label:label(node),key:node.getAttribute('aria-controls') || node.id || label(node)}))};
}

async function restrictRequests(context,origin,signal) {
  await context.routeWebSocket('**/*',socket=>socket.close());
  await context.route('**/*',async route=>{
    const request=route.request();
    if (signal.aborted || new URL(request.url()).origin!==origin || !['GET','HEAD'].includes(request.method())) {
      return route.abort();
    }
    try {
      const response=await route.fetch({maxRedirects:0,maxRetries:0,timeout:6500});
      try {
        if (response.status()>=300 && response.status()<400 && response.status()!==304) return await route.abort();
        await route.fulfill({response});
      } finally { await response.dispose(); }
    } catch { await route.abort().catch(()=>{}); }
  });
}

export async function explore(browser,target,signal,emit) {
  const {origin}=target;
  const context=await browser.newContext({viewport,acceptDownloads:false,serviceWorkers:'block'});
  const close=()=>void context.close().catch(()=>{});
  signal.addEventListener('abort',close,{once:true});
  try {
    signal.throwIfAborted();
    await restrictRequests(context,origin,signal);
    const page=await context.newPage();
    page.on('popup',popup=>void popup.close().catch(()=>{}));
    const stream=await context.newCDPSession(page);
    let nextFrameAt=0;
    stream.on('Page.screencastFrame',event=>{
      void stream.send('Page.screencastFrameAck',{sessionId:event.sessionId}).catch(()=>{});
      const time=Date.now();
      if (signal.aborted || time<nextFrameAt || event.data.length>350_000) return;
      nextFrameAt=time+110;
      emit('frame',{image:'data:image/jpeg;base64,'+event.data});
    });
    await stream.send('Page.startScreencast',{format:'jpeg',quality:42,maxWidth:950,maxHeight:600});
    const states=new Map();
    const visited=new Set([target.href]);
    const attempted=new Set();
    const queue=[{url:target.href}];
    const views=[];
    let interactions=0;
    async function read(previous) {
      let result;
      for (let attempt=0;attempt<(previous ? 5 : 2);attempt++) {
        signal.throwIfAborted();
        await page.waitForTimeout(attempt ? 240 : 330);
        if (new URL(page.url()).origin!==origin) throw new Error('The browser left the selected test origin.');
        result=await page.evaluate(readPage,{scope:origin});
        if (result && (previous ? previous!==result.fingerprint : result.view.headings.length || result.candidates.length || result.view.links.length)) break;
      }
      return result;
    }
    async function capture(observation,from,action) {
      if (!observation) throw new Error('The browser could not read the selected page.');
      const recorded=states.get(observation.fingerprint);
      if (recorded) return recorded;
      const image=await page.screenshot({type:'jpeg',quality:48,timeout:2500,scale:'css'}).catch(()=>null);
      const screenshot=image && image.length<=290_000 ? 'data:image/jpeg;base64,'+image.toString('base64') : undefined;
      const view={...observation.view,id:randomUUID(),capturedAt:date(),screenshot};
      views.push(view);
      states.set(observation.fingerprint,view);
      emit('capture',{view,from:from?.id,action});
      for (const link of view.links) {
        const url=new URL(link.path,origin).href;
        if (visited.has(url) || visited.size>=navigationLimit) continue;
        visited.add(url);
        queue.push({url,from:view,label:link.label || link.path});
      }
      return view;
    }

    for (const item of queue) {
      signal.throwIfAborted();
      emit('step',{message:item.label ? 'Opening '+item.label : 'Opening test application',phase:'navigation'});
      let observation;
      try {
        const response=await page.goto(item.url,{waitUntil:'domcontentloaded',timeout:8500});
        if (response ? !response.ok() : page.url()!==item.url) throw Error();
        observation=await read();
      } catch {
        signal.throwIfAborted();
        if (!views.length) throw new Error('The entry page could not load from the runner. Use the canonical test URL.');
        emit('step',{message:'Navigation unavailable · '+new URL(item.url).pathname,phase:'navigation'});
        continue;
      }
      let from=await capture(observation,item.from,item.label || 'Open application');
      while (observation?.candidates.length && interactions<interactionLimit) {
        signal.throwIfAborted();
        const key=choice=>JSON.stringify([observation.href,choice.key,choice.label]);
        const choice=observation.candidates.find(candidate=>!attempted.has(key(candidate)));
        if (!choice) break;
        attempted.add(key(choice));
        const point=await page.evaluate(readPage,{scope:origin,action:{...choice,href:observation.href}});
        if (!point) continue;
        signal.throwIfAborted();
        interactions++;
        emit('step',{message:'Clicking '+choice.label,phase:'click',
          point:{x:point.x/point.width,y:point.y/point.height}});
        await page.mouse.click(point.x,point.y);
        observation=await read(observation.fingerprint);
        from=await capture(observation,from,choice.label);
      }
    }
    return {views:views.length,interactions};
  } finally {
    signal.removeEventListener('abort',close);
    await context.close().catch(()=>{});
  }
}
