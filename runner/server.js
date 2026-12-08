import http from 'node:http';
import {timingSafeEqual} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {explore} from './explore.js';

function json(response,status,value) {
  response.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});
  response.end(JSON.stringify(value));
}

async function parseTarget(request,origins) {
  let body='';
  for await (const chunk of request) {
    body+=chunk;
    if (body.length>4000) throw new Error('The request is too large.');
  }
  const input=JSON.parse(body);
  if (typeof input.url!=='string' || input.url.length>1800) throw new Error('Use an HTTPS test application URL.');
  const url=new URL(input.url);
  if (url.protocol!=='https:' || url.username || url.password || !origins.has(url.origin)) {
    throw new Error('This address is outside the configured test application origins.');
  }
  return url;
}

export function createRunner({token,origins,launch,execute=explore}) {
  const credential=Buffer.from('Bearer '+token);
  let busy=false;
  async function handle(request,response) {
    if (request.method==='GET' && request.url==='/health') return json(response,200,{status:'ready'});
    if (request.method!=='POST' || request.url!=='/v1/run') return json(response,404,{error:'Browser runner route not found.'});
    const provided=Buffer.from(request.headers.authorization ?? '');
    if (provided.length!==credential.length || !timingSafeEqual(provided,credential)) {
      return json(response,401,{error:'Browser runner authentication failed.'});
    }
    if (busy) return json(response,409,{error:'The browser runner is busy. Wait for the current session to finish.'});
    busy=true;
    try {
      let target;
      try { target=await parseTarget(request,origins); }
      catch (error) { return json(response,400,{error:error instanceof SyntaxError ? 'Use an HTTPS test application URL.' : error.message}); }
      const abort=new AbortController();
      const timeout=AbortSignal.timeout(90_000);
      const signal=AbortSignal.any([abort.signal,timeout]);
      response.once('close',()=>abort.abort());
      let browser;
      const emit=(type,data={})=>{
        if (!response.destroyed && !(type==='frame' && response.writableNeedDrain)) {
          response.write(JSON.stringify({type,...data})+'\n');
        }
      };
      try {
        response.writeHead(200,{'content-type':'application/x-ndjson; charset=utf-8','cache-control':'no-store, no-transform'});
        emit('step',{message:'Starting isolated Chromium session',phase:'starting'});
        browser=await launch();
        signal.throwIfAborted();
        const result=await execute(browser,target,signal,emit);
        emit('complete',{result});
      } catch (error) {
        if (!abort.signal.aborted) {
          const message=timeout.aborted ? 'The browser run reached its time limit.' : browser
            ? 'The browser exploration ended early.' : 'The runner could not start Chromium.';
          emit('error',{message});
          console.warn(message,error?.name);
        }
      } finally {
        if (browser) await browser.close().catch(()=>{});
        response.end();
      }
    } finally { busy=false; }
  }
  return http.createServer((request,response)=>handle(request,response).catch(()=>{
    if (response.destroyed) return;
    if (!response.headersSent) json(response,500,{error:'The browser runner could not handle the request.'});
    else response.end();
  }));
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const token=process.env.BROWSER_RUNNER_TOKEN;
  const origins=new Set((process.env.BROWSER_TEST_ORIGINS ?? '').split(',').map(value=>value.trim()).filter(Boolean));
  if (!token || token.length<24 || !origins.size || [...origins].some(origin=>{
    try { return new URL(origin).origin!==origin || !origin.startsWith('https://'); }
    catch { return true; }
  })) throw new Error('Configure BROWSER_RUNNER_TOKEN and BROWSER_TEST_ORIGINS with one or more exact HTTPS origins.');
  const {chromium}=await import('playwright');
  const launch=()=>chromium.launch({
    chromiumSandbox:true,timeout:14000,
    args:['--disable-quic','--force-webrtc-ip-handling-policy=disable_non_proxied_udp']
  });
  const port=Number(process.env.PORT ?? 4177);
  createRunner({token,origins,launch}).listen(port,'0.0.0.0',()=>console.log('QA Orchestrator browser runner listening on port '+port));
}
