// Asset delivery only. No account data or API endpoints.
export default {
 async fetch(request){
    const url=new URL(request.url);
const aliases = {'/':'/index.html','/downloads/holodeck-browser-bridge.zip':'/downloads/browser-bridge.zip'};
    const path = Object.hasOwn(aliases,url.pathname) ? aliases[url.pathname] : url.pathname;
    if (!Object.hasOwn(assets,path) || !['GET','HEAD'].includes(request.method)) return new Response('Not found',{status:404});
    const [type,body] = assets[path];
    const archive=type==='application/zip'||type==='application/vnd.android.package-archive';
    const binary=archive || type==='image/png';
    const headers={'content-type':binary ? type : type+'; charset=utf-8','x-content-type-options':'nosniff'};
    if (archive) headers['content-disposition']='attachment; filename="'+path.split('/').pop()+'"';
    const result=request.method==='HEAD' ? null : binary ? Uint8Array.from(atob(body),character=>character.charCodeAt(0)) : body;
    return new Response(result,{headers});
  }
};
