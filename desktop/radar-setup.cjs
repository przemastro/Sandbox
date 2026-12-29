'use strict'

// Run explicitly from this desktop copy. Loading this module has no side effects.
const {spawnSync}=require('node:child_process')
const fs=require('node:fs/promises')
const {constants}=require('node:fs')
const {randomUUID}=require('node:crypto')
const {join}=require('node:path')
const {createRadarStore}=require('./radar-store.cjs')

const name='asqo-radar'
const command=process.execPath
const script=join(__dirname,'radar-mcp.cjs')
const manual=[
  'Open the desktop app and choose Settings → MCP servers → Add server → STDIO.',
  'Name      '+name,
  'Command   '+command,
  'Argument  '+script,
  'Enter the entire path as one argument. Do not enter an API key.',
  'Save the server, select Restart and check /mcp.',
  'https://learn.chatgpt.com/docs/extend/mcp'
].join('\n')
const restart='Restart ASQO Hub in Connected mode. Enable AI Radar. An explicit run may use the paid model selected in the Hub.'
const marker=JSON.stringify({directory:__dirname})

class SetupError extends Error{}
const stop=message=>{throw new SetupError(message)}

async function installed(path){
  let handle
  try{
    handle=await fs.open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK)
  }catch(error){
    if(error.code==='ENOENT')return false
    stop('Cannot safely read bridge.json. Check the AI Radar folder.')
  }
  try{
    const stat=await handle.stat()
    if(!stat.isFile()||stat.uid!==process.getuid()||stat.nlink!==1||
       (stat.mode&0o7777)!==0o600||stat.size>8192)stop('Unsafe AI Radar marker. Check bridge.json.')
    const bytes=Buffer.alloc(8193)
    const {bytesRead}=await handle.read(bytes,0,bytes.length,0)
    if(bytesRead!==stat.size)stop('The AI Radar marker changed. Check bridge.json.')
    let data
    try{data=JSON.parse(bytes.subarray(0,bytesRead).toString('utf8'))}catch{}
    if(!data||Object.keys(data).length!==1||data.directory!==__dirname)
      stop('The AI Radar marker is invalid or belongs to another copy. Disable that copy before continuing.')
    return true
  }finally{await handle.close()}
}

async function enable(root,path){
  if(await installed(path))return
  const temp=join(root,'.bridge-'+randomUUID())
  const handle=await fs.open(temp,'wx',0o600)
  try{
    await handle.writeFile(marker)
    await handle.sync()
    await handle.close()
    // Publish the completed file without clobbering another concurrent setup.
    await fs.link(temp,path)
  }finally{
    await handle.close().catch(()=>{})
    await fs.unlink(temp)
  }
}

function register(spawn){
  const run=args=>spawn('codex',['mcp',...args],{
    shell:false,encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:15000,maxBuffer:256*1024
  })
  const inspect=()=>{
    const result=run(['get',name,'--json'])
    if(result.error?.code==='ENOENT')
      stop('Codex CLI was not found. To opt in manually, run npm run radar:setup -- --manual first.\n'+manual)
    if(!result.error&&result.status===1&&/^Error: No MCP server named 'asqo-radar' found\.$/m.test(result.stderr))return false
    if(result.error||result.status!==0)stop('Cannot verify the Codex MCP server list. Check the CLI and its configuration.')
    let data
    try{data=JSON.parse(result.stdout)}catch{}
    const target=data?.transport
    if(data?.name!==name||data.enabled!==true||target?.type!=='stdio'||target.command!==command||
       !Array.isArray(target.args)||target.args.length!==1||target.args[0]!==script)
      stop('The asqo-radar entry is disabled, unreadable or points elsewhere. Review it in Settings → MCP servers. It was not replaced.')
    return true
  }
  if(inspect())return
  const added=run(['add',name,'--',command,script])
  if(added.error||added.status!==0||!inspect())
    stop('Could not confirm asqo-radar registration. Check Settings → MCP servers before retrying.')
}

async function setup(args=[],{store=createRadarStore(),spawn=spawnSync}={}){
  if(args.length>1||args.length===1&&!['--manual','--disable'].includes(args[0]))
    stop('Use npm run radar:setup with no arguments, -- --manual or -- --disable.')
  const root=await store.ensure(),path=join(root,'bridge.json')
  const exists=await installed(path)
  if(args[0]==='--disable'){
    if(exists)await fs.unlink(path)
    return 'AI Radar bridge disabled for this copy. Restart the Hub. The latest report and MCP configuration were kept.'
  }
  if(!(await fs.lstat(script)).isFile())stop('The local AI Radar server is missing. Check the desktop installation.')
  const byHand=args[0]==='--manual'
  if(!byHand)register(spawn)
  await enable(root,path)
  return [byHand?'Local bridge enabled. Complete manual registration.\n'+manual:
    'Codex registration verified for asqo-radar. Restart the desktop client and check /mcp.',restart].join('\n')
}

if(require.main===module){
  setup(process.argv.slice(2)).then(message=>console.log(message)).catch(error=>{
    console.error(error instanceof SetupError?error.message:'Setup could not finish. Check the desktop files and permissions on ~/.asqo-radar.')
    process.exitCode=1
  })
}
module.exports={setup}
