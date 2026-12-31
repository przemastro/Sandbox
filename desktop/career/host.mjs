import {prepare,historyFile,reportFile,save} from './history.mjs'
import {render,combined} from './report.mjs'

// Only fixed host paths and one fixed public page. No caller-supplied URLs or HTML.
export function careerHost(file=historyFile,out=reportFile,get,details=false,bind=null){
  const pending=new Map()
  return async function handle(op,id,signal){
    if(op==='career-read' || op==='career-refresh'){
      if(id!=='career'||pending.size>=4)throw Error('Invalid career request')
      const draft=await prepare(file,op==='career-refresh',signal,get,undefined,details)
      signal.throwIfAborted()
      const ticket=crypto.randomUUID()
      pending.set(ticket,draft)
      setTimeout(()=>pending.delete(ticket),60000).unref()
      // Keep the full history on disk and bound the isolated worker response.
      const data=structuredClone(draft.data)
      const report=bind?.({...draft,ticket})
      return {...(report?{report}:{}),memory:draft.evidence,fresh:draft.fresh,...(draft.market?{market:draft.market}:{}),data,ticket,warning:draft.warning}
    }
    const draft=pending.get(id?.ticket)
    if(op==='career-remember'&&details&&draft?.fresh){
      pending.delete(id.ticket)
      await draft.persist(signal)
      return true
    }
    if(op!=='career-save'||!draft||typeof id.output!=='string'||id.output.length>128000)throw Error('Invalid report')
    pending.delete(id.ticket)
    const output=JSON.parse(id.output,(key,value)=>{
      if(typeof value==='string'&&/[<>&"']/.test(value))throw Error('Unexpected markup')
      return value
    })
    const result=combined(output,draft.data,draft.uniqueBase)
    if(draft.warning)result.notes.unshift(draft.warning)
    const html=render(result)
    signal.throwIfAborted()
    await draft.commit()
    signal.throwIfAborted()
    await save(out,html)
    if(result.weekly)await draft.rememberWeekly(result.weekly.predictions,signal)
    return [...(result.weekly?.notes??[]),...result.notes].join('\n')+'\n~/.asqo/career/Career-QA-IT.html'
  }
}
