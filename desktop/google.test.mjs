import test from 'node:test'
import assert from 'node:assert/strict'
import {deliver,mime,install} from './google-host.cjs'
import {googleInput} from './ui/google.js'
import {createHandler} from './radar-mcp.cjs'
import {sourceSelection,binding} from './ui/source-gate.js'
const account={email:'sender@gmail.com',authorization:'Bearer mock',until:Date.now()+60000}
const draft={to:'test@example.org',subject:'Wiadomość ąę',body:'Cześć!\nDruga linia.'}
test('cancel, expired authorization and invalid recipients never send',async()=>{
 assert.equal(await deliver(account,draft,()=>false,assert.fail),'cancelled')
 assert.equal(await deliver({...account,until:0},draft,()=>true,assert.fail),'expired')
 for(const d of [{...draft,to:'test@example.org\nBcc:a@b.co'},{...draft,subject:'\nBcc:x'}, {...draft,body:' '}]){
  assert.throws(()=>mime(d,account.email))
  assert.ok(googleInput('gmail-draft',d).missing)
 }
})
test('reviewed recipient and UTF-8 body reach Gmail once, ambiguous errors never retry',async()=>{
 let calls=0
 const confirm=detail=>detail.includes(account.email)&&detail.includes(draft.to)&&detail.includes(draft.subject)&&detail.includes(draft.body)
 const result=await deliver(account,draft,confirm,async(url,params)=>{
  calls++
  assert.equal(url,'https://gmail.googleapis.com/gmail/v1/users/me/messages/send')
  const mail=Buffer.from(JSON.parse(params.body).raw,'base64url').toString()
  assert.match(mail,/To: test@example.org\r\n/)
  assert.equal(Buffer.from(mail.split('\r\n\r\n')[1],'base64').toString(),'Cześć!\r\nDruga linia.')
  return {id:'mock'}
 })
 assert.equal(result,'sent')
 assert.equal(await deliver(account,draft,confirm,async()=>{calls++;throw Error()}),'unknown')
 assert.equal(calls,2)
})
test('host rejects subframes and disconnected sends',async()=>{
 let handle
 const frame={url:'qaapp://desktop/index.html'},sender={mainFrame:frame}
 install({ipcMain:{handle:(_,fn)=>handle=fn},resource:()=> 'index.html',connected:true,windowRef:()=>({webContents:sender})})
 assert.equal(await handle({sender,senderFrame:{}},'send',draft),'blocked')
 assert.equal(await handle({sender,senderFrame:frame},'send',draft),'expired')
})
test('MCP stages only approved shapes and rejects an attempt to send',async()=>{
 const calls=[]
 const handle=createHandler(async(op,arg)=>{calls.push(arg);return {status:'unavailable'}})
 const invoke=(request,googleDraft)=>handle({jsonrpc:'2.0',id:1,method:'tools/call',params:{
  _meta:{'io.modelcontextprotocol/protocolVersion':'2026-07-28','io.modelcontextprotocol/clientCapabilities':{}},
  name:'request_assistant',arguments:{request,googleDraft,shareResult:true}}})
 await invoke('gmail-draft',{...draft,send:true})
 await invoke('summary',draft)
 await invoke('gmail-draft',draft)
 await invoke('google-chat-draft',{body:draft.body})
 assert.equal(calls.length,2)
 assert.deepEqual(calls[0].googleDraft,draft)
 for(const {profile,skill} of calls){
  assert.equal(profile,'google')
  assert.equal(binding(profile,skill).revision,sourceSelection('przemastro/asqo-google-skills','','skills').ref)
 }
})
test('Chat copies plain text and opens only the Google Chat homepage',async()=>{
 let handle
 const frame={url:'qaapp://desktop/index.html'},sender={mainFrame:frame},seen=[]
 install({ipcMain:{handle:(_,fn)=>handle=fn},resource:()=> 'index.html',connected:true,windowRef:()=>({webContents:sender}),
  clipboard:{writeText:s=>seen.push(s)},shell:{openExternal:url=>seen.push(url)}})
 assert.equal(await handle({sender,senderFrame:frame},'chat',{body:'Cześć',url:'https://example.org'}),'opened')
 assert.deepEqual(seen,['Cześć','https://chat.google.com/'])
})
import {login} from './google-host.cjs'
import {createHash} from 'node:crypto'
test('desktop sign-in rejects wrong state, verifies PKCE and keeps the token in the host',async()=>{
 let challenge
 const config={installed:{client_id:'test.apps.googleusercontent.com',client_secret:'mock'}}
 const session=await login(config,async raw=>{
  const url=new URL(raw),params=url.searchParams
  assert.equal(url.origin,'https://accounts.google.com')
  challenge=params.get('code_challenge')
  const callback=new URL(params.get('redirect_uri'))
  assert.equal(callback.hostname,'127.0.0.1')
  callback.searchParams.set('code','synthetic')
  assert.equal((await fetch(callback)).status,400)
  callback.searchParams.set('state',params.get('state'))
  assert.equal((await fetch(callback)).status,200)
 },async(url,params)=>{
  if(url.endsWith('/token')){
   assert.equal(createHash('sha256').update(params.body.get('code_verifier')).digest('base64url'),challenge)
   return {access_token:'mock',scope:'https://www.googleapis.com/auth/gmail.send',expires_in:3600}
  }
  assert.equal(params.headers.authorization,'Bearer mock')
  return {email:'sender@gmail.com',email_verified:true}
 })
 assert.equal(session.email,account.email)
})
