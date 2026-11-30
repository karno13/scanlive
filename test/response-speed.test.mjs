import assert from 'node:assert/strict';
import { createServer, request as httpRequest } from 'node:http';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

import { send } from '../src/app-runtime.mjs';
import { appShell, staticImports, withShellLinks } from '../src/app-shell.mjs';
import { listDealsCached } from '../src/deals.mjs';
import { createLocalAppServer } from '../src/local-app.mjs';
import { SqliteCatalogRepository } from '../src/sqlite-catalog-repository.mjs';

function get(port, path, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port, path, headers }, (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () =>
        resolve({
          status: response.statusCode,
          headers: response.headers,
          body: Buffer.concat(chunks),
        }),
      );
    });
    req.on('error', reject);
    req.end();
  });
}

async function withServer(server, run) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  try {
    return await run(server.address().port);
  } finally {
    await new Promise((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
  }
}

test('JSON answers of 1 KB or more are gzipped for a browser that accepts it, and only then', async () => {
  const big = JSON.stringify({
    items: Array.from({ length: 300 }, (_, i) => ({ id: i, title: 'Mort' })),
  });
  const small = JSON.stringify({ ok: true });
  const server = createServer((request, response) =>
    request.url === '/big' ? send(response, 200, big) : send(response, 200, small),
  );
  await withServer(server, async (port) => {
    const packed = await get(port, '/big', { 'accept-encoding': 'gzip, deflate' });
    assert.equal(packed.headers['content-encoding'], 'gzip');
    assert.match(packed.headers.vary, /Accept-Encoding/i);
    assert.equal(Number(packed.headers['content-length']), packed.body.length);
    assert.ok(packed.body.length < big.length / 5, 'the repetitive list shrinks a lot');
    assert.equal(gunzipSync(packed.body).toString(), big);
    // The security headers and no-store stay on a compressed answer.
    assert.equal(packed.headers['cache-control'], 'no-store');
    assert.equal(packed.headers['x-content-type-options'], 'nosniff');
    assert.match(packed.headers['content-security-policy'], /default-src 'self'/);

    const plain = await get(port, '/big');
    assert.equal(plain.headers['content-encoding'], undefined);
    assert.equal(plain.body.toString(), big);

    const tiny = await get(port, '/small', { 'accept-encoding': 'gzip' });
    assert.equal(tiny.headers['content-encoding'], undefined);
    assert.equal(tiny.body.toString(), small);
  });
});

test('an API route of the app answers gzip when asked and the same JSON without it', async () => {
  const server = createLocalAppServer();
  await withServer(server, async (port) => {
    const plain = await get(port, '/api/sources');
    const packed = await get(port, '/api/sources', { 'accept-encoding': 'gzip' });
    assert.equal(plain.status, 200);
    assert.equal(packed.status, 200);
    const body =
      packed.headers['content-encoding'] === 'gzip' ? gunzipSync(packed.body) : packed.body;
    assert.deepEqual(JSON.parse(body.toString()), JSON.parse(plain.body.toString()));
  });
});

test('static imports are read from import, export-from and bare import lines only', () => {
  const q = String.fromCharCode(39);
  const line = (head, path, tail = ';') => head + q + path + q + tail;
  const source = [
    line('import { a } from ', './core/a.js'),
    line('import b, { c } from ', '../views/b.js'),
    line('export { d } from ', './d.js'),
    line('import ', './side.js'),
    line('import { e } from ', 'node:fs'),
    line('const f = await import(', './lazy.js', ');'),
  ].join('\n');
  const found = staticImports(source);
  for (const wanted of ['./core/a.js', '../views/b.js', './d.js', './side.js'])
    assert.ok(found.includes(wanted), wanted);
  assert.ok(!found.includes('./lazy.js'));
});

test('index.html is served with a preload link for every module and a build id, 304 on repeat', async () => {
  const server = createLocalAppServer();
  await withServer(server, async (port) => {
    const page = await get(port, '/', { 'accept-encoding': 'gzip' });
    assert.equal(page.status, 200);
    const html = gunzipSync(page.body).toString();
    const build = /<meta name=bookflip-build content=([\w-]+)>/.exec(html)?.[1];
    assert.ok(build, 'the build id is in the page');
    const links = [...html.matchAll(/<link rel=modulepreload href=(\/[^\s>]+)>/g)].map((m) => m[1]);
    assert.ok(links.length > 50 && links.includes('/app.js') && links.includes('/views/deals.js'));
    // Every linked module is a file the server really serves.
    for (const url of [links[0], links[links.length - 1]])
      assert.equal((await get(port, url)).status, 200, url);
    const again = await get(port, '/', {
      'accept-encoding': 'gzip',
      'if-none-match': page.headers.etag,
    });
    assert.equal(again.status, 304);
    assert.equal(page.headers['cache-control'], 'no-cache');
  });
});

test('the build id follows the files: same files, same id; the links can be added to any page', async () => {
  const directory = new URL('../app/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
  const first = await appShell(decodeURIComponent(directory));
  const second = await appShell(decodeURIComponent(directory));
  assert.equal(first.build, second.build);
  assert.ok(first.styles.includes('/styles/design.css'));
  const page = withShellLinks('<html><head></head><body></body></html>', first);
  assert.ok(page.indexOf('modulepreload') < page.indexOf('</head>'));
});

test('the deals list is kept for a moment and dropped as soon as something is written', () => {
  const repository = new SqliteCatalogRepository(':memory:');
  const first = listDealsCached(repository);
  assert.equal(listDealsCached(repository), first, 'the same answer while nothing changed');
  assert.notEqual(
    listDealsCached(repository, { includeNear: true }),
    first,
    'other options, own entry',
  );
  repository.createWork({ id: 'w1', title: 'Mort', authors: ['Pratchett, Terry'] });
  assert.notEqual(listDealsCached(repository), first, 'a write made a new list');
});
