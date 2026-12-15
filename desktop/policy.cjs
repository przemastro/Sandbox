const origin='qaapp://desktop';
function resource(raw){
  try{
    const url=new URL(raw);
    if(url.protocol!=='qaapp:'||url.host!=='desktop'||url.username||url.password||url.search)return null;
    return /^\/(?:index\.html|[a-z0-9-]+\.(?:css|js)|icons\/[\w-]+\.(?:png|svg))$/.test(url.pathname)?url.pathname.slice(1):null;
  }catch{return null}
}
module.exports={resource,origin};
