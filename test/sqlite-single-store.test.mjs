import test from 'node:test';
import assert from 'node:assert/strict';
import { createProductionCatalog } from '../src/catalog-production.mjs';
import {
  storageMode,
  createSqliteBook,
  linkSqliteOffer,
  persistSqliteScan,
} from '../src/sqlite-single-store.mjs';
import { sqliteHistoryModel } from '../src/sqlite-history-read.mjs';
import { analyzedOffers } from '../src/price-analysis.mjs';
import { sourceOfferId } from '../src/offer-identity.mjs';

const first = '2026-10-31T12:00:00.000Z',
  second = '2026-10-31T13:00:00.000Z';
const offer = {
  source: 'Vinted',
  url: 'https://www.vinted.pl/items/123-test',
  title: 'Diuna Frank Herbert',
  price: 2500,
};
test('SQLite is the only default active storage mode', () => {
  assert.equal(storageMode({}), 'sqlite');
  assert.throws(() => storageMode({ BOOKFLIP_STORAGE: 'json' }), /SQLITE_ONLY_STORAGE_MODE/);
  assert.throws(() => storageMode({ BOOKFLIP_STORAGE: 'unknown' }), /SQLITE_ONLY_STORAGE_MODE/);
});
test('fresh SQLite scan, repeated scan and price change are durable without JSON', () => {
  const c = createProductionCatalog({ databasePath: ':memory:' });
  try {
    const a = persistSqliteScan(c, { offers: [offer], searchedAt: first });
    assert.equal(a.summary.newOffers, 1);
    assert.equal(a.summary.priceChanges, 0);
    assert.equal(a.history.saved, 1);
    assert.equal(a.offers[0].currentPrice, 2500);
    const b = persistSqliteScan(c, { offers: [offer], searchedAt: second });
    assert.equal(b.summary.newOffers, 0);
    assert.equal(b.summary.priceChanges, 0);
    const d = persistSqliteScan(c, {
      offers: [{ ...offer, price: 1900 }],
      searchedAt: '2026-10-31T14:00:00.000Z',
    });
    assert.equal(d.summary.priceChanges, 1);
    const model = sqliteHistoryModel(c.repository);
    assert.equal(Object.values(model.offers)[0].seenCount, 3);
    assert.equal(model.priceHistory.length, 2);
    assert.equal(model.lastScan.priceChanges, 1);
  } finally {
    c.close();
  }
});
test('SQLite-only manual catalog and offer assignment survive repeated assignment', () => {
  const c = createProductionCatalog({ databasePath: ':memory:' });
  try {
    persistSqliteScan(c, { offers: [offer], searchedAt: first });
    const a = createSqliteBook(c, { title: 'Diuna' });
    assert.equal(a.created, true);
    const offerId = Object.keys(sqliteHistoryModel(c.repository).offers)[0];
    linkSqliteOffer(c, { offerId, bookId: a.book.id });
    linkSqliteOffer(c, { offerId, bookId: a.book.id });
    const model = sqliteHistoryModel(c.repository);
    assert.equal(model.offers[offerId].bookId, a.book.id);
    assert.equal(model.offers[offerId].linkMode, 'manual');
    assert.equal(
      c.repository.database
        .prepare("SELECT COUNT(*) AS n FROM offer_matches WHERE status='active' AND offer_id=?")
        .get(offerId).n,
      1,
    );
    assert.equal(Object.values(model.offers)[0].currentPrice, 2500);
    assert.throws(
      () => linkSqliteOffer(c, { offerId: 'missing', bookId: a.book.id }),
      /OFFER_NOT_FOUND/,
    );
  } finally {
    c.close();
  }
});
test('invalid manual book does not leave partial SQLite records', () => {
  const c = createProductionCatalog({ databasePath: ':memory:' });
  try {
    assert.throws(() => createSqliteBook(c, { title: '  ' }), /INVALID_BOOK_TITLE/);
    assert.throws(
      () => createSqliteBook(c, { title: 'Example', isbn: 'bad' }),
      /INVALID_BOOK_ISBN/,
    );
    assert.equal(c.repository.counts().works, 0);
  } finally {
    c.close();
  }
});

test('a scan returns its saved offers from SQL, without price judgements or the history model', () => {
  const catalog = createProductionCatalog({ databasePath: ':memory:' });
  try {
    const urls = [1, 2, 3].map((i) => 'https://www.vinted.pl/items/' + i + '-test');
    const all = urls.map((url, i) => ({
      source: 'Vinted',
      url,
      title: 'Test ' + i,
      price: 3000 + i * 1000,
    }));
    persistSqliteScan(catalog, { offers: all, searchedAt: first });
    const book = createSqliteBook(catalog, { title: 'Test wyceny' });
    for (const url of urls) {
      linkSqliteOffer(catalog, { offerId: sourceOfferId('Vinted', url), bookId: book.book.id });
    }
    const result = persistSqliteScan(catalog, {
      offers: [{ ...all[0], price: 2500 }],
      searchedAt: second,
    });
    assert.equal(result.offers.length, 1);
    assert.equal(result.offers[0].id, sourceOfferId('Vinted', urls[0]));
    assert.equal(result.offers[0].price, 2500);
    assert.equal(result.offers[0].bookId, book.book.id);
    assert.equal(
      result.offers[0].assessment,
      undefined,
      'statistics are computed where they are shown',
    );
    assert.equal(result.history.saved, 3);
    assert.deepEqual(
      sqliteHistoryModel(catalog.repository, { bookId: book.book.id, includePriceHistory: false })
        .priceHistory,
      [],
    );
    assert.equal(sqliteHistoryModel(catalog.repository).priceHistory.length, 4);
  } finally {
    catalog.close();
  }
});

test('implausible prices (10 000 zł or more) are not counted as price changes', () => {
  const c = createProductionCatalog({ databasePath: ':memory:' });
  const flags = (at) =>
    c.repository.database
      .prepare('SELECT price_changed AS changed FROM scan_offer_results WHERE scanned_at=?')
      .all(at)
      .map((row) => row.changed);
  const joke = { ...offer, url: 'https://www.vinted.pl/items/900-joke', price: 1_500_000 };
  const kept = { ...offer, url: 'https://www.vinted.pl/items/901-kept', price: 5000 };
  try {
    persistSqliteScan(c, { offers: [joke, kept], searchedAt: first });
    // Same offers again: the joke price is saved as unknown, so nothing changed.
    const again = persistSqliteScan(c, { offers: [joke, kept], searchedAt: second });
    assert.equal(again.summary.priceChanges, 0);
    assert.deepEqual(flags(second), [0, 0]);
    // A real change still counts; an implausible price on a known offer keeps the last known one.
    const third = '2026-10-31T14:00:00.000Z';
    const result = persistSqliteScan(c, {
      offers: [joke, { ...kept, price: 6000 }],
      searchedAt: third,
    });
    assert.equal(result.summary.priceChanges, 1);
    const fourth = '2026-10-31T15:00:00.000Z';
    const toJoke = persistSqliteScan(c, {
      offers: [{ ...kept, price: 2_000_000 }],
      searchedAt: fourth,
    });
    assert.equal(toJoke.summary.priceChanges, 0);
    assert.deepEqual(flags(fourth), [0]);
    const stored = c.repository.database
      .prepare('SELECT current_price FROM offers WHERE normalized_url LIKE ?')
      .get('%901-kept');
    assert.equal(stored.current_price, 6000);
  } finally {
    c.close();
  }
});
