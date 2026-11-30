import assert from 'node:assert/strict';
import test from 'node:test';

import {
  collectionDetail,
  createCollection,
  addCopy,
  linkWork,
  matchCollection,
  updateVolume,
} from '../src/collector.mjs';
import {
  collectorDigest,
  digestSince,
  digestSeenAt,
  markDigestSeen,
  onePerOffer,
} from '../src/collector-digest.mjs';
import { createLocalAppServer } from '../src/local-app.mjs';
import { SqliteCatalogRepository } from '../src/sqlite-catalog-repository.mjs';

const DAY = 86_400_000;
const AT = Date.parse('2026-11-29T12:00:00Z');
const iso = (/** @type {number} */ ms) => new Date(ms).toISOString();

function seeded() {
  const repository = new SqliteCatalogRepository(':memory:');
  for (const n of [1, 2, 3, 4]) {
    repository.createWork({ id: `w${n}`, title: `Tom ${n}`, authors: ['Abnett'] });
    repository.createEdition({ id: `e${n}`, workId: `w${n}`, title: `Tom ${n}` });
  }
  repository.createEdition({ id: 'e1en', workId: 'w1', title: 'Tom 1', language: 'eng' });
  const created = () => new Date(AT - 20 * DAY);
  const { id } = createCollection(
    repository,
    { name: 'Herezja', text: '1. Tom 1\n2. Tom 2\n3. Tom 3\n4. Tom 4' },
    { now: created },
  );
  const volumes = collectionDetail(repository, id, { at: AT }).volumes;
  volumes.forEach((volume, index) =>
    linkWork(repository, volume.id, { workId: `w${index + 1}` }, { now: created }),
  );
  let next = 0;
  const offer = (
    /** @type {string} */ edition,
    /** @type {number} */ price,
    /** @type {number} */ firstSeen,
    { availability = 'available' } = {},
  ) => {
    next += 1;
    const offerId = `Vinted:${next}`;
    repository.upsertOffer({
      id: offerId,
      source: 'Vinted',
      normalizedUrl: `https://www.vinted.pl/items/${next}`,
      originalTitle: 'x',
      currentPrice: price,
      availability,
      firstSeenAt: iso(firstSeen),
    });
    repository.assignOfferToEdition(offerId, edition, {
      id: `m${next}`,
      method: 'manual',
      status: 'active',
    });
    return offerId;
  };
  return { repository, id, volumes, offer };
}

test('since: the saved look, else 7 days back, never more than 60 days back', () => {
  assert.equal(digestSince(null, AT), iso(AT - 7 * DAY));
  assert.equal(digestSince(iso(AT - 2 * DAY), AT), iso(AT - 2 * DAY));
  assert.equal(digestSince(iso(AT - 90 * DAY), AT), iso(AT - 60 * DAY));
  assert.equal(digestSince('nonsense', AT), iso(AT - 7 * DAY));
});

test('digest: new offers and price drops of missing volumes through ISBN, Polish only, owned and skipped volumes quiet', () => {
  const { repository, volumes, offer } = seeded();
  try {
    updateVolume(repository, volumes[1].id, { priority: true, maxPrice: 3000 });
    offer('e1', 4000, AT - DAY); // new
    offer('e1', 3500, AT - 2 * DAY); // new, cheaper: the one shown for t. 1
    offer('e1en', 900, AT - DAY); // English edition: not counted
    offer('e2', 2900, AT - 3 * DAY); // new, priority and in budget: first
    offer('e3', 2000, AT - DAY, { availability: 'sold' }); // sold
    const old = offer('e3', 5000, AT - 30 * DAY); // known before, cheaper now: a drop
    repository.appendPriceObservation(old, 5000, iso(AT - 30 * DAY));
    repository.database.prepare('UPDATE offers SET current_price=4200 WHERE id=?').run(old);
    repository.appendPriceObservation(old, 4200, iso(AT - DAY));
    offer('e4', 1000, AT - DAY); // volume 4 is owned: quiet
    addCopy(repository, volumes[3].id, {}, { now: () => new Date(AT - DAY) });

    const digest = collectorDigest(repository, { at: AT });
    assert.equal(digest.seenAt, null);
    assert.deepEqual(
      digest.newOffers.map((item) => [item.number, item.price, item.inBudget, item.priority]),
      [
        [2, 2900, true, true],
        [1, 3500, false, false],
      ],
    );
    assert.deepEqual(
      digest.priceDrops.map((item) => [item.number, item.before, item.price]),
      [[3, 5000, 4200]],
    );
    assert.deepEqual(digest.counts, { newOffers: 2, priceDrops: 1, linked: 0, inBudget: 1 });
    assert.deepEqual(digest.copies, { owned: 1, ordered: 0 });

    // „Przejrzane”: nothing new afterwards.
    markDigestSeen(repository, { now: () => new Date(AT) });
    assert.equal(digestSeenAt(repository), iso(AT));
    const after = collectorDigest(repository, { at: AT + 1000 });
    assert.deepEqual(after.counts, { newOffers: 0, priceDrops: 0, linked: 0, inBudget: 0 });
    assert.deepEqual(after.copies, { owned: 0, ordered: 0 });
  } finally {
    repository.close?.();
  }
});

test('digest: a book the matching linked later is news, links made with the collection and manual ones are not', () => {
  const { repository, id } = seeded();
  try {
    repository.createWork({ id: 'w9', title: 'Nowy tom', authors: ['Abnett'] });
    const volume = collectionDetail(repository, id, { at: AT }).volumes[0];
    repository.database
      .prepare(
        "INSERT INTO collector_volume_works(volume_id, work_id, match_by, created_at) VALUES (?, 'w9', 'isbn', ?)",
      )
      .run(volume.id, iso(AT - DAY));
    const digest = collectorDigest(repository, { at: AT });
    assert.deepEqual(
      digest.linked.map((item) => [item.number, item.work, item.collection]),
      [[1, 'Nowy tom', 'Herezja']],
    );
    assert.equal(digest.counts.linked, 1);
  } finally {
    repository.close?.();
  }
});

test('HTTP: the shelf carries the digest and „Przejrzane” resets it', async () => {
  const { repository, offer } = seeded();
  offer('e1', 3500, Date.now() - DAY);
  const server = createLocalAppServer({
    catalogProvider: () => ({ repository }),
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(undefined)));
  try {
    const address = /** @type {import('node:net').AddressInfo} */ (server.address());
    const base = `http://127.0.0.1:${address.port}`;
    const shelf = await (await fetch(`${base}/api/collector`)).json();
    assert.equal(shelf.digest.counts.newOffers, 1);
    assert.ok(Array.isArray(shelf.collections));
    const seen = await fetch(`${base}/api/collector/digest/seen`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Origin: base },
      body: '{}',
    });
    assert.equal(seen.status, 200);
    const again = await (await fetch(`${base}/api/collector`)).json();
    assert.equal(again.digest.counts.newOffers, 0);
  } finally {
    await new Promise((resolve) => server.close(() => resolve(undefined)));
    repository.close?.();
  }
});

test('one row per offer: a book in two collections is one row with the other collection, priority and budget carried', () => {
  const rows = onePerOffer([
    { offerId: 'o1', priority: false, inBudget: false, collection: 'Herezja', number: 5 },
    { offerId: 'o2', priority: false, inBudget: false, collection: 'Herezja', number: 6 },
    { offerId: 'o1', priority: true, inBudget: true, collection: 'Bibliografia', number: 40 },
  ]);
  assert.deepEqual(
    rows.map((row) => [row.offerId, row.collection, row.also, row.priority, row.inBudget]),
    [
      ['o1', 'Herezja', ['Bibliografia t. 40'], true, true],
      ['o2', 'Herezja', [], false, false],
    ],
  );
});

test('a rematch keeps when a book was first linked: only a book new to the catalogue is news, once', () => {
  const repository = new SqliteCatalogRepository(':memory:');
  try {
    const book = (/** @type {string} */ id, /** @type {string} */ title) => {
      repository.createWork({ id, title, authors: ['Abnett, Dan'] });
      repository.createEdition({ id: `e_${id}`, workId: id, title });
      repository.database
        .prepare(
          "INSERT INTO edition_series(edition_id, name, normalized_name, kind, source) VALUES (?, 'Warhammer 40.000', 'warhammer 40 000', 'universe', 'test')",
        )
        .run(`e_${id}`);
    };
    book('gaunt', 'Komisarz Gaunt');
    const { id } = createCollection(
      repository,
      {
        name: 'Gaunt',
        text: '1. Komisarz Gaunt\n2. Nekropolia',
        universes: ['Warhammer 40.000'],
      },
      { now: () => new Date(AT - 20 * DAY) },
    );
    matchCollection(repository, id, { now: () => new Date(AT - DAY) });
    assert.equal(collectorDigest(repository, { at: AT }).counts.linked, 0);
    book('necro', 'Nekropolia');
    matchCollection(repository, id, { now: () => new Date(AT - DAY) });
    matchCollection(repository, id, { now: () => new Date(AT - 3_600_000) });
    const digest = collectorDigest(repository, { at: AT });
    assert.deepEqual(
      digest.linked.map((item) => [item.number, item.work]),
      [[2, 'Nekropolia']],
    );
    const dates = repository.database
      .prepare('SELECT work_id, created_at FROM collector_volume_works ORDER BY work_id')
      .all()
      .map((/** @type {any} */ row) => [row.work_id, row.created_at]);
    assert.deepEqual(dates, [
      ['gaunt', iso(AT - 20 * DAY)],
      ['necro', iso(AT - DAY)],
    ]);
  } finally {
    repository.close?.();
  }
});

test('digest edge cases: no collections, a price that rose, a known offer with no earlier price', () => {
  const empty = new SqliteCatalogRepository(':memory:');
  try {
    const digest = collectorDigest(empty, { at: AT });
    assert.deepEqual([digest.newOffers, digest.priceDrops, digest.linked], [[], [], []]);
  } finally {
    empty.close?.();
  }
  const { repository, offer } = seeded();
  try {
    const rose = offer('e1', 3000, AT - 30 * DAY);
    repository.appendPriceObservation(rose, 3000, iso(AT - 30 * DAY));
    repository.database.prepare('UPDATE offers SET current_price=3500 WHERE id=?').run(rose);
    repository.appendPriceObservation(rose, 3500, iso(AT - DAY));
    offer('e2', 1000, AT - 30 * DAY); // known before, no price history at all
    const digest = collectorDigest(repository, { at: AT });
    assert.deepEqual(digest.counts, { newOffers: 0, priceDrops: 0, linked: 0, inBudget: 0 });
  } finally {
    repository.close?.();
  }
});
