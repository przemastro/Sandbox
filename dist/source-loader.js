const API = 'https://api.github.com';
const MAX_TREE_FILES = 4000;
const MAX_RESOURCE_BYTES = 160_000;
const MAX_SNAPSHOT_BYTES = 200_000;

function parseRepository(source) {
  const url = new URL(source.url);
  if (url.protocol !== 'https:' || url.hostname !== 'github.com' || url.username || url.password) {
    throw new Error('Only public GitHub repositories can be loaded in this runtime.');
  }
  const [owner, repo] = url.pathname.split('/').filter(Boolean);
  if (!owner || !repo) throw new Error('Repository URL must include an owner and repository name.');
  return { owner, repo: repo.replace(/\.git$/i, '') };
}

async function githubJson(path, signal) {
  const response = await fetch(API + path, {
    headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
    redirect: 'error',
    cache: 'no-store'
  });
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 404) throw new Error('The configured repository ref or catalog file was not found.');
    if (response.status === 403 || response.status === 429) throw new Error('GitHub API rate limit reached. Try again later or connect an authenticated source runtime.');
    throw new Error(`GitHub returned HTTP ${response.status} while loading this source.`);
  }
  return response.json();
}

function parseCatalog(text) {
  const entries = { skills: [], workflows: [] };
  let section = '';
  let current = null;
  for (const rawLine of text.split(/\r?\n/)) {
    const top = /^(skills|workflows):\s*$/.exec(rawLine);
    if (top) { section = top[1]; current = null; continue; }
    if (!section) continue;
    const start = /^\s{2}-\s+id:\s*([a-z0-9][a-z0-9-]*)\s*$/.exec(rawLine);
    if (start) { current = { id: start[1] }; entries[section].push(current); continue; }
    if (!current) continue;
    const value = /^\s{4}([a-z_]+):\s*(.*?)\s*$/.exec(rawLine);
    if (value) current[value[1]] = value[2].replace(/^['"]|['"]$/g, '');
  }
  for (const [kind, items] of Object.entries(entries)) {
    const seen = new Set();
    for (const item of items) {
      if (!item.id || !item.version || !item.path || !/^[a-z0-9][a-z0-9-]*$/.test(item.id) ||
          item.path.startsWith('/') || item.path.split('/').includes('..') || seen.has(item.id)) {
        throw new Error(`Invalid ${kind} entry in catalog.yaml.`);
      }
      seen.add(item.id);
    }
  }
  if (!entries.skills.length && !entries.workflows.length) throw new Error('catalog.yaml contains no skill or workflow entries.');
  return entries;
}

function decodeBase64(value) {
  const binary = atob(value.replace(/\s/g, ''));
  const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

async function getFile(owner, repo, commitSha, path, signal) {
  const encoded = path.split('/').map(encodeURIComponent).join('/');
  const result = await githubJson(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encoded}?ref=${encodeURIComponent(commitSha)}`, signal);
  if (!result || result.type !== 'file' || typeof result.content !== 'string' || result.encoding !== 'base64') {
    throw new Error(`Expected a text file at ${path}.`);
  }
  const content = decodeBase64(result.content);
  const size = new TextEncoder().encode(content).byteLength;
  if (size > MAX_RESOURCE_BYTES) throw new Error(`${path} exceeds the ${MAX_RESOURCE_BYTES} byte per-file resource limit.`);
  return { path, sha: result.sha, size, content };
}

// Large catalogs use the same pinned raw origin as the skill registry.
// Validate the Git blob ID against the pinned tree before accepting text.
async function rawFile(owner, repo, commit, file, signal) {
  const {path, sha} = file;
  if (file.size > MAX_RESOURCE_BYTES || !/^[a-f0-9]{40}$/.test(sha)) throw Error('Invalid blob metadata: '+path);
  const suffix=[owner,repo,commit,...path.split('/')].map(encodeURIComponent).join('/');
  const response=await fetch('https://raw.githubusercontent.com/'+suffix,{
    credentials:'omit', redirect:'error', cache:'no-store',
    signal:AbortSignal.any([signal,AbortSignal.timeout(12000)])
  });
  if(!response.ok || !response.body) throw Error('Unavailable pinned file: '+path);
  const reader=response.body.getReader(), chunks=[];
  let size=0;
  while(true){
    const {value,done}=await reader.read();
    if(done)break;
    size+=value.length;
    if(size>MAX_RESOURCE_BYTES){await reader.cancel();throw Error('Oversized file: '+path)}
    chunks.push(value);
  }
  const header=new TextEncoder().encode('blob '+size+'\0');
  const bytes=new Uint8Array(header.length+size);
  bytes.set(header);
  let offset=header.length;
  for(const part of chunks){bytes.set(part,offset);offset+=part.length}
  const hash=await crypto.subtle.digest('SHA-1',bytes);
  const actual=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
  if(actual!==sha)throw Error('Git blob mismatch: '+path);
  return {path,sha,size,content:new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(header.length))};
}

export async function loadRepositoryResources(source) {
  const { owner, repo } = parseRepository(source);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45_000);
  const { signal } = controller;
  try {
    const commit = await githubJson(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits/${encodeURIComponent(source.ref)}`, signal);
    const commitSha = commit?.sha;
    const treeSha = commit?.commit?.tree?.sha;
    if (!/^[a-f0-9]{40}$/i.test(commitSha || '') || !/^[a-f0-9]{40}$/i.test(treeSha || '')) throw new Error('GitHub returned an invalid commit or tree reference.');
    const treeResult = await githubJson(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${treeSha}?recursive=1`, signal);
    if (treeResult.truncated || !Array.isArray(treeResult.tree) || treeResult.tree.length > MAX_TREE_FILES) throw new Error('Repository tree is too large to load safely.');
    const tree = new Map(treeResult.tree.filter(item => item.type === 'blob').map(item => [item.path, item]));
    const sourceKind = source.kind || 'skills';
    let catalog = { skills: [], workflows: [] };
    let resources = [];
    let catalogVersion = null;
    if (sourceKind === 'skills' || sourceKind === 'both') {
      const catalogPath = tree.has('catalog.yaml') ? 'catalog.yaml' : tree.has('catalog.yml') ? 'catalog.yml' : '';
      if (!catalogPath) throw new Error('Skill repository is missing catalog.yaml or catalog.yml.');
      const catalogFile = await getFile(owner, repo, commitSha, catalogPath, signal);
      const versionMatch = /^catalog_version:\s*([^\s#]+)/m.exec(catalogFile.content);
      catalogVersion = versionMatch?.[1] || null;
      catalog = parseCatalog(catalogFile.content);
      resources = [{ ...catalogFile, kind: 'catalog' }];
      const items=[...catalog.skills,...catalog.workflows];
      let bytes=catalogFile.size;
      for(const item of items) {
        if(!tree.has(item.path)) throw Error('Missing catalog file: '+item.path);
      }
      const queue=items.entries();
      async function loadNext(){
        for(const [index,item] of queue) {
          const file=items.length>25
            ? await rawFile(owner,repo,commitSha,tree.get(item.path),signal)
            : await getFile(owner,repo,commitSha,item.path,signal);
          bytes+=file.size;
          if(bytes>MAX_SNAPSHOT_BYTES) throw Error('Source snapshot exceeds the mission limit.');
          resources[index+1]={...file,kind:index<catalog.skills.length?'skill':'workflow',id:item.id,version:item.version};
        }
      }
      await Promise.all(Array.from({length:Math.min(6,items.length)},loadNext));
    }
    if (sourceKind === 'knowledge' || sourceKind === 'both') {
      const knowledgeFiles = [...tree.values()].filter(item => item.type === 'blob' &&
        /^(?:knowledge|lessons|applications)\/.+\.md$/i.test(item.path)).slice(0, 30);
      for (const item of knowledgeFiles) resources.push({ ...(await getFile(owner, repo, commitSha, item.path, signal)), kind: 'knowledge' });
      if (sourceKind === 'knowledge' && !resources.length) throw new Error('Knowledge repository has no Markdown files under knowledge/, lessons/, or applications/.');
    }
    const totalBytes = resources.reduce((sum, item) => sum + item.size, 0);
    if (totalBytes > MAX_SNAPSHOT_BYTES) throw new Error(`Source snapshot exceeds the ${MAX_SNAPSHOT_BYTES} byte mission limit.`);
    return {
      repository: `${owner}/${repo}`,
      ref: source.ref,
      commitSha,
      catalogVersion,
      catalog,
      loadedAt: new Date().toISOString(),
      files: resources,
      totalBytes
    };
  } finally {
    controller.abort();
    clearTimeout(timeout);
  }
}
