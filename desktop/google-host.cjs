const {createServer}=require('node:http')
const {randomBytes,createHash}=require('node:crypto')
const {readFile}=require('node:fs/promises')
const scope='https://www.googleapis.com/auth/gmail.send'
const unsafe=/[\x00-\x08\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]/
function mime({to,subject,body},from){
 if(typeof to!=='string'||to.length>254||!/^[a-z0-9_+-]+(?:\.[a-z0-9_+-]+)*@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(to)||
    typeof subject!=='string'||!subject.trim()||subject.length>120||unsafe.test(subject)||/[\n\t]/.test(subject)||
    typeof body!=='string'||!body.trim()||body.length>4000||unsafe.test(body)||
    typeof from!=='string'||!/^[a-z0-9._+-]+@gmail\.com$/i.test(from))throw Error('Invalid message')
 const b64=text=>Buffer.from(text).toString('base64')
 const title=subject.match(/[\s\S]{1,10}/gu).map(s=> '=?UTF-8?B?'+b64(s)+'?=').join('\r\n ')
 const text=b64(body.replaceAll('\n','\r\n')).match(/.{1,76}/g).join('\r\n')
 return Buffer.from(['From: '+from,'To: '+to,'Subject: '+title,'MIME-Version: 1.0',
  'Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',text].join('\r\n')).toString('base64url')
}
async function request(url,params){
 const response=await fetch(url,{...params,redirect:'error',signal:AbortSignal.timeout(20000)})
 if(!response.ok)throw Error('Google request failed')
 return response.json()
}
async function login(config,open,exchange=request){
 const {client_id,client_secret}=config.installed
 if(!/^[a-z0-9-]+\.apps\.googleusercontent\.com$/.test(client_id)||typeof client_secret!=='string')throw Error()
 const state=randomBytes(32).toString('hex'),verifier=randomBytes(48).toString('base64url')
 const server=createServer()
 let timer
 try{
  await new Promise((ok,fail)=>server.once('error',fail).listen(0,'127.0.0.1',ok))
  const redirect_uri='http://127.0.0.1:'+server.address().port+'/'
  const params=new URLSearchParams({client_id,redirect_uri,response_type:'code',state,scope:'openid email '+scope,
   prompt:'select_account',code_challenge_method:'S256',code_challenge:createHash('sha256').update(verifier).digest('base64url')})
  const code=await new Promise((ok,fail)=>{
   timer=setTimeout(()=>fail(Error()),150000)
   server.on('request',(req,res)=>{
    let url;try{url=new URL(req.url,redirect_uri)}catch{res.writeHead(400).end();return}
    if(req.method!=='GET'||url.href.split('?')[0]!==redirect_uri||req.headers.host!==url.host||url.searchParams.get('state')!==state){
     res.writeHead(400).end();return
    }
    res.writeHead(200,{'Content-Type':'text/plain','Cache-Control':'no-store'}).end('Return to ASQO to check sign-in.')
    const value=url.searchParams.get('code')
    if(value)ok(value);else fail(Error())
   })
   open('https://accounts.google.com/o/oauth2/v2/auth?'+params).catch(fail)
  })
  const token=await exchange('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({
   client_id,client_secret,code,redirect_uri,code_verifier:verifier,grant_type:'authorization_code'})})
  if(!token.access_token||!token.scope?.split(' ').includes(scope)||!(token.expires_in>60))throw Error()
  const authorization='Bearer '+token.access_token
  const user=await exchange('https://openidconnect.googleapis.com/v1/userinfo',{headers:{authorization}})
  if(!user.email_verified||!/^[-a-z0-9._+]+@gmail\.com$/i.test(user.email))throw Error()
  return {authorization,email:user.email,until:Date.now()+(token.expires_in-60)*1000}
 }finally{clearTimeout(timer);server.close();server.closeAllConnections()}
}
async function deliver(account,draft,confirm,send=request){
 const raw=mime(draft,account.email)
 if(!confirm(['From: '+account.email,'To: '+draft.to,'Subject: '+draft.subject,'',draft.body].join('\n')))return 'cancelled'
 if(Date.now()>=account.until)return 'expired'
 try{
  const result=await send('https://gmail.googleapis.com/gmail/v1/users/me/messages/send',{
   method:'POST',headers:{authorization:account.authorization,'Content-Type':'application/json'},body:JSON.stringify({raw})})
  return result?.id?'sent':'unknown'
 }catch{return 'unknown'}
}
function install({ipcMain,dialog,shell,clipboard,resource,connected,windowRef}){
 let account,busy=false,generation=0
 ipcMain.handle('google:personal',async(event,op,draft)=>{
  const win=windowRef(),frame=event.senderFrame
  if(!connected||!frame||event.sender!==win?.webContents||frame!==event.sender.mainFrame||resource(frame.url)!=='index.html')return 'blocked'
  if(op==='disconnect'){generation++;account=null;return 'disconnected'}
  if(busy)return 'busy'
  busy=true
  try{
   if(op==='chat'){
    const text=draft?.body
    if(typeof text!=='string'||!text.trim()||text.length>4000||unsafe.test(text))return 'blocked'
    clipboard.writeText(text)
    await shell.openExternal('https://chat.google.com/')
    return 'opened'
   }
   if(op==='login'){
    const current=++generation
    account=null
    const path=dialog.showOpenDialogSync(win,{title:'Select Google Desktop OAuth client JSON',properties:['openFile'],filters:[{name:'JSON',extensions:['json']}]})?.[0]
    if(!path)return 'cancelled'
    const next=await login(JSON.parse(await readFile(path,'utf8')),url=>shell.openExternal(url))
    if(generation!==current||win!==windowRef()||win.isDestroyed())return 'cancelled'
    account=next
    return {email:account.email}
   }
   if(op==='send'){
    if(!account||Date.now()>=account.until)return 'expired'
    return await deliver(account,draft,detail=>dialog.showMessageBoxSync(win,{
     type:'question',title:'Google Assistant',message:'Send this email now?',detail,
     buttons:['Cancel','Send email'],defaultId:0,cancelId:0})===1)
   }
  }catch{return 'failed'}finally{busy=false}
  return 'blocked'
 })
}
module.exports={install,deliver,mime,login}
