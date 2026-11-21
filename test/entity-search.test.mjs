import assert from 'node:assert/strict';
import test from 'node:test';

import { apiRoute } from '../api-routes.mjs';
import { searchEntities } from '../entity-search.mjs';
import { SqliteCatalogRepository } from '../sqlite-catalog-repository.mjs';

const DAY = 86_400_000;
const AT = Date.parse('2026-11-20T12:00:00Z');
const daysAgo = (days) => new Date(AT - days * DAY).toISOString();

function world() {
  const repository = new SqliteCatalogRepository(':memory:');
  repository.createWork({ id: 'w', title: 'Mort', authors: ['Pratchett, Terry'] });
  repository.createEdition({ id: 'e', workId: 'w', title: 'Mort', publisher: 'Prószyński' });
  repository.database
    .prepare(
      `INSERT INTO edition_series(edition_id, name, normalized_name, kind, position, source)
       VALUES ('e', 'Świat Dysku', 'swiat dysku', 'universe', 0, 'test')`,
    )
    .run();
  let n = 0;
  const add = (
    seller,
    price,
    { availability = 'available', goneDaysAgo = null, match = true } = {},
  ) => {
    const id = `o${n++}`;
    repository.upsertOffer({
      id,
      source: 'Vinted',
      normalizedUrl: `https://example.test/${id}`,
      originalTitle: `Mort ${id}`,
      currentPrice: price,
      conditionClass: 'good',
      availability,
      firstSeenAt: daysAgo(40),
      favouriteCount: 3,
      sellerId: seller,
      sellerName: seller ? `${seller.startsWith('rynek') ? 'Rynek' : 'Żółwik'} ${seller}` : null,
    });
    if (goneDaysAgo != null)
      repository.database
        .prepare('UPDATE offers SET availability_changed_at=? WHERE id=?')
        .run(daysAgo(goneDaysAgo), id);
    if (match)
      repository.assignOfferToEdition(id, 'e', {
        id: 'm' + id,
        method: 'manual',
        status: 'active',
      });
    return id;
  };
  for (let i = 0; i < 4; i++)
    add('rynek' + i, 4000 + i * 100, { availability: 'sold', goneDaysAgo: 3 + i });
  return { repository, add };
}

test('the seller directory refreshes after an offer is deleted', () => {
  const { repository, add } = world();
  try {
    const id = add('Zniknie', 3000, { match: false });
    assert.equal(searchEntities(repository, 'zniknie', { at: AT }).sellers.length, 1);
    // Same highest rowid is not enough: delete a middle offer and add none.
    add('Ostatni', 3000, { match: false });
    searchEntities(repository, 'ostatni', { at: AT });
    repository.database.prepare('DELETE FROM offers WHERE id=?').run(id);
    assert.equal(searchEntities(repository, 'zniknie', { at: AT }).sellers.length, 0);
    assert.equal(searchEntities(repository, 'ostatni', { at: AT }).sellers.length, 1);
  } finally {
    repository.close();
  }
});

test('seller search ignores case and Polish letters; the card has the 30-day and deviation figures', () => {
  const { repository, add } = world();
  try {
    add('A', 3000);
    add('A', 3200);
    add('A', 2000, { match: false }); // no edition: listed, outside the median
    add('A', 3100, { availability: 'sold', goneDaysAgo: 5 });
    add('A', 3100, { availability: 'sold', goneDaysAgo: 90 });
    const result = searchEntities(repository, 'ZOLWIK a', { at: AT });
    assert.equal(result.sellers.length, 1);
    const [card] = result.sellers;
    assert.equal(card.sellerId, 'A');
    assert.equal(card.activeCount, 3);
    assert.equal(card.valuedCount, 2);
    assert.equal(card.unvaluedCount, 1);
    assert.equal(card.goneIn30Days, 1);
    assert.equal(card.soldIn30Days, 1);
    assert.ok(card.medianDeviation < 0);
    assert.equal(card.offers.find((offer) => offer.worth == null)?.deviation, null);
  } finally {
    repository.close();
  }
});

test('an offer without a seller id creates no seller', () => {
  const { repository, add } = world();
  try {
    add(null, 3000);
    add('', 3000);
    add('   ', 3000);
    assert.deepEqual(searchEntities(repository, 'zolwik', { at: AT }).sellers, []);
    assert.equal(searchEntities(repository, 'rynek', { at: AT }).sellers.length, 4);
  } finally {
    repository.close();
  }
});

test('author and series cards give turnover, live offers and median price, without missing volumes', () => {
  const { repository, add } = world();
  try {
    add('A', 3000);
    add('B', 3400);
    add('C', 3600);
    const result = searchEntities(repository, 'pratchett', { at: AT });
    assert.equal(result.authors[0].name, 'Terry Pratchett');
    assert.equal(result.authors[0].liveOffers, 3);
    assert.equal(result.authors[0].medianPrice, 3400);
    assert.ok(result.authors[0].turnover > 0);
    const series = searchEntities(repository, 'SWIAT DYSKU', { at: AT }).series;
    assert.equal(series[0].name, 'Świat Dysku');
    assert.equal(series[0].editionCount, 1);
    assert.ok(!('missing' in series[0]) && !('missingVolumes' in series[0]));
    assert.deepEqual(searchEntities(repository, 'x', { at: AT }), {
      query: 'x',
      sellers: [],
      authors: [],
      series: [],
    });
  } finally {
    repository.close();
  }
});

test('GET /api/search/entities passes the query to the handler', async () => {
  const { repository, add } = world();
  try {
    add('A', 3000);
    const result = await apiRoute({
      repo: repository,
      method: 'GET',
      path: '/api/search/entities',
      query: { q: 'pratchett' },
    });
    assert.equal(result.authors.length, 1);
  } finally {
    repository.close();
  }
});

test('searching 100 000 offers stays under 120 ms (target 50 ms; slack for parallel verify) (CPU time, best of five)', () => {
  const repository = new SqliteCatalogRepository(':memory:');
  try {
    const db = repository.database;
    db.exec('BEGIN');
    const insert = db.prepare(
      `INSERT INTO offers(id, source, normalized_url, original_title, current_price, currency, availability, seller_id, seller_name, first_seen_at, last_seen_at, created_at, updated_at)
       VALUES (?, 'Vinted', ?, 'Książka', 2000, 'PLN', 'available', ?, ?, ?, ?, ?, ?)`,
    );
    for (let i = 0; i < 100_000; i++)
      insert.run(
        `p${i}`,
        `https://example.test/p${i}`,
        `s${i % 20000}`,
        `Sprzedawca ${i % 20000}`,
        daysAgo(5),
        daysAgo(1),
        daysAgo(5),
        daysAgo(1),
      );
    db.exec('COMMIT');
    searchEntities(repository, 'sprzedawca 19999', { at: AT }); // warm up
    let took = Infinity;
    let result;
    for (let run = 0; run < 5; run++) {
      const started = process.cpuUsage();
      result = searchEntities(repository, 'sprzedawca 19999', { at: AT });
      const used = process.cpuUsage(started);
      took = Math.min(took, (used.user + used.system) / 1000);
    }
    assert.equal(result.sellers.length, 1);
    assert.ok(took < 120, `took ${took.toFixed(1)} ms`);
  } finally {
    repository.close();
  }
});
