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
      for (const item of [...catalog.skills, ...catalog.workflows]) {
        if (!tree.has(item.path)) throw new Error(`Catalog entry ${item.id} points to a missing file: ${item.path}`);
        const file = await getFile(owner, repo, commitSha, item.path, signal);
        resources.push({ ...file, kind: catalog.skills.includes(item) ? 'skill' : 'workflow', id: item.id, version: item.version });
      }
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
    clearTimeout(timeout);
  }
}
