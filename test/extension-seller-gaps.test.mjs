import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { createProductionCatalog } from '../src/catalog-production.mjs';
import { addCopy, createCollection, linkWork, updateVolume } from '../src/collector.mjs';
import { gapSellers, resolveSeller, sellerGaps } from '../src/extension-seller-gaps.mjs';
import { createLocalAppServer } from '../src/local-app.mjs';
import { DEFAULT_EXTENSION_ID, validateBookflipRequest } from '../src/tailscale-access.mjs';
import { requestPath } from '../extension/shared.mjs';

const ISBNS = ['9788373196032', '9788324056309', '9788375780833', '9788373198470', '9788373197282'];
const scope = {};
runInNewContext(
  readFileSync(new URL('../extension/collection.js', import.meta.url), 'utf8'),
  scope,
);
const { gaps, gapSellers: gapSellerRows } = scope.bookflipCollection;

/**
 * A collection of 5 volumes (books b1..b5, one edition each) and offers: id → spec
 * { book, price, seller, availability, set, language }. b5 is owned, b4 ordered.
 */
function fixture(offers) {
  const catalog = createProductionCatalog({ databasePath: ':memory:' });
  const repository = catalog.repository;
  const made = createCollection(repository, {
    name: 'Świat Dysku',
    text: '1. Kolor magii\n2. Mort\n3. Eryk\n4. Blask\n5. Piramidy',
  });
  const editions = [];
  ISBNS.forEach((isbn, index) => {
    const workId = 'b' + (index + 1);
    repository.createWork({
      id: workId,
      title: 'Tom ' + (index + 1),
      authors: ['Pratchett, Terry'],
    });
    editions.push(repository.createEditionForISBN({ workId, isbn, title: 'Tom ' + (index + 1) }));
    const volume = repository.database
      .prepare('SELECT id FROM collector_volumes WHERE series_id=? AND number=?')
      .get(made.id, index + 1);
    linkWork(repository, volume.id, { workId });
  });
  const volumeOf = (number) =>
    repository.database
      .prepare('SELECT id FROM collector_volumes WHERE series_id=? AND number=?')
      .get(made.id, number).id;
  addCopy(repository, volumeOf(5), { status: 'owned', condition: 'good' });
  addCopy(repository, volumeOf(4), { status: 'ordered' });
  for (const [id, spec] of Object.entries(offers)) {
    const offerId = 'Vinted:' + id;
    repository.upsertOffer({
      id: offerId,
      source: 'Vinted',
      normalizedUrl: 'https://www.vinted.pl/items/' + id + '-x',
      originalTitle: 'Oferta ' + id,
      currentPrice: spec.price,
      currency: 'PLN',
      availability: spec.availability ?? 'available',
      sellerId: spec.seller ?? '777',
      lastSeenAt: new Date().toISOString(),
    });
    repository.assignOfferToEdition(offerId, editions[spec.book - 1].id, {
      id: 'match-' + id,
      method: 'manual',
      status: 'active',
    });
    if (spec.set)
      repository.database
        .prepare('INSERT INTO offer_sets(offer_id, created_at, updated_at) VALUES (?, ?, ?)')
        .run(offerId, new Date().toISOString(), new Date().toISOString());
    if (spec.language)
      repository.database
        .prepare('UPDATE editions SET language=? WHERE id=?')
        .run(spec.language, editions[spec.book - 1].id);
  }
  return { catalog, repository, volumeOf };
}

test('only this seller, only missing Polish single books on sale; read only', () => {
  const { catalog, repository, volumeOf } = fixture({
    1: { book: 1, price: 2000 }, // missing
    2: { book: 2, price: 1500 }, // missing
    3: { book: 2, price: 900, seller: '888' }, // another seller
    4: { book: 4, price: 900 }, // ordered: not a gap
    5: { book: 5, price: 900 }, // owned: not a gap
    6: { book: 3, price: 900, availability: 'sold' }, // sold
    7: { book: 3, price: 900, set: true }, // set
    8: { book: 3, price: 1_000_000 }, // 10 000 zł = unknown
    9: { book: 3, price: 1200, language: 'angielski' }, // not Polish
  });
  try {
    updateVolume(repository, volumeOf(2), { maxPrice: 1500 });
    const before = JSON.stringify(
      repository.database.prepare('SELECT count(*) a, sum(current_price) b FROM offers').get(),
    );
    const result = sellerGaps(repository, { sellerId: '777' });
    assert.equal(result.count, 2);
    assert.equal(result.totalPrice, 3500);
    assert.equal(result.inPrice, 1);
    // In the owner's price first.
    assert.deepEqual(
      result.items.map((item) => [item.offerId, item.number, item.inPrice]),
      [
        ['Vinted:2', 2, true],
        ['Vinted:1', 1, false],
      ],
    );
    assert.equal(result.items[0].maxPrice, 1500);
    assert.match(result.items[0].url, /^https:\/\//);
    assert.equal(result.more, 0);
    assert.equal(sellerGaps(repository, { sellerId: '888' }).count, 1);
    assert.equal(sellerGaps(repository, { sellerId: '999' }).count, 0);
    assert.equal(
      JSON.stringify(
        repository.database.prepare('SELECT count(*) a, sum(current_price) b FROM offers').get(),
      ),
      before,
    );
  } finally {
    catalog.close?.();
  }
});

test('the open listing is not counted; a volume offered twice counts once (the cheaper copy)', () => {
  const { catalog, repository } = fixture({
    1: { book: 1, price: 2000 },
    2: { book: 2, price: 1500 },
    3: { book: 2, price: 1100 }, // a second copy of volume 2
    4: { book: 3, price: 800 },
  });
  try {
    const all = sellerGaps(repository, { sellerId: '777' });
    assert.equal(all.count, 3);
    assert.equal(all.totalPrice, 2000 + 1100 + 800);
    // Looking at listing 3: its volume 2 is not offered again by the dearer copy.
    const other = sellerGaps(repository, { sellerId: '777', listingId: '3' });
    assert.deepEqual(other.items.map((item) => item.offerId).sort(), ['Vinted:1', 'Vinted:4']);
    assert.equal(other.count, 2);
    // The list is cut at 5, the count is not.
    assert.equal(other.items.length, 2);
  } finally {
    catalog.close?.();
  }
});

test('a book of two collections is one gap', () => {
  const { catalog, repository } = fixture({
    1: { book: 1, price: 2000 },
    2: { book: 2, price: 1000 },
  });
  try {
    const second = createCollection(repository, { name: 'Wszystko', text: '1. Kolor magii' });
    const volume = repository.database
      .prepare('SELECT id FROM collector_volumes WHERE series_id=?')
      .get(second.id);
    linkWork(repository, volume.id, { workId: 'b1' });
    const result = sellerGaps(repository, { sellerId: '777' });
    assert.equal(result.count, 2);
    assert.equal(result.totalPrice, 3000);
  } finally {
    catalog.close?.();
  }
});

test('seller of a listing: the stored one wins, else the profile hint, digits only', () => {
  const { catalog, repository } = fixture({ 1: { book: 1, price: 2000 } });
  try {
    assert.equal(resolveSeller(repository, '1', null), '777');
    assert.equal(resolveSeller(repository, '1', '555'), '777', 'a known offer ignores the hint');
    assert.equal(resolveSeller(repository, '404', '555'), '555');
    assert.equal(resolveSeller(repository, '404', null), null);
    assert.equal(resolveSeller(repository, '404', '5a'), null);
  } finally {
    catalog.close?.();
  }
});

test('sellers with many gaps: at least two, most first, top 3', () => {
  const { catalog, repository } = fixture({
    1: { book: 1, price: 2000, seller: '10' },
    2: { book: 2, price: 1000, seller: '10' },
    3: { book: 3, price: 1000, seller: '10' },
    4: { book: 1, price: 900, seller: '20' },
    5: { book: 2, price: 900, seller: '20' },
    6: { book: 1, price: 900, seller: '30' }, // one gap only
    7: { book: 4, price: 900, seller: '40' }, // ordered, not a gap
    8: { book: 5, price: 900, seller: '40' }, // owned
    9: { book: 3, price: 900, seller: '50', availability: 'sold' },
    10: { book: 2, price: 900, seller: '50' },
  });
  try {
    const result = gapSellers(repository);
    assert.deepEqual(
      result.sellers.map((seller) => [seller.sellerId, seller.count, seller.totalPrice]),
      [
        ['10', 3, 4000],
        ['20', 2, 1800],
      ],
    );
    assert.equal(result.total, 2);
    assert.match(result.sellers[0].volumes[0], /tom \d, Świat Dysku/);
    const rows = gapSellerRows(result);
    assert.equal(rows[0].url, 'https://www.vinted.pl/member/10');
    assert.match(rows[0].text.replace(/\s/g, ' '), /^3 Twoje braki · razem 40,00 zł/);
  } finally {
    catalog.close?.();
  }
});

test('panel lines: wording, links, the owner price', () => {
  const data = {
    status: 'ok',
    count: 6,
    totalPrice: 9000,
    inPrice: 1,
    more: 1,
    items: [
      {
        volumeTitle: 'Mort',
        number: 2,
        collection: 'Świat Dysku',
        price: 1500,
        maxPrice: 1500,
        inPrice: true,
        url: 'https://www.vinted.pl/items/2-x',
      },
    ],
  };
  const text = (rows) => rows.map((row) => row.text.replace(/\s/g, ' '));
  assert.deepEqual(
    [...text(gaps(data))],
    [
      'Ten sprzedawca ma jeszcze 6 Twoich braków (razem 90,00 zł, zapisane ceny, sprawdź aktualne) · w Twojej cenie: 1',
      'Mort · tom 2, Świat Dysku · 15,00 zł · w Twojej cenie (do 15,00 zł)',
      'i jeszcze 1 w katalogu',
    ],
  );
  assert.match(gaps(data, true)[0].text, /^6 Twoich braków u tego sprzedawcy/);
  assert.match(gaps({ ...data, count: 1 })[0].text, /jeszcze 1 Twój brak/);
  assert.match(gaps({ ...data, count: 3 })[0].text, /jeszcze 3 Twoje braki/);
  assert.match(gaps({ ...data, count: 12 })[0].text, /jeszcze 12 Twoich braków/);
  assert.deepEqual([...gaps({ status: 'ok', count: 0 })], []);
  assert.deepEqual([...gaps({ status: 'none' })], []);
  assert.deepEqual([...gaps(null)], []);
});

test('message paths: profile address or listing plus a digit hint; popup only for its list', () => {
  const item = 'https://www.vinted.pl/items/100-mort';
  assert.equal(
    requestPath({ type: 'bookflip:seller-gaps' }, 'https://www.vinted.pl/member/456-ktos'),
    '/api/extension/seller-gaps?seller=456',
  );
  assert.equal(
    requestPath({ type: 'bookflip:seller-gaps', id: '100', seller: '456' }, item),
    '/api/extension/seller-gaps?id=100&seller=456',
  );
  assert.equal(
    requestPath({ type: 'bookflip:seller-gaps', id: '100' }, item),
    '/api/extension/seller-gaps?id=100',
  );
  assert.equal(requestPath({ type: 'bookflip:seller-gaps', id: '101' }, item), null);
  assert.equal(
    requestPath({ type: 'bookflip:seller-gaps', id: '100', seller: '4/../' }, item),
    null,
  );
  assert.equal(
    requestPath({ type: 'bookflip:seller-gaps' }, 'https://evil.example/member/4'),
    null,
  );
  assert.equal(
    requestPath({ type: 'bookflip:seller-gaps' }, 'https://www.vinted.pl/catalog'),
    null,
  );
  assert.equal(
    requestPath({ type: 'bookflip:gap-sellers' }, 'chrome-extension://abc/popup.html'),
    '/api/extension/gap-sellers',
  );
  assert.equal(requestPath({ type: 'bookflip:gap-sellers' }, item), null);
});

test('routes over HTTP: read only, listed for the paired extension, bad ids are 400', async () => {
  const { catalog } = fixture({ 1: { book: 1, price: 2000 }, 2: { book: 2, price: 1000 } });
  const server = createLocalAppServer({ catalogProvider: () => catalog });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const base = `http://127.0.0.1:${server.address().port}/api/extension/`;
    const get = (path) => fetch(base + path);
    let body = await (await get('seller-gaps?id=1')).json();
    assert.equal(body.count, 1, 'seller from the stored offer, the open listing left out');
    body = await (await get('seller-gaps?seller=777')).json();
    assert.equal(body.count, 2);
    body = await (await get('seller-gaps?id=404&seller=777')).json();
    assert.equal(body.count, 2, 'an unknown offer: the hint of the page');
    assert.deepEqual(await (await get('seller-gaps?id=404')).json(), { status: 'none' });
    assert.equal((await get('seller-gaps?id=abc')).status, 400);
    assert.equal((await get('seller-gaps?seller=' + '1'.repeat(21))).status, 400);
    assert.equal((await get('gap-sellers')).status, 200);
    const request = (url, method = 'GET') => ({
      method,
      url,
      headers: {
        host: '127.0.0.1:4317',
        origin: 'chrome-extension://' + DEFAULT_EXTENSION_ID,
      },
      socket: { localPort: 4317, remoteAddress: '127.0.0.1' },
    });
    assert.equal(validateBookflipRequest(request('/api/extension/seller-gaps?seller=1')), null);
    assert.equal(validateBookflipRequest(request('/api/extension/gap-sellers')), null);
    assert.equal(
      validateBookflipRequest(request('/api/extension/seller-gaps?seller=1', 'POST')).error,
      'INVALID_ORIGIN',
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    catalog.close?.();
  }
});
