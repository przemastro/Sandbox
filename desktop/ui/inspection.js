export async function inspectSelected(bridge,target,signal){
 if(!target||!bridge.connected()||bridge.target.value!==target)throw Error('Select and connect the target application.');
 if(bridge.report()?.status==='running')throw Error('An exploration is already running.');
 signal.throwIfAborted();
 const previous=bridge.report()?.runId;
 await bridge.start();
 const id=bridge.report()?.runId;
 if(!id||id===previous)throw Error(bridge.feedback.textContent||'Exploration did not start.');
 const deadline=Date.now()+105000;
 try{
  while(Date.now()<deadline){
   signal.throwIfAborted();
   if(bridge.target.value!==target)throw Error('Selected target changed.');
   const {report}=await bridge.command('exploration-result',{runId:id});
   if(report&&report.runId===id&&report.packageName===target&&report.status!=='running'){
    if(report.status!=='completed')throw Error(report.error||'Exploration stopped.');
    return report;
   }
   await new Promise(resolve=>setTimeout(resolve,900));
  }
  throw Error('Exploration timed out.');
 }catch(e){if(bridge.report()?.runId===id&&bridge.report()?.status==='running')await bridge.stop();throw e}
}
