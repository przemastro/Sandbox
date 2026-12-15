const orchestrator = 'https://qa-orchestrator.blithekelp.chatgpt.site';
const sessionKey = 'browser-run';
const storage = chrome.storage.session;
const captureLimit = 72;
const screenshotLimit = 105_000;
const jpegPrefix = 'data:image/jpeg;base64,';
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
let running = false;
let stopRequested = false;
let videoSession;
let debuggerRun;
let framePort;
let closingTestTab;
let archived = {id:null,count:0};

async function session() {
  return (await storage.get(sessionKey))[sessionKey];
}

function save(run) {
  return storage.set({[sessionKey]:run});
}

function pageActivity(origin, approved) {
  if (location.origin !== origin || !document.body) return null;
  const text = value => String(value ?? '').replace(/\s+/g,' ').trim().slice(0,140);
  const visible = element => element.getClientRects().length && getComputedStyle(element).visibility === 'visible' &&
    !element.closest('[hidden],[aria-hidden=true],[inert]');
  const names = element => text(element.getAttribute('aria-label') || element.innerText || element.getAttribute('title'));
  const disabled = element => element.matches(':disabled,[aria-disabled=true]');
  const path = location.pathname + (location.hash.startsWith('#/') ? location.hash.split('?')[0] : '');
  const navigationRegion='nav,[role=navigation]';
  const actionWords = /(?:^|[^\p{L}])(?:delete|remove|revoke|purchase|checkout|pay|confirm|submit|send|publish|activate|cancel|reset|subscribe|unsubscribe|save|create|edit|upload|download|import|export|zapisz|dodaj|edytuj|pobierz|importuj|eksportuj|zarejestruj|sign.?out|log.?out|sign.?in|log.?in|destroy|usuń|wyloguj|zaloguj|kup|zapłać|zatwierdź|potwierdź|wyślij|opublikuj|anuluj)(?:$|[^\p{L}])/iu;
  const linkTarget = element => {
    try {
      const url = new URL(element.href);
      if (url.origin !== origin || url.username || url.password || element.hasAttribute('download') ||
          actionWords.test(decodeURIComponent(url.pathname + url.hash) + ' ' + names(element))) return null;
      if (url.search) {
        const keys=/^(?:page|tab|section|view|category|sort)$/i;
        const safe=[...url.searchParams].every(([key,value])=>keys.test(key) && /^[\p{L}\p{N}_-]{1,60}$/u.test(value));
        if (!element.closest(navigationRegion) || !safe) return null;
      }
      if (url.hash && !url.hash.startsWith('#/')) return null;
      return url;
    } catch { return null; }
  };
  const links = [...document.querySelectorAll('a[href]')].filter(visible).flatMap(element => {
    const url = linkTarget(element);
    return url ? [{element,url,label:names(element)}] : [];
  }).sort((a,b)=>Number(Boolean(b.element.closest(navigationRegion)))-Number(Boolean(a.element.closest(navigationRegion)))).slice(0,45);
  const buttons = [...document.querySelectorAll('button,[role=button]')].filter(element =>
    visible(element) && !disabled(element) && !(element instanceof HTMLAnchorElement) &&
    !element.closest('form,a') && Boolean(names(element)) && !actionWords.test(names(element))
  ).slice(0,35);
  const actions = [
    ...links.filter(item=>!item.element.target || item.element.target==='_self')
      .map(item=>({element:item.element,type:'link',label:item.label || item.url.pathname,value:item.url.href})),
    ...buttons.map(element=>({element,type:'button',label:names(element),value:''}))
  ].slice(0,50);
  if (approved) {
    const action = actions[approved.index];
    if (location.href !== approved.href || !action || action.type !== approved.type ||
        action.label !== approved.label || action.value !== approved.value) return {changed:true};
    action.element.scrollIntoView({block:'nearest',inline:'nearest'});
    const rect=action.element.getBoundingClientRect();
    const x=(Math.max(rect.left,0)+Math.min(rect.right,innerWidth))/(2*innerWidth);
    const y=(Math.max(rect.top,0)+Math.min(rect.bottom,innerHeight))/(2*innerHeight);
    if (approved.pointOnly) {
      const hit=document.elementFromPoint(x*innerWidth,y*innerHeight);
      return hit && action.element.contains(hit) ? {point:{x:x*innerWidth,y:y*innerHeight}} : null;
    }
    action.element.click();
    return {clicked:true,point:{x,y}};
  }
  const controls = [...document.querySelectorAll('button,input,select,textarea,[role=button]')].filter(visible)
    .slice(0,55).map(element=>({
      type:element.getAttribute('type') || element.getAttribute('role') || element.localName,
      label:names(element) || text([...element.labels ?? []].map(label=>label.textContent).join(' ') || element.getAttribute('placeholder')),
      disabled:disabled(element)
    }));
  const headings = [...document.querySelectorAll('h1,h2,h3,[role=heading]')].filter(visible)
    .map(element=>text(element.innerText)).filter(Boolean).slice(0,20);
  const state=[...document.querySelectorAll('details,[role="tab"],[role="menu"],[aria-expanded][aria-controls],[aria-current]')].filter(visible)
    .slice(0,60).map(element=>[names(element),element.getAttribute('aria-selected'),element.getAttribute('aria-expanded'),
      element.getAttribute('aria-current'),Boolean(element.open)]);
  const content=(document.querySelector('main,[role="main"]') ?? document.body).innerText.replace(/\s+/g,' ').slice(0,5000);
  return {
    href:location.href,
    state:JSON.stringify([path,location.search,headings,state,content]),
    view:{origin,path,title:text(document.title),language:document.documentElement.lang.slice(0,32),headings,controls,
      links:links.map(item=>({path:item.url.pathname + item.url.hash,label:item.label}))},
    links:[...new Set(links.map(item=>item.url.href))],
    actions:actions.map(({type,label,value},index)=>({index,type,label,value}))
  };
}

function debuggerCommand(tabId,method,parameters) {
  return chrome.debugger.sendCommand({tabId},method,parameters);
}

function frameOrigin(url) {
  try { return new URL(url).origin; } catch { return ''; }
}

function frameHref({url,urlFragment=''}) {
  return url.includes('#') ? url : url+urlFragment;
}

function sendFrame(run,message) {
  if (framePort?.id!==run.id) return;
  try { framePort.port.postMessage(message); } catch {}
}

async function disconnectDebugger(id) {
  const debug=debuggerRun;
  if (debug?.id!==id) return;
  debuggerRun=undefined;
  debug.latest=null;
  await chrome.debugger.detach({tabId:debug.tab}).catch(()=>{});
}

async function attachDebugger(run) {
  if (!chrome.debugger?.attach) throw new Error('Debug capture is unavailable.');
  await chrome.debugger.attach({tabId:run.tab},'1.3');
  const debug={id:run.id,tab:run.tab,origin:run.origin,frameId:null,revision:0,allowed:false,seenOrigin:false,lastFrameAt:0,latest:null};
  debuggerRun=debug;
  await debuggerCommand(run.tab,'Page.enable');
  const {frameTree}=await debuggerCommand(run.tab,'Page.getFrameTree');
  debug.frameId=frameTree.frame.id;
  debug.allowed=frameOrigin(frameTree.frame.url)===run.origin;
  debug.seenOrigin=debug.allowed;
  await debuggerCommand(run.tab,'Page.startScreencast',{format:'jpeg',quality:42,maxWidth:950,maxHeight:600});
}

function debuggerEvent(source,method,parameters) {
  const debug=debuggerRun;
  if (!debug || source.tabId!==debug.tab) return;
  if (method==='Page.frameStartedLoading' && parameters.frameId===debug.frameId) {
    debug.revision++;
    debug.allowed=false;
    debug.latest=null;
    return;
  }
  if (method==='Page.frameStoppedLoading' && parameters.frameId===debug.frameId && !debug.allowed) {
    const revision=debug.revision;
    void debuggerCommand(debug.tab,'Page.getFrameTree').then(({frameTree})=>{
      if (debuggerRun!==debug || debug.revision!==revision || frameTree.frame.id!==debug.frameId) return;
      debug.allowed=frameOrigin(frameTree.frame.url)===debug.origin;
      debug.seenOrigin ||= debug.allowed;
    }).catch(()=>{});
    return;
  }
  if (method==='Page.navigatedWithinDocument' && parameters.frameId===debug.frameId) {
    debug.revision++;
    debug.allowed=frameOrigin(parameters.url)===debug.origin;
    return;
  }
  if (method==='Page.frameNavigated' && !parameters.frame.parentId) {
    debug.revision++;
    const {url,id}=parameters.frame;
    debug.frameId=id;
    debug.allowed=frameOrigin(url)===debug.origin;
    debug.seenOrigin ||= debug.allowed;
    if (!debug.allowed) {
      debug.latest=null;
      if (debug.seenOrigin || url.startsWith('http')) {
        stopRequested=true;
        sendFrame(debug,{type:'ended',message:'The test tab left the selected origin. Live preview stopped.'});
        void disconnectDebugger(debug.id);
      }
    }
    return;
  }
  if (method!=='Page.screencastFrame') return;
  void debuggerCommand(debug.tab,'Page.screencastFrameAck',{sessionId:parameters.sessionId}).catch(()=>{});
  if (!debug.allowed || Date.now()-debug.lastFrameAt<100 || parameters.data.length>330_000) return;
  debug.lastFrameAt=Date.now();
  debug.latest=jpegPrefix+parameters.data;
  sendFrame(debug,{type:'frame',image:debug.latest});
}

chrome.debugger?.onEvent?.addListener(debuggerEvent);
chrome.debugger?.onDetach?.addListener(source=>{
  const debug=debuggerRun;
  if (!debug || source.tabId!==debug.tab) return;
  debuggerRun=undefined;
  stopRequested=true;
  sendFrame(debug,{type:'ended',message:'The browser disconnected the test tab. Live preview stopped.'});
});

async function readWithDebugger(run,approved) {
  const {frameTree}=await debuggerCommand(run.tab,'Page.getFrameTree');
  if (frameOrigin(frameTree.frame.url)!==run.origin) {
    if (frameTree.frame.url.startsWith('http')) throw new Error('The test tab left the selected origin.');
    return null;
  }
  const {executionContextId}=await debuggerCommand(run.tab,'Page.createIsolatedWorld',{
    frameId:frameTree.frame.id,worldName:'QA Orchestrator Browser Bridge'
  });
  const result=await debuggerCommand(run.tab,'Runtime.evaluate',{
    contextId:executionContextId,returnByValue:true,
    expression:'('+pageActivity.toString()+')('+JSON.stringify(run.origin)+','+JSON.stringify(approved ?? null)+')'
  });
  return result.exceptionDetails ? null : result.result?.value;
}

async function screenshotWithDebugger(run,expectedHref) {
  try {
    const before=frameHref((await debuggerCommand(run.tab,'Page.getFrameTree')).frameTree.frame);
    if (frameOrigin(before)!==run.origin || before!==expectedHref) {
      return {screenshotFailure:'The page changed before the screenshot.'};
    }
    const {data}=await debuggerCommand(run.tab,'Page.captureScreenshot',{format:'jpeg',quality:48});
    const after=frameHref((await debuggerCommand(run.tab,'Page.getFrameTree')).frameTree.frame);
    if (before!==after) return {screenshotFailure:'The page changed during the screenshot.'};
    const screenshot=await compactScreenshot(jpegPrefix+data);
    return screenshot ? {screenshot} : {screenshotFailure:'The browser image could not be resized for the preview.'};
  } catch (error) {
    return {screenshotFailure:'Browser screenshot failed. '+String(error.message ?? error).slice(0,160)};
  }
}

async function inspect(run, approved) {
  if (run.debuggerMode) return readWithDebugger(run,approved);
  const tab = await chrome.tabs.get(run.tab);
  if (tab.url && new URL(tab.url).origin !== run.origin) throw new Error('The test tab left the selected origin.');
  const [frame] = await chrome.scripting.executeScript({target:{tabId:run.tab},func:pageActivity,args:[run.origin,approved ?? null]});
  return frame?.result;
}

async function snapshot(run,previousState,{waitForNavigation=false}={}) {
  // Allow the application to render after navigation or a client-side action.
  await pause(500);
  let page;
  for (let attempt=0; attempt<12; attempt++) {
    const tab = await chrome.tabs.get(run.tab);
    if (tab.url && new URL(tab.url).origin !== run.origin) throw new Error('The test tab left the selected origin.');
    if (tab.status==='complete') {
      const rendered = await inspect(run).catch(()=>null);
      if (rendered) page=rendered;
      if (page) {
        const ready=page.autoActions?.length || page.links.some(href=>href!==page.href);
        if ((!waitForNavigation || ready || attempt>=8) && (page.state!==previousState || attempt>=5)) break;
      }
    }
    await pause(250);
  }
  if (!page) throw new Error(run.debuggerMode
    ? 'Browser Bridge connected, but could not read the rendered test page.'
    : 'Could not read the page. Return to the test tab and click the extension icon again.');
  return page;
}

async function compactScreenshot(image) {
  if (!image.startsWith(jpegPrefix)) return undefined;
  if (image.length<=screenshotLimit) return image;
  const bytes=Uint8Array.from(atob(image.slice(jpegPrefix.length)),character=>character.charCodeAt(0));
  const bitmap=await createImageBitmap(new Blob([bytes],{type:'image/jpeg'}));
  try {
    for (const [width,height,quality] of [[1200,820,0.6],[900,640,0.53],[720,520,0.44],[550,400,0.37]]) {
      const ratio=Math.min(1,width/bitmap.width,height/bitmap.height);
      const canvas=new OffscreenCanvas(Math.max(1,Math.floor(bitmap.width*ratio)),Math.max(1,Math.floor(bitmap.height*ratio)));
      canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
      const jpeg=await canvas.convertToBlob({type:'image/jpeg',quality});
      if (jpegPrefix.length+4*Math.ceil(jpeg.size/3)>screenshotLimit) continue;
      const encoded=new Uint8Array(await jpeg.arrayBuffer());
      let binary='';
      for (let offset=0; offset<encoded.length; offset+=8192) {
        binary+=String.fromCharCode(...encoded.subarray(offset,offset+8192));
      }
      return jpegPrefix+btoa(binary);
    }
  } finally { bitmap.close(); }
}

async function captureImage(tab,page) {
  if (!tab.active) return {screenshotFailure:'The test tab was not active in its browser window.'};
  if (tab.url && tab.url!==page.href) return {screenshotFailure:'The page changed before the screenshot.'};
  let switched=false;
  const activation=info=>{ if (info.windowId===tab.windowId) switched=true; };
  chrome.tabs.onActivated.addListener(activation);
  try {
    let image;
    for (let attempt=0; attempt<2; attempt++) {
      try {
        image=await chrome.tabs.captureVisibleTab(tab.windowId,{format:'jpeg',quality:48});
        break;
      } catch (error) {
        if (switched || attempt===1) throw error;
        await pause(600);
      }
    }
    const after=await chrome.tabs.get(tab.id);
    if (switched || !after.active || (after.url && after.url!==page.href)) {
      return {screenshotFailure:'The active tab or page changed during the screenshot.'};
    }
    const screenshot=await compactScreenshot(image);
    return screenshot ? {screenshot} : {screenshotFailure:'The browser image could not be resized for the preview.'};
  } catch (error) {
    return {screenshotFailure:'Browser screenshot failed. '+String(error.message ?? error).slice(0,160)};
  } finally { chrome.tabs.onActivated.removeListener(activation); }
}

async function capture(run, from, action, rendered) {
  if (run.captures.length>=captureLimit) throw new Error('This session has reached its capture limit. Start a new browser session.');
  const page = rendered ?? await snapshot(run,undefined,{waitForNavigation:action?.type==='open' || action?.type==='link'});
  const tab = await chrome.tabs.get(run.tab);
  const image=run.debuggerMode ? await screenshotWithDebugger(run,page.href) : await captureImage(tab,page);
  const view={...page.view,...image,id:crypto.randomUUID(),capturedAt:new Date().toISOString()};
  run.captures.push({view,from:from?.id,action});
  if (archived.id===run.id) {
    // The Projects tab has already saved these screenshots in IndexedDB.
    for (const entry of run.captures.slice(0,archived.count)) delete entry.view.screenshot;
  }
  run.actions=page.actions;
  run.href=page.href;
  await save(run);
  return page;
}

async function focusTab(id) {
  const tab = await chrome.tabs.update(id,{active:true});
  await chrome.windows.update(tab.windowId,{focused:true});
}

async function withRun(run, task) {
  if (running) throw new Error('The browser runner is already busy.');
  running=true;
  stopRequested=false;
  run.error='';
  try {
    await save(run);
    await task();
  } catch (error) {
    run.error=error.message;
    throw error;
  } finally {
    try {
      if (!(await session())?.closed) await save(run);
    } finally { running=false; }
  }
}

function previewState(run) {
  return videoSession?.id===run.id ? videoSession : undefined;
}

async function startPreview(run) {
  if (!chrome.tabCapture?.getMediaStreamId) {
    videoSession={id:run.id,state:'unavailable',message:'This browser does not support live tab capture.'};
    return;
  }
  try {
    const tab=await chrome.tabs.get(run.tab);
    if (!tab.url || new URL(tab.url).origin!==run.origin) throw new Error('The active test page left the selected origin.');
    const streamId=await chrome.tabCapture.getMediaStreamId({targetTabId:run.tab,consumerTabId:run.owner});
    videoSession={id:run.id,state:'available',streamId};
  } catch (error) {
    videoSession={id:run.id,state:'unavailable',message:'Video unavailable. '+String(error.message ?? error).slice(0,160)};
    return;
  }
  await returnToOwner(run);
  for (let attempt=0;attempt<14 && !stopRequested;attempt++) {
    if (!['available','connecting'].includes(previewState(run)?.state)) break;
    await pause(250);
  }
  if (previewState(run)?.state==='available') {
    delete videoSession.streamId;
    videoSession.state='unavailable';
    videoSession.message='Projects did not open the video stream in time.';
  }
}

async function recordClick(run,result,label) {
  const x=result.point?.x;
  const y=result.point?.y;
  if (!Number.isFinite(x) || !Number.isFinite(y) || x<0 || x>1 || y<0 || y>1) return;
  run.previewClick={x,y,label,at:Date.now()};
  await save(run);
}

async function returnToOwner(run) {
  try {
    const tab=await chrome.tabs.get(run.tab);
    if (tab.active && (await chrome.windows.get(tab.windowId)).focused) await focusTab(run.owner);
  } catch {}
}

async function closeSession(run) {
  if (run.tab===run.owner) throw new Error('The project tab cannot be closed by Browser Bridge.');
  if (running) throw new Error('Wait for the current browser step to finish.');
  running=true;
  closingTestTab=run.tab;
  try {
    videoSession=undefined;
    await disconnectDebugger(run.id);
    try {
      await chrome.tabs.remove(run.tab);
    } catch (error) {
      if (await chrome.tabs.get(run.tab).catch(()=>null)) throw error;
    }
    const closed={...run,closed:true,tabClosedByBridge:true};
    await save(closed);
    return closed;
  } finally {
    closingTestTab=undefined;
    running=false;
  }
}

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const count=value=>Number.isSafeInteger(value)&&value>=0;
const commands={
  ping:[],open:['id','manual','url'],sync:['id','offset','persisted'],
  preview:['id'],'preview-ready':['id','ready'],stop:['id'],focus:['id'],
  capture:['id'],click:['id','captureId','index'],finish:['id','persisted']
};
function validateCommand(message,sender){
  if (!Number.isInteger(sender?.tab?.id)||sender.frameId!==0||!sender.url||
      new URL(sender.url).origin!==orchestrator) throw Error('Invalid QA Orchestrator tab.');
  const type=message?.type;
  if(typeof type!=='string'||!Object.hasOwn(commands,type))throw Error('Unsupported browser command.');
  const keys=commands[type];
  if(Object.keys(message).length!==keys.length+1||keys.some(k=>!Object.hasOwn(message,k)))
    throw Error('Unexpected browser command fields.');
  if(type!=='ping'&&(typeof message.id!=='string'||!uuid.test(message.id)))throw Error('Invalid browser session.');
  if((type==='open'&&(message.manual!==true||typeof message.url!=='string'))||
     (type==='preview-ready'&&typeof message.ready!=='boolean')||
     (type==='sync'&&(!count(message.offset)||!count(message.persisted)))||
     (type==='finish'&&!count(message.persisted))||
     (type==='click'&&(!count(message.index)||typeof message.captureId!=='string'||!uuid.test(message.captureId))))
    throw Error('Invalid browser command parameters.');
}
let opening=false;
async function exchange(message,sender){
  validateCommand(message,sender);
  if(opening&&message.type!=='ping')throw Error('Browser session is opening.');
  if(message.type!=='open')return handleCommand(message,sender);
  opening=true;
  try{return await handleCommand(message,sender)}finally{opening=false}
}
async function handleCommand(message,sender){
  if (message?.type==='ping') return {version:chrome.runtime.getManifest().version};
  if (!/^[\da-f-]{36}$/i.test(message?.id ?? '')) throw new Error('Invalid browser session.');
  let current=await session();
  if (message.type==='open') {
    if (running) throw new Error('Wait for the current browser step to finish.');
    const url=new URL(message.url);
    if (url.protocol!=='https:' || url.username || url.password || url.origin===orchestrator) {
      throw new Error('Choose a separate HTTPS test application.');
    }
    if (current && !current.closed) {
      if(current.owner!==sender.tab.id)throw Error('Another QA tab owns this session.');
      if(current.id===message.id){
        if(current.url!==url.href)throw Error('Session target changed.');
        return {opened:true};
      }
    }
    if (current?.id) await disconnectDebugger(current.id);
    const testWindow=await chrome.windows.create({url:url.href,focused:false,type:'normal'});
    const tab=testWindow?.tabs?.[0] ?? (testWindow?.id!=null
      ? (await chrome.tabs.query({windowId:testWindow.id,active:true}))[0] : null);
    if (!tab?.id) throw new Error('Browser Bridge could not open a test window.');
    videoSession=undefined;
    const run={id:message.id,owner:sender.tab.id,tab:tab.id,windowId:tab.windowId,url:url.href,origin:url.origin,captures:[],actions:[],error:''};
    await save(run);
    await chrome.action.setBadgeText({tabId:tab.id,text:'RUN'}).catch(()=>{});
    await withRun(run,async()=>{
      try { await attachDebugger(run); run.debuggerMode=true; }
      catch { await disconnectDebugger(run.id); run.debuggerMode=false; }
      run.startedAt=new Date().toISOString();
      await save(run);
      await focusTab(run.tab);
      await capture(run,undefined,{type:'open',label:'Open target'});
      await returnToOwner(run);
    });
    return {opened:true};
  }
  if (current?.owner!==sender.tab.id || current.id!==message.id) throw new Error('The browser session has ended. Start a new one.');
  if (message.type==='sync') {
    const offset=Number.isInteger(message.offset) && message.offset>=0 ? message.offset : 0;
    if (Number.isInteger(message.persisted) && message.persisted>0) {
      const confirmed=Math.min(message.persisted,offset,current.captures.length);
      archived={id:current.id,count:Math.max(confirmed,archived.id===current.id ? archived.count : 0)};
    }
    const preview=previewState(current);
    return {
      tabClosedByBridge:Boolean(current.tabClosedByBridge),
      busy:running,captureLimit,debuggerMode:Boolean(current.debuggerMode),closed:Boolean(current.closed),error:current.error,startedAt:current.startedAt,
      preview:preview && {state:preview.state,message:preview.message},previewClick:current.previewClick,
      captures:current.captures.slice(offset),actions:current.actions.map(({index,type,label})=>({index,type,label}))
    };
  }
  if (current.closed) throw new Error('The test tab is closed.');
  if (message.type==='preview' || message.type==='preview-ready') {
    const preview=previewState(current);
    if (!preview) throw new Error('Click Browser Bridge in the test window to enable video.');
    if (message.type==='preview-ready') {
      if (preview.state==='connecting') {
        preview.state=message.ready===true ? 'active' : 'unavailable';
        if (preview.state==='unavailable') preview.message='The browser refused to open the video stream.';
      }
      return {accepted:true};
    }
    if (preview.state!=='available') throw new Error('Live tab capture is not available for this session.');
    const streamId=preview.streamId;
    delete preview.streamId;
    preview.state='connecting';
    return {streamId};
  }
  if (message.type==='stop') { stopRequested=true; return {stopping:running}; }
  if (message.type==='focus') {
    if (running) throw new Error('Wait for the current browser step to finish.');
    await focusTab(current.tab);
    return {focused:true};
  }
  if (message.type==='capture') {
    if (running) throw new Error('Wait for the current browser step to finish.');
    await withRun(current,async()=>{
      if (!current.debuggerMode) {
        try { await attachDebugger(current); current.debuggerMode=true; }
        catch { await disconnectDebugger(current.id); current.debuggerMode=false; }
      }
      await focusTab(current.tab);
      await capture(current,current.captures.at(-1)?.view,{type:'capture',label:'Capture current view'});
      await returnToOwner(current);
    });
    return {captured:true};
  }
  if (message.type==='click') {
    const from = current.captures.at(-1)?.view;
    const approved=current.actions.find(item=>item.index===message.index);
    if (current.captures.length>=captureLimit) throw new Error('Start a new session before running more actions.');
    if (!approved || from?.id!==message.captureId) throw new Error('Capture the current view before choosing another action.');
    await withRun(current,async()=>{
      if (!current.debuggerMode) await focusTab(current.tab);
      try {
        const result=await inspect(current,{...approved,href:current.href});
        if (!result?.clicked) throw new Error('The view changed. Click the extension icon in the test tab to capture it again.');
        await recordClick(current,result,approved.label);
        await capture(current,from,{type:'click',label:approved.label});
      } finally { if (!current.debuggerMode) await returnToOwner(current); }
    });
    return {clicked:true};
  }
  if (message.type==='finish') {
    const saved=message.persisted ?? (archived.id===current.id ? archived.count : 0);
    if (!Number.isInteger(saved) || saved<current.captures.length) {
      throw new Error('Wait for the last captured views to be saved before finishing.');
    }
    await closeSession(current);
    return {ended:true,tabClosedByBridge:true};
  }
  throw new Error('Unknown browser runner request.');
}

chrome.runtime.onMessageExternal.addListener((message,sender,reply)=>{
  exchange(message,sender).then(reply,error=>reply({error:error.message}));
  return true;
});

chrome.runtime.onConnectExternal?.addListener(port=>{
  const id=port.name.startsWith('preview:') ? port.name.slice('preview:'.length) : '';
  let disconnected=false;
  port.onDisconnect.addListener(()=>{
    disconnected=true;
    if (framePort?.port!==port) return;
    framePort=undefined;
    if (debuggerRun?.id===id) {
      stopRequested=true;
      void disconnectDebugger(id);
    }
  });
  void session().then(run=>{
    if (disconnected) return;
    if (!run || run.closed || id!==run.id || port.sender?.frameId!==0 || port.sender?.tab?.id!==run.owner ||
        frameOrigin(port.sender?.url)!==orchestrator) {
      port.disconnect();
      return;
    }
    framePort={id,port};
    if (debuggerRun?.id===id && debuggerRun.latest) sendFrame(run,{type:'frame',image:debuggerRun.latest});
  }).catch(()=>port.disconnect());
});

chrome.action.onClicked.addListener(async tab=>{
  const run=await session();
  if (!run || run.closed || running) return;
  if (run.tab!==tab.id) {
    // An explicit toolbar click can recover a duplicate of the original test tab before its first capture.
    if (run.captures.length || tab.windowId!==run.windowId || tab.url!==run.url) {
      await chrome.action.setBadgeText({tabId:tab.id,text:'TAB'}).catch(()=>{});
      await save({...run,error:'The Browser Bridge icon was clicked in a different tab. Use Focus test tab, then click the icon in that tab.'});
      return;
    }
    const previous=run.tab;
    run.tab=tab.id;
    await chrome.action.setBadgeText({tabId:previous,text:''}).catch(()=>{});
  }
  run.startedAt ??= new Date().toISOString();
  try {
    await withRun(run,async()=>{
      if (!run.debuggerMode) {
        try { await attachDebugger(run); run.debuggerMode=true; }
        catch { await disconnectDebugger(run.id); run.debuggerMode=false; }
      }
      await capture(run,run.captures.at(-1)?.view,{type:'capture',label:'Capture current view'});
    });
    await chrome.action.setBadgeText({tabId:tab.id,text:'OK'});
  } catch {
    await chrome.action.setBadgeText({tabId:tab.id,text:'!'}).catch(()=>{});
  } finally {
    await returnToOwner(run);
  }
});

chrome.tabs.onRemoved.addListener(async id=>{
  if (id===closingTestTab) return;
  const run=await session();
  if (!run || run.closed) return;
  if (run.owner===id || run.tab===id) {
    videoSession=undefined;
    stopRequested=true;
    await disconnectDebugger(run.id);
    await save({...run,closed:true});
  }
});

chrome.tabs.onUpdated?.addListener(async (id,change,tab)=>{
  if (!change.url && change.status!=='loading') return;
  const run=await session();
  const preview=run && previewState(run);
  if (id!==run?.tab || !['available','connecting','active'].includes(preview?.state)) return;
  const href=change.url ?? tab.url;
  if (!href || new URL(href).origin!==run.origin) {
    delete preview.streamId;
    preview.state='unavailable';
    preview.message='Video stopped because the test tab left the selected origin.';
  }
});
