const button = document.querySelector('#pwa-install');
const help = document.querySelector('#pwa-install-help');
let installPrompt;

function showHelp() {
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const android = /android/i.test(navigator.userAgent);
  help.hidden = false;
  help.replaceChildren();
  const title = document.createElement('strong');
  title.textContent = ios ? 'Add QA Orchestrator to your Home Screen' : 'Install QA Orchestrator';
  const details = document.createElement('span');
  details.textContent = ios
    ? 'Open this page in Safari, tap Share, then choose “Add to Home Screen”.'
    : android
      ? 'Open this page in Chrome or Edge, outside the ChatGPT in-app browser. Tap the page once and keep it open for about 30 seconds; then choose “Install app” from the browser menu. If you only see “Create shortcut”, open the page in Chrome or Edge.'
      : 'Open this page in Chrome or Edge and choose “Install app” from the browser menu.';
  const close=document.createElement('button');
  close.type='button';
  close.textContent='×';
  close.setAttribute('aria-label','Close installation help');
  close.onclick=()=>{help.hidden=true; button.focus({preventScroll:true});};
  help.onkeydown=event=>{if(event.key==='Escape')close.click();};
  help.append(title,close,details);
  close.focus({preventScroll:true});
}

button?.addEventListener('click',async()=>{
  if (!installPrompt) { showHelp(); return; }
  installPrompt.prompt();
  const choice=await installPrompt.userChoice;
  installPrompt=null;
  if(choice?.outcome==='accepted') button.querySelector('span:last-child').textContent='Installing…';
  else showHelp();
});

window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();
  installPrompt=event;
  if(button) button.title='Install QA Orchestrator on this device';
});
window.addEventListener('appinstalled',()=>{
  installPrompt=null;
  if(button){button.querySelector('span:last-child').textContent='Installed';button.disabled=true;}
  if(help) help.hidden=true;
});

if('serviceWorker' in navigator){
  window.addEventListener('load',()=>navigator.serviceWorker.register('./service-worker.js').catch(()=>{}));
}
