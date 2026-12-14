from pathlib import Path
import shutil
base=Path('android-local/app/src/main/assets')
if base.exists():shutil.rmtree(base)
base.mkdir(parents=True)
for f in Path('dist').iterdir():
 if f.suffix in ['.js','.css','.html','.webmanifest'] and f.name not in ['pwa.js','service-worker.js','background.js']:
  shutil.copy(f,base)
shutil.copytree('dist/icons',base/'icons')
p=base/'index.html'
s=p.read_text().replace('src="pwa.js"','src="native.js"').replace('id="pwa-install"','hidden id="pwa-install"')
s=s[:s.index('      <details class="panel history-extra" id="android-local"')]+s[s.index('      <div class="connection-tabs"'):]
p.write_text(s)
(base/'native.js').write_text("""document.querySelectorAll('a[download]').forEach(a=>a.hidden=true);
const original=HTMLAnchorElement.prototype.click;
HTMLAnchorElement.prototype.click=async function(){
 if(!this.download||!this.href.startsWith('blob:'))return original.call(this);
 try{
  const blob=await (await fetch(this.href)).blob();
  const reader=new FileReader();
  reader.onload=()=>{if(!prompt('qa-save:'+this.download,reader.result.split(',')[1]))alert('Export unavailable or too large')};
  reader.readAsDataURL(blob);
 }catch{alert('Export failed')}
};""")
