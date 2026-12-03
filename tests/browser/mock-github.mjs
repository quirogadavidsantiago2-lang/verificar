import assert from 'node:assert/strict';

const prefix = '/repos/quirogadavidsantiago2-lang/verificar';
const existing = {
  DEMO: { lote: 'DEMO', creado: '2026-12-02T00:00:00Z', registros: { AAAA: { n: 'Histórico sintético', d: '***001', c: 'Curso', h: '8', l: 'Tunja', f: '2026-12-02', i: 'Instructor', r: 'Rgi.1001' } } },
  HIST: { lote: 'HIST', creado: '2026-12-02T00:00:00Z', registros: { BBBB: { n: 'Histórico sintético', d: '***005', c: 'Curso', h: '8', l: 'Tunja', f: '2026-12-02', i: 'Instructor', r: 'Rgi.1005' } } },
};
const sha = 'a'.repeat(40);
const b64 = data => Buffer.from(JSON.stringify(data)).toString('base64');
export async function mockGitHub(page, options = {}) {
  const state = { requests: [], writes: [], batches: [], branches: [], collisionFiles: new Map(), main: !!options.autoPublish, pages: !!options.autoPublish, unexpected: [], collisions: options.collisions || 0 };
  const blobSha = id => Buffer.from(id).toString('hex').padEnd(40, '0');
  const listing = () => [...Object.keys(existing), ...(state.main ? state.batches.map(batch => batch.lote) : [])].map(id => ({ name: id + '.json', path: 'data/' + id + '.json', type: 'file', sha: blobSha(id), download_url: 'https://raw.githubusercontent.com/quirogadavidsantiago2-lang/verificar/main/data/' + id + '.json' }));
  const content = value => ({ type: 'file', encoding: 'base64', content: b64(value), sha });
  await page.route('https://api.github.com/**', async route => {
    const req = route.request(), url = new URL(req.url()), path = decodeURIComponent(url.pathname);
    const method = req.method();
    state.requests.push({ method, path });
    let status = 200, json;
    if (path.startsWith(prefix + '/git/ref/heads/certificados/') && method === 'GET') json = {object:{sha:'c'.repeat(40)}};
    else if (path.startsWith(prefix + '/compare/') && method === 'GET') json = {status:'ahead',behind_by:0,files:options.extraChange ? [{filename:'index.html',status:'modified'}] : [{filename:'data/'+state.batches.at(-1).lote+'.json',status:'added'}]};
    else if (path.includes('/check-runs') && method === 'GET') {
      assert.equal(req.headers().authorization, undefined);
      json = {check_runs:options.automaticMerge ? [{name:'validar',head_sha:'c'.repeat(40),app:{slug:'github-actions'},status:'completed',conclusion:options.failedCI?'failure':'success'}] : []};
    }
    else if (path === prefix+'/git/refs/heads/main' && method === 'PATCH') {
      const body=req.postDataJSON(); assert.deepEqual(body,{sha:'c'.repeat(40),force:false});
      state.writes.push({method,path,body});
      if(options.rejectAdvance){status=422;json={message:'non fast forward'};}
      else {state.main=true;state.pages=!options.holdPages;json={object:{sha:body.sha}};}
    }
    else if (path === prefix && method === 'GET') json = { default_branch: 'main', permissions: { push: true } };
    else if (path === prefix + '/git/ref/heads/main' && method === 'GET') json = { ref: 'refs/heads/main', object: { sha, type: 'commit' } };
    else if (path === prefix + '/branches/main' && method === 'GET') json = { name: 'main', commit: { sha } };
    else if (path === prefix + '/git/commits/' + sha && method === 'GET') json = { tree: { sha: 'b'.repeat(40) } };
    else if (/\/git\/trees\//.test(path) && method === 'GET') json = { truncated: false, tree: listing().map(file => ({ path: file.path, type: 'blob', sha: file.sha })) };
    else if (/\/git\/blobs\//.test(path) && method === 'GET') {
      const found = [...Object.values(existing), ...state.batches].find(value => path.endsWith('/' + blobSha(value.lote)));
      if (found) json = content(found); else { status = 404; json = { message: 'Not Found' }; }
    }
    else if (path === prefix + '/contents/data' && method === 'GET') json = listing();
    else if (path === prefix + '/git/refs' && method === 'POST') {
      const body = req.postDataJSON();
      assert.match(body.ref, /^refs\/heads\/(?!main$).+/); assert.equal(body.sha, sha);
      state.branches.push(body.ref.replace('refs/heads/', '')); state.writes.push({ method, path, body });
      status = 201; json = { ref: body.ref, object: { sha } };
    } else if (path.startsWith(prefix + '/contents/data/') && method === 'GET') {
      const id = /\/([A-Z0-9]{4})\.json$/.exec(path)?.[1];
      const onBranch = url.searchParams.get('ref') !== 'main' && url.searchParams.has('ref');
      const published = (state.main || onBranch) ? state.batches.find(batch => batch.lote === id) : null;
      const value = existing[id] || published || (onBranch ? state.collisionFiles.get(id) : null);
      if (value) json = content(value); else { status = 404; json = { message: 'Not Found' }; }
    } else if (path.startsWith(prefix + '/contents/data/') && method === 'PUT') {
      const body = req.postDataJSON(); assert.notEqual(body.branch, 'main'); assert.ok(state.branches.includes(body.branch)); assert.equal(body.sha, undefined);
      const value = JSON.parse(Buffer.from(body.content, 'base64').toString('utf8'));
      assert.equal(path, prefix + '/contents/data/' + value.lote + '.json');
      for (const record of Object.values(value.registros)) assert.match(record.d, /^\*{3}\d{1,3}$/);
      state.writes.push({ method, path, body });
      if (options.failPublish) { status = 403; json = { message: 'Forbidden test fixture' }; }
      else if (state.collisions-- > 0) { state.collisionFiles.set(value.lote, { collision: true }); status = 422; json = { message: 'A file with this name already exists' }; }
      else { state.batches.push(value); status = 201; json = { content: { path: 'data/' + value.lote + '.json', sha }, commit: { sha } }; }
    } else {
      state.unexpected.push({ method, path }); status = 500; json = { message: 'Unexpected mock API request' };
    }
    await route.fulfill({ status, json, headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  await page.route('https://quirogadavidsantiago2-lang.github.io/**', async route => {
    const id = /\/data\/([A-Z0-9]{4})\.json$/.exec(new URL(route.request().url()).pathname)?.[1];
    let value = state.pages ? state.batches.find(batch => batch.lote === id) : null;
    if (value && options.differentPages) value = { ...value, creado: '2020-01-01T00:00:00Z' };
    await route.fulfill(value ? { json: value } : { status: 404, body: 'Not Found' });
  });
  await page.route('https://raw.githubusercontent.com/**', async route => {
    const id = /\/data\/([A-Z0-9]{4})\.json$/.exec(new URL(route.request().url()).pathname)?.[1];
    const value = existing[id] || (state.main ? state.batches.find(batch => batch.lote === id) : null);
    await route.fulfill(value ? { json: value } : { status: 404, body: 'Not Found' });
  });
  return state;
}
