import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { createProductionCatalog } from '../src/catalog-production.mjs';
import { createCollection, linkWork } from '../src/collector.mjs';
import { createExtensionToken, extensionTokenValid } from '../src/extension-pairing.mjs';
import { createLocalAppServer } from '../src/local-app.mjs';
import { DEFAULT_EXTENSION_ID, validateBookflipRequest } from '../src/tailscale-access.mjs';
import { actionBody, tokenShape } from '../extension/shared.mjs';

const ISBN = '9788373196032';
const EXTENSION = 'chrome-extension://' + DEFAULT_EXTENSION_ID;
const scope = {};
runInNewContext(
  readFileSync(new URL('../extension/collection.js', import.meta.url), 'utf8'),
  scope,
);
const { actions, actionResult } = scope.bookflipCollection;

/** "Mort": a Polish edition, offer 100 matched to it, one missing volume in one collection. */
function fixture({ language = null } = {}) {
  const catalog = createProductionCatalog({ databasePath: ':memory:' });
  const repository = catalog.repository;
  repository.createWork({ id: 'mort', title: 'Mort', authors: ['Pratchett, Terry'] });
  const edition = repository.createEditionForISBN({
    workId: 'mort',
    isbn: ISBN,
    title: 'Mort',
    publisher: 'Prószyński',
  });
  repository.upsertOffer({
    id: 'Vinted:100',
    source: 'Vinted',
    normalizedUrl: 'https://www.vinted.pl/items/100-mort',
    originalTitle: 'Mort',
    currentPrice: 1500,
    currency: 'PLN',
    availability: 'available',
  });
  repository.assignOfferToEdition('Vinted:100', edition.id, {
    id: 'match-100',
    method: 'manual',
    status: 'active',
  });
  // Listing 101 has no match: only its title could suggest the book.
  repository.upsertOffer({
    id: 'Vinted:101',
    source: 'Vinted',
    normalizedUrl: 'https://www.vinted.pl/items/101-mort',
    originalTitle: 'Mort',
    currentPrice: 1200,
    currency: 'PLN',
    availability: 'available',
  });
  const made = createCollection(repository, {
    name: 'Świat Dysku',
    text: '1. Kolor magii\n2. Mort',
  });
  const volume = repository.database
    .prepare('SELECT id FROM collector_volumes WHERE series_id=? AND number=2')
    .get(made.id);
  linkWork(repository, volume.id, { workId: 'mort' });
  if (language) repository.database.prepare('UPDATE editions SET language=?').run(language);
  return { catalog, repository, volumeId: String(volume.id) };
}

async function withServer(options, run) {
  const world = fixture(options);
  const server = createLocalAppServer({ catalogProvider: () => world.catalog });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    await run(`http://127.0.0.1:${server.address().port}`, world);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    world.catalog.close?.();
  }
}

const post = (base, path, body, headers = {}) =>
  fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: EXTENSION, ...headers },
    body: JSON.stringify(body),
  });
const act = (base, token, body) =>
  post(
    base,
    '/api/extension/action',
    { id: '100', title: 'Mort', isbnText: '', ...body },
    token ? { 'X-BookFlip-Token': token } : {},
  );
const copies = (repository) =>
  Number(repository.database.prepare('SELECT count(*) AS n FROM collector_copies').get().n);
const limit = (repository, volumeId) =>
  repository.database
    .prepare('SELECT max_price AS m FROM collector_volumes WHERE id=?')
    .get(volumeId).m;

test('the token is stored only as a hash, a new token invalidates the old one', () => {
  const { catalog, repository } = fixture();
  try {
    const first = createExtensionToken(repository);
    assert.ok(tokenShape(first));
    assert.equal(first.length, 43);
    assert.equal(extensionTokenValid(repository, first), true);
    const stored = repository.database
      .prepare("SELECT value_json AS v FROM app_preferences WHERE key='extension_pairing'")
      .get().v;
    assert.ok(!stored.includes(first));
    assert.match(stored, /"sha256":"[0-9a-f]{64}"/);
    const second = createExtensionToken(repository);
    assert.notEqual(first, second);
    assert.equal(extensionTokenValid(repository, first), false);
    assert.equal(extensionTokenValid(repository, second), true);
    for (const bad of ['', 'x', null, undefined, 42, 'a'.repeat(201)])
      assert.equal(extensionTokenValid(repository, bad), false);
  } finally {
    catalog.close?.();
  }
});

test('writes from the extension: no token, wrong token, off-list route and foreign origin are 403', async () => {
  await withServer({}, async (base, { repository, volumeId }) => {
    const token = createExtensionToken(repository);
    let response = await act(base, null, { action: 'ordered' });
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error, 'EXTENSION_TOKEN_REQUIRED');
    response = await act(base, 'x'.repeat(43), { action: 'ordered' });
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error, 'EXTENSION_TOKEN_INVALID');
    // A good token opens nothing but the listed route.
    response = await post(
      base,
      '/api/collector/ordered',
      { volumeIds: [volumeId] },
      { 'X-BookFlip-Token': token },
    );
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error, 'INVALID_ORIGIN');
    response = await fetch(base + '/api/collector/volumes/' + volumeId, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Origin: EXTENSION, 'X-BookFlip-Token': token },
      body: JSON.stringify({ skipped: true }),
    });
    assert.equal(response.status, 403);
    response = await post(base, '/api/extension/action/', {}, { 'X-BookFlip-Token': token });
    assert.equal(response.status, 403);
    // A good token with another extension's or a web page's origin.
    for (const origin of [
      'chrome-extension://' + 'b'.repeat(32),
      'https://example.com',
      'http://127.0.0.1:1',
    ]) {
      response = await post(
        base,
        '/api/extension/action',
        { id: '100', title: 'Mort', isbnText: '', action: 'ordered' },
        { Origin: origin, 'X-BookFlip-Token': token },
      );
      assert.equal(response.status, 403, origin);
      assert.equal((await response.json()).error, 'INVALID_ORIGIN', origin);
    }
    assert.equal(copies(repository), 0, 'nothing was written');
    // Reads stay open without a token.
    response = await fetch(base + '/api/extension/collection?id=100&title=Mort', {
      headers: { Origin: EXTENSION },
    });
    assert.equal(response.status, 200);
    // After a new token the old one is refused.
    createExtensionToken(repository);
    response = await act(base, token, { action: 'ordered' });
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error, 'EXTENSION_TOKEN_INVALID');
  });
});

test('validateBookflipRequest: token header, loopback, JSON and the exact route', () => {
  const request = (over = {}, headers = {}) => ({
    method: 'POST',
    url: '/api/extension/action',
    headers: {
      host: '127.0.0.1:4317',
      origin: EXTENSION,
      'content-type': 'application/json',
      'x-bookflip-token': 'good-token-good-token-good',
      ...headers,
    },
    socket: { localPort: 4317, remoteAddress: '127.0.0.1' },
    ...over,
  });
  const verify = (token) => token === 'good-token-good-token-good';
  assert.equal(validateBookflipRequest(request(), null, verify), null);
  assert.equal(validateBookflipRequest(request(), null, null).error, 'EXTENSION_TOKEN_INVALID');
  assert.equal(
    validateBookflipRequest(request({}, { 'x-bookflip-token': '' }), null, verify).error,
    'EXTENSION_TOKEN_REQUIRED',
  );
  assert.equal(
    validateBookflipRequest(request({}, { 'content-type': 'text/plain' }), null, verify).status,
    415,
  );
  assert.equal(
    validateBookflipRequest(
      request({ socket: { localPort: 4317, remoteAddress: '192.168.1.5' } }),
      null,
      verify,
    ).error,
    'INVALID_ORIGIN',
  );
  assert.equal(
    validateBookflipRequest(request({ method: 'PUT' }), null, verify).error,
    'INVALID_ORIGIN',
  );
  assert.equal(
    validateBookflipRequest(request({ url: '/api/extension/action?x=1' }), null, verify),
    null,
    'a query string does not change the route',
  );
});

test('quick actions are idempotent: two clicks, one write', async () => {
  await withServer({}, async (base, { repository, volumeId }) => {
    const token = createExtensionToken(repository);
    // „Kupuję do” from the visible price; the second click finds nothing to change.
    let answer = await (await act(base, token, { action: 'limit', price: 1500 })).json();
    assert.deepEqual(answer, {
      action: 'limit',
      changed: 1,
      price: 1500,
      status: 'done',
      volumes: [{ number: 2, collection: 'Świat Dysku' }],
    });
    assert.equal(limit(repository, volumeId), 1500);
    answer = await (await act(base, token, { action: 'limit', price: 1500 })).json();
    assert.equal(answer.status, 'nothing');
    // A limit the owner set is never overwritten.
    answer = await (await act(base, token, { action: 'limit', price: 900 })).json();
    assert.equal(answer.status, 'nothing');
    assert.equal(limit(repository, volumeId), 1500);
    // „Kupione — w drodze”: one copy, however many clicks.
    const both = await Promise.all([
      act(base, token, { action: 'ordered' }),
      act(base, token, { action: 'ordered' }),
    ]);
    assert.deepEqual(
      both.map((r) => r.status),
      [200, 200],
    );
    answer = await (await act(base, token, { action: 'ordered' })).json();
    assert.equal(answer.status, 'nothing');
    assert.equal(copies(repository), 1);
    const copy = repository.database.prepare('SELECT status FROM collector_copies').get();
    assert.equal(copy.status, 'ordered');
    // Bad input is refused, nothing is written.
    for (const body of [
      { action: 'delete' },
      { action: 'limit', price: 0 },
      { action: 'limit', price: 1.5 },
      { action: 'limit', price: 1000000 },
      { action: 'limit' },
    ]) {
      const response = await act(base, token, body);
      assert.equal(response.status, 400, JSON.stringify(body));
    }
    assert.equal(copies(repository), 1);
  });
});

test('no write without a certain match: title suggestion, foreign edition, unknown listing', async () => {
  await withServer({}, async (base, { repository }) => {
    const token = createExtensionToken(repository);
    const send = (body) =>
      post(
        base,
        '/api/extension/action',
        { action: 'ordered', ...body },
        { 'X-BookFlip-Token': token },
      );
    // Listing 101 has no match and no ISBN: at best a title suggestion.
    assert.equal((await send({ id: '101', title: 'Mort', isbnText: '' })).status, 409);
    assert.equal(
      (await send({ id: '999', title: 'Zupełnie coś innego', isbnText: '' })).status,
      409,
    );
    assert.equal(copies(repository), 0);
    // An ISBN with a valid checksum in the description is certain.
    assert.equal((await send({ id: '999', title: 'Mort', isbnText: 'ISBN ' + ISBN })).status, 200);
    assert.equal(copies(repository), 1);
  });
  await withServer({ language: 'en' }, async (base, { repository }) => {
    const token = createExtensionToken(repository);
    const response = await act(base, token, { action: 'ordered' });
    assert.equal(response.status, 409);
    assert.equal(copies(repository), 0);
  });
});

test('panel logic: buttons only for a certain missing volume, a hint without pairing', () => {
  const missing = { state: 'missing', maxPrice: null };
  const data = (over = {}) => ({
    status: 'ok',
    suggestion: false,
    foreign: null,
    volumes: [missing],
    ...over,
  });
  const names = (list) => [...list.map((item) => item.action)];
  assert.deepEqual(
    [...actions(data(), 1500, false).map((item) => item.hint)],
    ['Sparuj wtyczkę: npm run extension-token, wklej w opcjach'],
  );
  assert.deepEqual(names(actions(data(), 1500, true)), ['limit', 'ordered']);
  assert.deepEqual(names(actions(data(), null, true)), ['ordered']);
  assert.deepEqual(
    names(actions(data({ volumes: [{ state: 'missing', maxPrice: 900 }] }), 1500, true)),
    ['ordered'],
  );
  assert.equal(actions(data({ suggestion: true }), 1500, true).length, 0);
  assert.equal(actions(data({ foreign: 'angielski' }), 1500, true).length, 0);
  assert.equal(actions(data({ volumes: [{ state: 'owned' }] }), 1500, true).length, 0);
  assert.equal(actions({ status: 'none' }, 1500, true).length, 0);
  assert.equal(
    actionResult({
      status: 'done',
      changed: 1,
      volumes: [{ number: 2, collection: 'Świat Dysku' }],
    }),
    'Zapisano: tom 2 z «Świat Dysku»',
  );
  // An unmarked lot (several books): no „Kupuję do” button, only „w drodze”.
  assert.deepEqual(names(actions(data({ works: 2 }), 1500, true)), ['ordered']);
  const twice = [
    { state: 'missing', maxPrice: null, collection: 'A' },
    { state: 'missing', maxPrice: null, collection: 'A' },
  ];
  assert.deepEqual(names(actions(data({ volumes: twice }), 1500, true)), ['ordered']);
  assert.match(actionResult({ status: 'nothing', changed: 0 }), /już zapisane/);
  assert.equal(actionResult(null), 'Nie zapisano.');
});

test('the worker builds the action body only for the listing it is on', () => {
  const page = 'https://www.vinted.pl/items/100-mort';
  const message = {
    type: 'bookflip:action',
    id: '100',
    action: 'limit',
    price: 1500,
    title: 'Mort',
    isbnText: '',
  };
  assert.deepEqual(actionBody(message, page), {
    action: 'limit',
    id: '100',
    title: 'Mort',
    isbnText: '',
    price: 1500,
  });
  assert.deepEqual(actionBody({ ...message, action: 'ordered', price: undefined }, page), {
    action: 'ordered',
    id: '100',
    title: 'Mort',
    isbnText: '',
  });
  assert.equal(actionBody(message, 'https://www.vinted.pl/items/200-x'), null);
  assert.equal(actionBody(message, 'https://evil.example/items/100-x'), null);
  assert.equal(actionBody({ ...message, price: '15' }, page), null);
  assert.equal(actionBody({ ...message, action: 'skip' }, page), null);
  assert.equal(actionBody({ ...message, title: 'x'.repeat(251) }, page), null);
});

test('only the worker reads the token; the options page only writes it', () => {
  const read = (name) => readFileSync(new URL('../extension/' + name, import.meta.url), 'utf8');
  for (const name of ['content.js', 'cards.js', 'popup.js', 'collection.js', 'card-state.js'])
    assert.doesNotMatch(read(name), /storage\.local|bookflipToken|X-BookFlip-Token/, name);
  assert.match(read('background.js'), /X-BookFlip-Token/);
  assert.match(read('background.js'), /TRUSTED_CONTEXTS/);
  // The options page reads only its own notification switches (PREFS_KEY), never the token.
  assert.doesNotMatch(read('options.js'), /storage\.local\.get\((?!PREFS_KEY\))|X-BookFlip-Token/);
  const manifest = JSON.parse(read('manifest.json'));
  assert.equal(manifest.options_ui.page, 'options.html');
  assert.deepEqual(manifest.permissions, ['storage', 'alarms', 'notifications']);
  assert.equal(manifest.version, '0.13.0');
});

test('npm run extension-token pairs the database it is pointed at, a rerun replaces the token', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { pairExtension } = await import('../scripts/extension-token.mjs');
  const { SqliteCatalogRepository } = await import('../src/sqlite-catalog-repository.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'bookflip-token-'));
  const path = join(dir, 'catalog.sqlite');
  try {
    const first = pairExtension(path);
    const second = pairExtension(path);
    const repository = new SqliteCatalogRepository(path);
    try {
      assert.equal(extensionTokenValid(repository, first), false);
      assert.equal(extensionTokenValid(repository, second), true);
    } finally {
      repository.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a limit is never written for an omnibus; app origin writes like other app routes', async () => {
  await withServer({}, async (base, { repository, volumeId }) => {
    const token = createExtensionToken(repository);
    // An omnibus: the same book also fills volume 1 of the collection.
    const first = repository.database
      .prepare(
        'SELECT id FROM collector_volumes WHERE number=1 AND series_id=(SELECT series_id FROM collector_volumes WHERE id=?)',
      )
      .get(volumeId);
    // (an automatic match can link one book to two volumes; a manual link would move it)
    repository.database
      .prepare(
        "INSERT INTO collector_volume_works(volume_id, work_id, match_by, created_at) VALUES (?, 'mort', 'isbn', ?)",
      )
      .run(first.id, new Date().toISOString());
    let response = await act(base, token, { action: 'limit', price: 1500 });
    assert.equal(response.status, 409);
    assert.equal((await response.json()).error, 'MULTIPLE_WORKS');
    assert.equal(limit(repository, volumeId), null);
    assert.equal(limit(repository, String(first.id)), null);
    // The app's own origin needs no token (as for every write of the app); the token protects against
    // a foreign copy of the extension that shares the public key, not against the app itself.
    response = await post(
      base,
      '/api/extension/action',
      { id: '100', title: 'Mort', isbnText: '', action: 'ordered' },
      { Origin: base },
    );
    assert.equal(response.status, 200);
  });
});

test('the options page touches the token only to write or remove it', () => {
  const code = readFileSync(new URL('../extension/options.js', import.meta.url), 'utf8');
  const uses = code.match(/.*\bTOKEN_KEY\b.*/g) ?? [];
  const allowed = uses.filter((line) =>
    /storage\.local\.(?:set|remove)\(|import .*TOKEN_KEY/.test(line),
  );
  assert.deepEqual(uses, allowed, 'TOKEN_KEY only in import, set and remove');
  assert.doesNotMatch(code, /storage\.local\.get\((?!PREFS_KEY\))/);
});
