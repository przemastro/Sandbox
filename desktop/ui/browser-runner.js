import {authorizeBridge} from './bridge-policy.js';
import {bridgeId} from './bridge-config.js';

export function browserCommand(type, fields={}) {
  if(globalThis.desktopHost){
    if(!desktopHost.connected)return Promise.reject(Error("Use npm run connected for browser previews."));
    return desktopHost.preview(authorizeBridge("browser",type,fields));
  }
  if (!globalThis.chrome?.runtime?.sendMessage) {
    return Promise.reject(new Error('Projects cannot detect the Browser Bridge. Use Browser setup to load it in this Brave, Chrome, or Edge profile, then reload Projects.'));
  }
  return new Promise((resolve,reject)=>{
    const payload=authorizeBridge('browser',type,fields);
    let deadline;
    if (['ping','open','browser-smoke','sync','capture'].includes(type)) {
      deadline=setTimeout(()=>reject(new Error(type==='ping'
        ? 'Browser Bridge did not answer the connection check. Reload the extension and refresh Projects.'
        : type==='open' ? 'Browser Bridge did not confirm the test tab opened. Check your tabs before retrying.'
        : ['sync','capture'].includes(type)?'Browser capture timed out.': 'Browser Smoke did not finish in time. Check its browser tab before retrying.')),type==='browser-smoke' ? 240000 : ['sync','capture'].includes(type)?30000:8000);
    }
    try {
      chrome.runtime.sendMessage(bridgeId,payload,response=>{
        clearTimeout(deadline);
        const error=chrome.runtime.lastError;
        if (error || !response) {
          reject(new Error('The Browser Bridge did not respond. Verify that it is enabled in this browser profile, then reload Projects. See Browser setup for installation steps.'));
        } else if (response.error && (type!=='sync' || !Array.isArray(response.captures))) reject(new Error(response.error));
        else resolve(response);
      });
    } catch (error) {
      clearTimeout(deadline);
      reject(error);
    }
  });
}

export function connectBrowserFrames(id) {
  return globalThis.chrome?.runtime?.connect?.(bridgeId,{name:'preview:'+id});
}

export async function openBrowserVideo(id) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser does not support live video in Projects.');
  const {streamId}=await browserCommand('preview',{id});
  if (!streamId) throw new Error('Browser Bridge could not start the video stream.');
  return navigator.mediaDevices.getUserMedia({
    audio:false,
    video:{mandatory:{chromeMediaSource:'tab',chromeMediaSourceId:streamId}}
  });
}

export function browserDraft(views, transitions) {
  const scenarios=views.slice(0,8).map(view=>{
    const incoming=transitions.find(item=>item.captureId===view.id);
    const from=views.find(item=>item.id===incoming?.fromId);
    return {
      title:from ? 'Verify “'+incoming.via+'” opens '+(view.title || view.path) : 'Verify '+(view.title || view.path)+' opens',
      viewIds:[from?.id,view.id].filter(Boolean),
      steps:from ? ['Open '+from.path,'Repeat the recorded step: '+incoming.via,'Check the resulting view.']
        : ['Open '+view.path,'Check the heading and expected visible controls.'],
      expected:view.headings[0] ? 'The view shows “'+view.headings[0]+'”.' : 'The expected view and controls are visible.',
      requiresWrite:incoming?.actionType==='click'
    };
  });
  return {createdAt:new Date().toISOString(),summary:'Draft from '+views.length+' recorded browser view(s).',
    assumptions:['Review the expected outcome and confirm the test data before replaying a scenario.'],scenarios};
}
