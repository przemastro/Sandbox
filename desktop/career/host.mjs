import {prepare,historyFile,reportFile,save} from './history.mjs'
import {render} from './report.mjs'

// Only fixed host paths and two fixed public pages. No caller-supplied URLs or HTML.
export function careerHost(file=historyFile,out=reportFile,get){
  const pending=new Map()
  return async function handle(op,id,signal){
    if(op==='career-read' || op==='career-refresh'){
      if(id!=='career'||pending.size>=4)throw Error('Invalid career request')
      const draft=await prepare(file,op==='career-refresh',signal,get)
      signal.throwIfAborted()
      const ticket=crypto.randomUUID()
      pending.set(ticket,draft)
      setTimeout(()=>pending.delete(ticket),60000).unref()
      // Keep the full history on disk and bound the isolated worker response.
      const data={...draft.data,samples:draft.data.samples.slice(-380)}
      return {data,ticket,warning:draft.warning}
    }
    const draft=pending.get(id?.ticket)
    if(op!=='career-save'||!draft||typeof id.output!=='string'||id.output.length>128000)throw Error('Invalid report')
    pending.delete(id.ticket)
    const result=JSON.parse(id.output,(key,value)=>{
      if(typeof value==='string'&&/[<>&"']/.test(value))throw Error('Unexpected markup')
      return value
    })
    if(result.rows.at(-1).date!==draft.data.samples.at(-1).date)throw Error('Wrong report date')
    if(draft.warning)result.notes.unshift(draft.warning)
    const html=render(result)
    signal.throwIfAborted()
    await draft.commit()
    signal.throwIfAborted()
    await save(out,html)
    return result.notes.join('\n')+'\n~/.asqo/career/Career-QA-IT.html'
  }
}
