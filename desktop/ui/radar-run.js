// The host reads only public feeds. The reviewed skill runs in the existing isolated worker.
import {sourceAllowed} from './source-gate.js'
import {collectRadar} from './radar-research.js'
import {analyzeRadar} from './radar-astra.js'
import {makeDraft} from './radar.js'
import {guardedRequest} from './safety-stop.js'

export async function runRadar(signal,{read,now,execute,astra=false,paidModel}={}){
  return guardedRequest(signal,async active=>{
    if(!read&&!globalThis.desktopHost?.connected)
      throw Error('Start the Hub with npm run connected to read public sources.')
    function guard(){
      active.throwIfAborted()
      if(globalThis.desktopHost&&!sourceAllowed('intelligence','ai-research-radar'))throw Error('Radar unavailable in Sources')
    }
    guard()
    const report=await collectRadar(active,{read,now})
    const {summary,rows,coverage,hasMarket,format}=report
    guard()
    if(!rows.length&&!hasMarket){
      throw Error('No current data for a report. OpenAI · '+coverage.news+' arXiv · '+coverage.papers+' FRED · '+coverage.market)
    }
    if(!rows.length){
      if(astra||paidModel)throw Error('No current publications for Astra. No OpenAI request was sent.')
      return summary
    }
    const draft=await makeDraft(rows,active,execute)
    // The pinned skill describes manual input. Attribute automatic labels to the feeds.
    guard()
    const sources=draft.split('\n').slice(3).join('\n').trim()
    const digest=format(sources)
    if(!astra&&!paidModel)return digest
    const analysis=await analyzeRadar(report,active,{},paidModel)
    guard()
    return analysis+'\n\nPublic source review\n'+digest
  })
}
