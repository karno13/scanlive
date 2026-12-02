import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { createProductionCatalog } from '../src/catalog-production.mjs';
import { createLocalAppServer } from '../src/local-app.mjs';
import { DEFAULT_EXTENSION_ID, validateBookflipRequest } from '../src/tailscale-access.mjs';
import {
  connectionState,
  failureMessage,
  parseObservedAt,
  summarizeOffer,
} from '../extension/shared.mjs';

const ISBN = '9788373196032';

/** One edition with five market offers (three sold) plus the offers the routes are asked about. */
function fixture() {
  const catalog = createProductionCatalog({ databasePath: ':memory:' });
  const repository = catalog.repository;
  repository.createWork({ id: 'w', title: 'Żółty miecz', authors: ['Kowalski, Jan'] });
  const edition = repository.createEditionForISBN({
    workId: 'w',
    isbn: ISBN,
    title: 'Żółty miecz',
    publisher: 'Test',
  });
  const add = (id, price, availability = 'available', title = 'Żółty miecz') => {
    repository.upsertOffer({
      id,
      source: 'Vinted',
      normalizedUrl: 'https://www.vinted.pl/items/' + id.slice(7) + '-x',
      originalTitle: title,
      currentPrice: price,
      currency: 'PLN',
      conditionClass: 'good',
      availability,
    });
    repository.assignOfferToEdition(id, edition.id, {
      id: 'match-' + id,
      method: 'manual',
      status: 'active',
    });
  };
  for (let i = 0; i < 5; i++) add('Vinted:90' + i, 4000 + i * 100, i < 3 ? 'sold' : 'available');
  add('Vinted:100', 1000); // far below the valuation
  add('Vinted:200', 1000, 'sold'); // not available any more
  add('Vinted:300', 1000); // becomes a set
  repository.database
    .prepare(
      "INSERT INTO offer_sets(offer_id, created_at, updated_at) VALUES('Vinted:300','t','t')",
    )
    .run();
  repository.upsertOffer({
    id: 'Vinted:400',
    source: 'Vinted',
    normalizedUrl: 'https://www.vinted.pl/items/400-x',
    originalTitle: 'Bez wyceny',
    currentPrice: 2500,
    currency: 'PLN',
    availability: 'available',
    sellerId: '777',
  });
  return catalog;
}

async function withServer(run) {
  const catalog = fixture();
  const server = createLocalAppServer({ catalogProvider: () => catalog });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    await run(`http://127.0.0.1:${server.address().port}`, catalog);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    catalog.close?.();
  }
}

const get = async (base, path) => {
  const response = await fetch(base + path);
  return { status: response.status, body: await response.json() };
};

test('bad batches get 400 on every extension route', async () => {
  await withServer(async (base) => {
    const twenty = Array.from({ length: 21 }, (_, i) => 100 + i).join(',');
    const bad = [
      '/api/extension/cards',
      '/api/extension/cards?ids=',
      '/api/extension/cards?ids=abc',
      '/api/extension/cards?ids=' + twenty,
      '/api/extension/cards?ids=1&titles=' + encodeURIComponent('{"a":1}'),
      '/api/extension/cards?ids=1&titles=' + encodeURIComponent('[["2","Mort"]]'),
      '/api/extension/cards?ids=1&titles=' +
        encodeURIComponent(JSON.stringify([['1', 'x'.repeat(121)]])),
      '/api/extension/wardrobe',
      '/api/extension/wardrobe?id=abc',
      '/api/extension/wardrobe?id=' + '1'.repeat(21),
      '/api/extension/identify',
      '/api/extension/identify?id=abc',
      '/api/extension/identify?id=1&title=' + 'x'.repeat(251),
      '/api/extension/collection',
      '/api/extension/collection?id=abc',
      '/api/extension/collection?id=1&isbnText=' + 'x'.repeat(181),
    ];
    for (const path of bad) {
      const { status, body } = await get(base, path);
      assert.equal(status, 400, path);
      assert.ok(body.error, path);
    }
    assert.equal((await get(base, '/api/extension/cards?ids=100')).status, 200);
    assert.equal((await get(base, '/api/extension/wardrobe?id=777')).status, 200);
  });
});

test('cards route reports deal, stale, set, unknown and missing offers', async () => {
  await withServer(async (base) => {
    const { body } = await get(base, '/api/extension/cards?ids=100,200,300,400,999');
    const byId = new Map(body.items.map((item) => [item.id, item]));
    assert.deepEqual(
      body.items.map((item) => item.id),
      ['100', '200', '300', '400', '999'],
    );
    const deal = byId.get('100');
    assert.equal(deal.status, 'deal');
    assert.equal(deal.price, 1000);
    assert.ok(deal.estimate >= 2000);
    assert.equal(deal.isSet, false);
    assert.equal(byId.get('200').status, 'stale', 'sold offer is never a deal');
    const set = byId.get('300');
    assert.equal(set.isSet, true);
    assert.equal(set.estimate, null, 'a set is not valued as one book');
    assert.notEqual(set.status, 'deal');
    assert.equal(byId.get('400').status, 'unknown');
    assert.equal(byId.get('999').status, 'missing');
  });
});

test('extension routes only read: no row is added, changed or removed', async () => {
  await withServer(async (base, catalog) => {
    const { database } = catalog.repository;
    const tables = database
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
      .all()
      .map((row) => row.name);
    const counts = () =>
      Object.fromEntries(
        tables.map((name) => [
          name,
          database.prepare(`SELECT count(*) AS n FROM "${name}"`).get().n,
        ]),
      );
    const before = counts();
    const total = database.prepare('SELECT total_changes() AS n').get().n;
    for (const path of [
      '/api/extension/cards?ids=100,200,300,400,999&titles=' +
        encodeURIComponent(JSON.stringify([['999', 'Żółty miecz Jan Kowalski']])),
      '/api/extension/wardrobe?id=777',
      '/api/extension/identify?id=555&title=' +
        encodeURIComponent('Żółty miecz') +
        '&isbnText=' +
        ISBN,
      '/api/extension/collection?id=100&title=' + encodeURIComponent('Żółty miecz'),
    ]) {
      assert.equal((await get(base, path)).status, 200, path);
    }
    assert.deepEqual(counts(), before);
    assert.equal(database.prepare('SELECT total_changes() AS n').get().n, total);
  });
});

test('summarizeOffer turns the ISO last-seen time of the API into milliseconds', async () => {
  const iso = '2026-11-30T12:00:00.000Z';
  assert.equal(parseObservedAt(iso), Date.parse(iso));
  assert.equal(parseObservedAt(1_700_000_000_000), 1_700_000_000_000);
  for (const value of [null, undefined, '', 'wczoraj', 0, NaN, true, {}])
    assert.equal(parseObservedAt(value), null, String(value));
  await withServer(async (base) => {
    const { body } = await get(base, '/api/offers/' + encodeURIComponent('Vinted:100'));
    assert.equal(typeof body.lastSeenAt, 'string');
    const summary = summarizeOffer(body);
    assert.ok(Number.isFinite(summary.lastSeenAt));
    assert.equal(summary.lastSeenAt, Date.parse(body.lastSeenAt));
  });
});

test('the worker names the failure: timeout, unreadable JSON, no connection', () => {
  const timeout = failureMessage(new DOMException('timed out', 'TimeoutError'));
  const json = failureMessage(new SyntaxError('Unexpected token'));
  const offline = failureMessage(new TypeError('fetch failed'));
  assert.match(timeout, /nie odpowiedział/);
  assert.match(json, /JSON/);
  assert.match(offline, /Brak połączenia/);
  assert.equal(new Set([timeout, json, offline]).size, 3);
});

test('the fixed extension ID follows from the manifest key and is paired by default', () => {
  const manifest = JSON.parse(
    readFileSync(new URL('../extension/manifest.json', import.meta.url), 'utf8'),
  );
  assert.equal(manifest.minimum_chrome_version, '103');
  const der = Buffer.from(manifest.key, 'base64');
  const id = [...createHash('sha256').update(der).digest('hex').slice(0, 32)]
    .map((char) => String.fromCharCode(97 + parseInt(char, 16)))
    .join('');
  assert.equal(id, DEFAULT_EXTENSION_ID);

  const previous = process.env.BOOKFLIP_EXTENSION_ID;
  const warn = console.warn;
  const logged = [];
  console.warn = (line) => logged.push(String(line));
  const request = (origin, url = '/api/extension/cards?ids=1') => ({
    method: 'GET',
    url,
    headers: { host: '127.0.0.1:4317', origin },
    socket: { localPort: 4317, remoteAddress: '127.0.0.1' },
  });
  try {
    delete process.env.BOOKFLIP_EXTENSION_ID;
    assert.equal(validateBookflipRequest(request('chrome-extension://' + id)), null);
    const foreign = 'chrome-extension://' + 'b'.repeat(32);
    assert.equal(validateBookflipRequest(request(foreign)).error, 'INVALID_ORIGIN');
    assert.equal(validateBookflipRequest(request(foreign)).error, 'INVALID_ORIGIN');
    assert.equal(logged.length, 1, 'a refused extension is logged once per process');
    assert.match(logged[0], new RegExp('BOOKFLIP_EXTENSION_ID=' + 'b'.repeat(32)));
    // The paired ID is still limited to its read-only routes.
    assert.equal(
      validateBookflipRequest(request('chrome-extension://' + id, '/api/stock')).error,
      'INVALID_ORIGIN',
    );
    assert.equal(logged.length, 1, 'a paired extension on a wrong route is not a pairing problem');
    // A variable replaces the default; a non-ID value pairs nothing.
    process.env.BOOKFLIP_EXTENSION_ID = 'c'.repeat(32);
    assert.equal(
      validateBookflipRequest(request('chrome-extension://' + id)).error,
      'INVALID_ORIGIN',
    );
    assert.equal(validateBookflipRequest(request('chrome-extension://' + 'c'.repeat(32))), null);
    process.env.BOOKFLIP_EXTENSION_ID = 'off';
    assert.equal(
      validateBookflipRequest(request('chrome-extension://' + id)).error,
      'INVALID_ORIGIN',
    );
  } finally {
    console.warn = warn;
    if (previous == null) delete process.env.BOOKFLIP_EXTENSION_ID;
    else process.env.BOOKFLIP_EXTENSION_ID = previous;
  }
});

test('extension code builds no HTML, runs no eval and calls fetch only in the worker', () => {
  const dir = new URL('../extension/', import.meta.url);
  const files = readdirSync(dir).filter((name) => /\.(?:js|mjs)$/.test(name));
  assert.ok(files.includes('background.js') && files.includes('cards.js'));
  for (const name of files) {
    // Comments may mention the forbidden words; strip them before looking.
    const code = readFileSync(new URL(name, dir), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
    assert.doesNotMatch(code, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/, name);
    assert.doesNotMatch(code, /\beval\s*\(|new Function\s*\(/, name);
    const usesFetch = /\bfetch\s*\(/.test(code);
    assert.equal(usesFetch, name === 'background.js', `${name}: fetch only in background.js`);
    assert.doesNotMatch(code, /XMLHttpRequest|WebSocket|sendBeacon/, name);
  }
});

const load = (...names) => {
  const scope = {};
  for (const name of names)
    runInNewContext(readFileSync(new URL('../extension/' + name, import.meta.url), 'utf8'), scope);
  return scope;
};

test('selector canary fires only on a list page with offer links and no recognised card', () => {
  const { layoutChanged, MESSAGE } = load('selectors.js', 'page-check.js').bookflipPage;
  const links = { itemLinks: 12, cards: 0 };
  for (const pathname of ['/catalog', '/catalog/2', '/member/5-ala', '/favorites'])
    assert.equal(layoutChanged({ pathname, ...links }), true, pathname);
  assert.equal(layoutChanged({ pathname: '/catalog', itemLinks: 12, cards: 3 }), false);
  assert.equal(
    layoutChanged({ pathname: '/catalog', itemLinks: 0, cards: 0 }),
    false,
    'empty list',
  );
  assert.equal(layoutChanged({ pathname: '/catalog', itemLinks: 1, cards: 0 }), false);
  assert.equal(layoutChanged({ pathname: '/items/123-x', ...links }), false);
  assert.equal(layoutChanged({ pathname: '/', ...links }), false);
  assert.match(MESSAGE, /nie rozpoznaje kart/);
});

test('a manual price is checked before sending, with a concrete reason', () => {
  const { priceProblem } = load('purchase.js').bookflipPurchase;
  for (const ok of ['', '  ', '15', '15,5', '15.50', '99999,99'])
    assert.equal(priceProblem(ok), null, ok);
  assert.match(priceProblem('abc'), /format/);
  assert.match(priceProblem('15 zł'), /format/);
  assert.match(priceProblem('1,234'), /format/);
  assert.match(priceProblem('-5'), /ujemna/);
  assert.match(priceProblem('0'), /większa od zera/);
  assert.match(priceProblem('0,00'), /większa od zera/);
  assert.match(priceProblem('100000'), /zbyt wysoka/);
});

test('Vinted selectors and page patterns live only in selectors.js (first content script)', () => {
  const dir = new URL('../extension/', import.meta.url);
  const manifest = JSON.parse(readFileSync(new URL('manifest.json', dir), 'utf8'));
  const scripts = manifest.content_scripts[0].js;
  assert.equal(scripts[0], 'selectors.js');
  for (const name of scripts.slice(1)) {
    const code = readFileSync(new URL(name, dir), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
    assert.doesNotMatch(code, /data-testid|itemprop|href\*=/, name);
    assert.doesNotMatch(code, /\\\/items\\\/|\\\/member\\\//, name);
    assert.doesNotMatch(code, /querySelector(?:All)?\(\s*['"`]main/, name);
  }
});

test('the diagnostic report holds codes and counts only, never page data', () => {
  const scope = {};
  for (const name of ['selectors.js', 'page-check.js'])
    runInNewContext(readFileSync(new URL('../extension/' + name, import.meta.url), 'utf8'), scope);
  const { buildReport } = scope.bookflipPage;
  const secret = 'Tajny tytuł 9788373196032 cena 24,99 zł token abc123 oferta 987654321';
  const report = buildReport({
    version: '0.13.0',
    pageType: 'oferta',
    probes: [
      { name: 'cena oferty', count: 1, expected: true },
      { name: 'tytuł oferty', count: 0, expected: true },
      { name: secret, count: secret, expected: true },
      { name: 'linki do ofert', count: 0, expected: false },
    ],
    connection: secret,
    paired: secret,
    canary: secret,
    uses: { 'toggle-panel': 3, 'next-wanted': secret },
  });
  assert.match(report, /Wersja wtyczki: 0\.13\.0/);
  assert.match(report, /Typ strony: oferta/);
  assert.match(report, /- cena oferty: 1\n/);
  assert.match(report, /- tytuł oferty: 0 \(podejrzany\)/);
  assert.match(report, /- linki do ofert: 0\n/);
  assert.match(report, /Połączenie z BookFlip: nieznany/);
  assert.match(report, /Sparowanie: nie/);
  assert.match(report, /Kanarek układu: ok/);
  assert.match(report, /Skróty: zwiń\/rozwiń 3, następny brak 0/);
  assert.doesNotMatch(report, /9788373196032|24,99|abc123|987654321/);
  const ok = buildReport({
    version: 'x<script>',
    pageType: 'lista',
    probes: [],
    connection: '403',
    paired: true,
    canary: true,
  });
  assert.match(ok, /Wersja wtyczki: \?/);
  assert.match(ok, /odrzucone \(403\)/);
  assert.match(ok, /Sparowanie: tak/);
  assert.match(ok, /alarm/);
});

test('the next missing volume shortcut stops before unchecked cards', () => {
  const scope = {};
  runInNewContext(
    readFileSync(new URL('../extension/card-state.js', import.meta.url), 'utf8'),
    scope,
  );
  const rows = [
    { top: 20, left: 10, known: false },
    { top: 40, left: 10, known: true, wanted: true },
  ];
  assert.equal(scope.bookflipCardState.nextJump(rows).reason, 'unchecked');
  rows[0].known = true;
  assert.equal(scope.bookflipCardState.nextJump(rows).index, 1);
});

test('selector probes count hits per page type and flag expected zeros', () => {
  const scope = {};
  runInNewContext(
    readFileSync(new URL('../extension/selectors.js', import.meta.url), 'utf8'),
    scope,
  );
  const { probe, pageType } = scope.bookflipSelectors;
  assert.deepEqual(
    ['/items/12-x', '/member/5-ala', '/catalog', '/favorites', '/', '/help'].map(pageType),
    ['oferta', 'profil', 'lista', 'lista', 'inna', 'inna'],
  );
  const empty = { querySelectorAll: () => [] };
  const onList = probe(empty, '/catalog');
  assert.ok(onList.every((entry) => entry.count === 0));
  assert.deepEqual(
    [...onList.filter((entry) => entry.expected).map((entry) => entry.name)],
    ['linki do ofert', 'linki do ofert ze zdjęciem', 'karty ofert', 'ceny na kartach'],
  );
  assert.equal(
    probe(empty, '/').some((entry) => entry.expected),
    false,
  );
});

test('connection state is a short code, never the response', () => {
  assert.equal(connectionState({ status: 200 }), 'ok');
  assert.equal(connectionState({ status: 403 }), '403');
  assert.equal(connectionState({ status: 500 }), 'http');
  assert.equal(connectionState({ error: { name: 'TimeoutError' } }), 'timeout');
  assert.equal(connectionState({ error: new TypeError('fetch failed') }), 'brak');
});

test('the canary reads the probes by the names selectors.js declares', () => {
  const scope = {};
  runInNewContext(
    readFileSync(new URL('../extension/selectors.js', import.meta.url), 'utf8'),
    scope,
  );
  const { PROBE_NAMES, probe } = scope.bookflipSelectors;
  const names = probe({ querySelectorAll: () => [] }, '/catalog').map((entry) => entry.name);
  assert.ok(names.includes(PROBE_NAMES.itemLinks) && names.includes(PROBE_NAMES.cards));
  // page-check.js holds no spelling of its own.
  const check = readFileSync(new URL('../extension/page-check.js', import.meta.url), 'utf8');
  assert.doesNotMatch(check, /hits\('/);
});
