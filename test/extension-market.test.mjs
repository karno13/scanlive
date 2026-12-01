import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { createProductionCatalog } from '../src/catalog-production.mjs';
import { editionMarket, median } from '../src/extension-market.mjs';
import { createLocalAppServer } from '../src/local-app.mjs';
import { validateBookflipRequest } from '../src/tailscale-access.mjs';
import { requestPath } from '../extension/shared.mjs';

const AT = Date.parse('2026-11-30T12:00:00Z');
const iso = (offsetMs) => new Date(AT + offsetMs).toISOString();
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const ISBN = '9788373196032';

/** One edition (Mort) with offers: id → { price, availability, seen, source, set }. */
function fixture(offers) {
  const catalog = createProductionCatalog({ databasePath: ':memory:' });
  const repository = catalog.repository;
  repository.createWork({ id: 'mort', title: 'Mort', authors: ['Pratchett, Terry'] });
  repository.createWork({ id: 'inny', title: 'Inny', authors: ['X'] });
  const edition = repository.createEditionForISBN({ workId: 'mort', isbn: ISBN, title: 'Mort' });
  const other = repository.createEditionForISBN({
    workId: 'inny',
    isbn: '9788324056309',
    title: 'Inny',
  });
  for (const [id, spec] of Object.entries(offers)) {
    const source = spec.source ?? 'Vinted';
    const offerId = id.includes(':') ? id : 'Vinted:' + id;
    repository.upsertOffer({
      id: offerId,
      source,
      normalizedUrl: `https://${source.toLowerCase()}.example/items/${offerId.replace(/\W/g, '')}`,
      originalTitle: 'Mort',
      currentPrice: spec.price,
      currency: 'PLN',
      conditionClass: 'good',
      availability: spec.availability ?? 'available',
      lastSeenAt: iso(spec.seen ?? -HOUR),
    });
    repository.assignOfferToEdition(offerId, spec.other ? other.id : edition.id, {
      id: 'match-' + offerId,
      method: 'manual',
      status: 'active',
    });
    if (spec.set)
      repository.database
        .prepare('INSERT INTO offer_sets(offer_id, created_at, updated_at) VALUES (?, ?, ?)')
        .run(offerId, iso(0), iso(0));
  }
  return { catalog, repository };
}

const ask = (repository, id = '100') =>
  editionMarket(repository, { id, title: 'Mort', isbnText: '' }, AT);

test('cheaper offers: only buyable, cheaper-first, at most 3, others and sets left out', () => {
  const { catalog, repository } = fixture({
    100: { price: 3000 },
    101: { price: 2000, seen: -5 * HOUR },
    102: { price: 1500, source: 'OLX2', seen: -3 * DAY },
    103: { price: 1000, availability: 'sold' },
    104: { price: 900, availability: 'unavailable' },
    105: { price: 800, set: true },
    106: { price: 2500 },
    107: { price: 1200 },
    108: { price: 700, other: true },
    109: { price: 1_000_000 },
  });
  try {
    const before = repository.database.prepare('SELECT count(*) n FROM offers').get().n;
    const result = ask(repository);
    assert.equal(result.status, 'ok');
    assert.deepEqual(
      result.cheapest.map((o) => [o.offerId, o.price]),
      [
        ['Vinted:107', 1200],
        ['Vinted:102', 1500],
        ['Vinted:101', 2000],
      ],
    );
    assert.equal(result.cheapest[1].ageHours, 72);
    assert.equal(result.cheapest[1].source, 'OLX2');
    assert.match(result.cheapest[0].url, /^https:\/\//);
    assert.equal(result.storedPrice, 3000);
    // Spread: every stored PLN offer under 10 000 zł, sold ones included, sets and ≥ 10 000 zł not.
    // 100:3000 101:2000 102:1500 103:1000 104:900 106:2500 107:1200 → sorted median 1500.
    assert.deepEqual(result.spread, { count: 7, min: 900, max: 3000, median: 1500 });
    assert.equal(repository.database.prepare('SELECT count(*) n FROM offers').get().n, before);
  } finally {
    catalog.close?.();
  }
});

test('the cheapest known offer: no cheaper ones; the panel says so; old offers stay in the spread', () => {
  const { catalog, repository } = fixture({
    100: { price: 1000 },
    101: { price: 2000 },
    102: { price: 5000, seen: -40 * DAY },
  });
  try {
    const result = ask(repository);
    assert.equal(result.cheapest[0].price, 2000);
    // No age window (owner, 2026-12-01): the 40-day-old offer counts.
    assert.deepEqual(result.spread, { count: 3, min: 1000, max: 5000, median: 2000 });
    const { market } = loadPanel();
    assert.deepEqual(
      [...market(result, 1000).map((line) => line.text.replace(/ /g, ' '))],
      [
        'Najtańsza znana oferta tego wydania.',
        'Ceny w bazie: 3 oferty, 10,00 zł–50,00 zł, mediana 20,00 zł',
      ],
    );
    const rows = market(result, 3000);
    assert.equal(rows[0].text, 'Taniej u… (zapisane ceny, sprawdź aktualne):');
    assert.equal(rows[1].url, result.cheapest[0].url);
    assert.match(rows[1].text.replace(/ /g, ' '), /^20,00 zł · Vinted · widziana 1 godz\. temu$/);
  } finally {
    catalog.close?.();
  }
});

test('no certain edition, no answer: unknown offer, set, title only; ISBN evidence is enough', () => {
  const { catalog, repository } = fixture({
    100: { price: 3000, set: true },
    101: { price: 2000 },
  });
  try {
    assert.equal(ask(repository, '100').status, 'none', 'a set');
    assert.equal(ask(repository, '999').status, 'none', 'unknown offer, title only');
    const byIsbn = editionMarket(
      repository,
      { id: '999', title: 'Mort', isbnText: 'ISBN ' + ISBN },
      AT,
    );
    assert.equal(byIsbn.status, 'ok');
    assert.equal(byIsbn.storedPrice, null);
    assert.equal(byIsbn.cheapest.length, 1);
    assert.equal(byIsbn.spread.count, 1, 'the set is not counted');
  } finally {
    catalog.close?.();
  }
});

test('median, route over HTTP (read only, on the paired extension list), message path', async () => {
  assert.equal(median([]), null);
  assert.equal(median([5]), 5);
  assert.equal(median([1, 2, 3]), 2);
  assert.equal(median([1, 2]), 2); // 1.5 rounds up
  assert.equal(median([1, 2, 4, 10]), 3);
  const { catalog } = fixture({ 100: { price: 3000 }, 101: { price: 2000 } });
  const server = createLocalAppServer({ catalogProvider: () => catalog });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const base = `http://127.0.0.1:${server.address().port}/api/extension/edition-market`;
    assert.equal((await fetch(base)).status, 400);
    const response = await fetch(base + '?id=100&title=Mort&isbnText=');
    assert.equal(response.status, 200);
    assert.equal((await response.json()).status, 'ok');
    const request = (url) => ({
      method: 'GET',
      url,
      headers: {
        host: '127.0.0.1:4317',
        origin: 'chrome-extension://cgdopfjjkbcgiaekpmgediafpakiplaf',
      },
      socket: { localPort: 4317, remoteAddress: '127.0.0.1' },
    });
    assert.equal(validateBookflipRequest(request('/api/extension/edition-market?id=1')), null);
    const page = 'https://www.vinted.pl/items/100-mort';
    assert.match(
      requestPath({ type: 'bookflip:edition-market', id: '100', title: 'Mort' }, page),
      /^\/api\/extension\/edition-market\?id=100&/,
    );
    assert.equal(requestPath({ type: 'bookflip:edition-market', id: '101' }, page), null);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    catalog.close?.();
  }
});

function loadPanel() {
  const scope = {};
  runInNewContext(
    readFileSync(new URL('../extension/collection.js', import.meta.url), 'utf8'),
    scope,
  );
  return scope.bookflipCollection;
}
