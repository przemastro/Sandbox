import { readFile, readdir, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { join } from 'node:path';

const assets = {};
const types = {'.apk':'application/vnd.android.package-archive','.html':'text/html','.js':'text/javascript','.css':'text/css','.txt':'text/plain','.zip':'application/zip','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png'};
async function addAssets(directory='') {
  for (const entry of await readdir(join('dist',directory),{withFileTypes:true})) {
    if (['.openai','server','plan-model.js','background.js'].includes(entry.name)) continue;
    const path = join(directory,entry.name);
    if (entry.isDirectory()) await addAssets(path);
    else {
      const ext = entry.name.slice(entry.name.lastIndexOf('.'));
      if (types[ext]) assets['/' + path] = [types[ext],await readFile(join('dist',path),['.zip','.png','.apk'].includes(ext)?'base64':'utf8')];
    }
  }
}

await addAssets();
await mkdir('dist/server',{recursive:true});
await mkdir('dist/.openai',{recursive:true});
await writeFile('dist/server/index.js','const assets = ' + JSON.stringify(assets) + ';\n' + await readFile('worker/static.js','utf8'));
await copyFile('.openai/hosting.json','dist/.openai/hosting.json');
