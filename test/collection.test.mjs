import assert from 'node:assert/strict';
import test from 'node:test';

import { collectedWorkIds, seriesProgress, setCollectionStatus } from '../src/collection.mjs';
import { recordDealAlerts } from '../src/deal-alerts.mjs';
import { addToLabel, createLabel } from '../src/label-collections.mjs';
import {
  priorityWorkIds,
  setPriority,
  dealsForWorks,
  missingBySeller,
  addSeriesCandidates,
  seriesCandidates,
  setMissingTarget,
  markOrderedOnPurchase,
  mySeriesOverview,
  mySeriesPhrases,
  mySeriesWantedIds,
  saveMySeries,
} from '../src/my-series.mjs';
import { setPriceTarget } from '../src/price-targets.mjs';
import { SqliteCatalogRepository } from '../src/sqlite-catalog-repository.mjs';
import { createLocalAppServer } from '../src/local-app.mjs';
import { createProductionCatalog } from '../src/catalog-production.mjs';

const AT = Date.parse('2026-11-28T12:00:00Z');

/** Three Discworld books, each with a deal (under the owner's target), all in „my series”. */
function world(repository = new SqliteCatalogRepository(':memory:')) {
  for (const [id, title] of [
    ['w1', 'Kolor magii'],
    ['w2', 'Blask fantastyczny'],
    ['w3', 'Równoumagicznienie'],
  ]) {
    repository.createWork({ id, title, authors: ['Pratchett, Terry'] });
    repository.createEdition({ id: `e_${id}`, workId: id, title, publisher: 'X' });
    repository.upsertOffer({
      id: `Vinted:${id}`,
      source: 'Vinted',
      normalizedUrl: `https://www.vinted.pl/items/1-${id}`,
      originalTitle: title,
      currentPrice: 1000,
      conditionClass: 'good',
      availability: 'available',
      firstSeenAt: new Date(AT - 3_600_000).toISOString(),
    });
    repository.assignOfferToEdition(`Vinted:${id}`, `e_${id}`, {
      id: `m_${id}`,
      method: 'manual',
      status: 'active',
    });
    setPriceTarget(repository, { editionId: `e_${id}`, maxPrice: 5000 });
  }
  createLabel(repository, { name: 'Świat Dysku' });
  addToLabel(repository, 'Świat Dysku', { workIds: ['w1', 'w2', 'w3'] });
  saveMySeries(repository, { labels: ['Świat Dysku'] });
  return repository;
}

test('statuses are set, kept by a bulk mark of the missing ones, and cleared back to missing', () => {
  const repository = world();
  try {
    setCollectionStatus(repository, { workIds: ['w1'], status: 'ordered', note: ' twarda ' });
    const bulk = setCollectionStatus(repository, {
      workIds: ['w1', 'w2'],
      status: 'owned',
      onlyMissing: true,
    });
    assert.equal(bulk.changed, 1);
    assert.deepEqual(
      [bulk.items.w1.status, bulk.items.w1.note, bulk.items.w2.status],
      ['ordered', 'twarda', 'owned'],
    );
    // A status change keeps the note unless one is given.
    const moved = setCollectionStatus(repository, { workIds: ['w1'], status: 'owned' });
    assert.deepEqual([moved.items.w1.status, moved.items.w1.note], ['owned', 'twarda']);
    setCollectionStatus(repository, { workIds: ['w2'], status: null });
    assert.deepEqual([...collectedWorkIds(repository)], ['w1']);
    assert.throws(
      () => setCollectionStatus(repository, { workIds: ['w1'], status: 'mam' }),
      /INVALID_COLLECTION_STATUS/,
    );
    assert.throws(
      () => setCollectionStatus(repository, { workIds: [], status: 'owned' }),
      /INVALID_COLLECTION/,
    );
    assert.throws(
      () => setCollectionStatus(repository, { workIds: ['w1', 'nope'], status: 'skipped' }),
      /WORK_NOT_FOUND/,
    );
    assert.equal(collectedWorkIds(repository).size, 1);
  } finally {
    repository.close();
  }
});

test('progress: skipped books do not count, the finishing cost sums the missing cheapest offers', () => {
  assert.deepEqual(
    seriesProgress([
      { status: 'owned', cheapest: { price: 900 } },
      { status: 'ordered' },
      { status: 'skipped', cheapest: { price: 100 } },
      { status: null, cheapest: { price: 1500 } },
      { status: null, cheapest: null },
    ]),
    {
      total: 4,
      owned: 1,
      ordered: 1,
      skipped: 1,
      missing: 2,
      percent: 50,
      finishCost: 1500,
      missingWithOffer: 1,
      missingWithoutOffer: 1,
    },
  );
  assert.equal(seriesProgress([]).percent, 0);
});

test('a collected book leaves the missing count, the sniper, the deals and the alerts of my series', () => {
  const repository = world();
  try {
    setCollectionStatus(repository, { workIds: ['w1'], status: 'owned' });
    setCollectionStatus(repository, { workIds: ['w2'], status: 'skipped' });
    const overview = mySeriesOverview(repository, { at: AT });
    assert.deepEqual(overview.series[0].books.map((book) => [book.workId, book.status]).sort(), [
      ['w1', 'owned'],
      ['w2', 'skipped'],
      ['w3', null],
    ]);
    const { owned, missing, percent, finishCost } = overview.summary;
    assert.deepEqual([owned, missing, percent, finishCost], [1, 1, 50, 1000]);
    assert.deepEqual(
      overview.recent.map((item) => item.workId),
      ['w3'],
    );
    assert.deepEqual([...mySeriesWantedIds(repository)], ['w3']);
    assert.deepEqual(mySeriesPhrases(repository), ['Równoumagicznienie Pratchett']);
    saveMySeries(repository, { alertsOnlyMine: true });
    assert.deepEqual(
      recordDealAlerts(repository, { at: AT }).map((item) => item.workId),
      ['w3'],
    );
  } finally {
    repository.close();
  }
});

test('alerts only from my series with every book collected: nothing is announced', () => {
  const repository = world();
  try {
    setCollectionStatus(repository, { workIds: ['w1', 'w2', 'w3'], status: 'owned' });
    saveMySeries(repository, { alertsOnlyMine: true });
    assert.deepEqual(recordDealAlerts(repository, { at: AT }), []);
  } finally {
    repository.close();
  }
});

test('HTTP: PUT /api/collection, and „Okazje” of my series leave the books I have', async () => {
  const catalog = createProductionCatalog({ databasePath: ':memory:' });
  world(catalog.repository);
  const server = createLocalAppServer({ catalogProvider: () => catalog });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const put = (body) =>
    fetch(base + '/api/collection', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Origin: base },
      body: JSON.stringify(body),
    });
  try {
    const before = await (await fetch(base + '/api/deals?scope=mine')).json();
    assert.ok(before.items.some((item) => item.workId === 'w1'));
    const saved = await put({ workIds: ['w1'], status: 'owned' });
    assert.equal(saved.status, 200);
    assert.equal((await saved.json()).items.w1.status, 'owned');
    const after = await (await fetch(base + '/api/deals?scope=mine')).json();
    assert.ok(after.items.length > 0);
    assert.ok(after.items.every((item) => item.workId !== 'w1'));
    // Each deal says in which of my series the book is missing.
    assert.ok(after.items.every((item) => item.mySeries?.[0] === 'Świat Dysku'));
    // The shared answer of „Okazje” is not changed by the scoped one.
    const all = await (await fetch(base + '/api/deals')).json();
    assert.ok(all.items.every((item) => item.mySeries === undefined));
    assert.equal((await put({ workIds: ['w1'], status: 'x' })).status, 400);
    assert.equal((await put({ workIds: ['nope'], status: 'owned' })).status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    catalog.close?.();
  }
});

test('„Kupiłem” on a missing book of my series makes it „w drodze”; other statuses and books stay', () => {
  const repository = world();
  try {
    repository.createWork({ id: 'w9', title: 'Diuna', authors: ['Herbert, Frank'] });
    repository.createEdition({ id: 'e_w9', workId: 'w9', title: 'Diuna', publisher: 'X' });
    setCollectionStatus(repository, { workIds: ['w2'], status: 'skipped' });
    assert.equal(markOrderedOnPurchase(repository, ['e_w1', 'e_w2', 'e_w9']), 1);
    const statuses = mySeriesOverview(repository, { at: AT }).series[0].books.map((book) => [
      book.workId,
      book.status,
    ]);
    assert.deepEqual(statuses.sort(), [
      ['w1', 'ordered'],
      ['w2', 'skipped'],
      ['w3', null],
    ]);
    assert.equal(collectedWorkIds(repository).has('w9'), false);
  } finally {
    repository.close();
  }
});

test('HTTP: POST /api/stock of a missing book of my series says the collection changed', async () => {
  const catalog = createProductionCatalog({ databasePath: ':memory:' });
  world(catalog.repository);
  const server = createLocalAppServer({ catalogProvider: () => catalog });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const response = await fetch(base + '/api/stock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: base },
      body: JSON.stringify({ offerId: 'Vinted:w3' }),
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).collection, 1);
    assert.ok(collectedWorkIds(catalog.repository).has('w3'));
  } finally {
    await new Promise((resolve) => server.close(resolve));
    catalog.close?.();
  }
});

test('„Kupuję brakujące do”: a target for each missing book of the series, none for the ones I have', () => {
  const repository = world();
  try {
    setCollectionStatus(repository, { workIds: ['w1'], status: 'owned' });
    const result = setMissingTarget(repository, { label: 'świat dysku', maxPrice: 1200 });
    assert.deepEqual(result, { label: 'Świat Dysku', works: 2, maxPrice: 1200 });
    const targets = repository.database
      .prepare(
        'SELECT work_id AS id, max_price AS price FROM price_targets WHERE active=1 AND work_id IS NOT NULL ORDER BY 1',
      )
      .all()
      .map((row) => [row.id, row.price]);
    assert.deepEqual(targets, [
      ['w2', 1200],
      ['w3', 1200],
    ]);
    assert.throws(
      () => setMissingTarget(repository, { label: 'Nie ma', maxPrice: 1200 }),
      /LABEL_NOT_FOUND/,
    );
    setCollectionStatus(repository, { workIds: ['w2', 'w3'], status: 'owned' });
    assert.throws(
      () => setMissingTarget(repository, { label: 'Świat Dysku', maxPrice: 1200 }),
      /NOTHING_MISSING/,
    );
  } finally {
    repository.close();
  }
});

test('catalogue books of the series by edition metadata, not in the label, are suggested and added with their volume', () => {
  const repository = world();
  try {
    const series = (editionId, name, volume) =>
      repository.database
        .prepare(
          "INSERT INTO edition_series(edition_id, name, normalized_name, kind, volume, source) VALUES (?,?,?,'universe',?,'test')",
        )
        .run(editionId, name, name.toLowerCase().replace('ś', 's'), volume);
    for (const [id, title, volume] of [
      ['w4', 'Mort', 4],
      ['w5', 'Eryk', null],
      ['w6', 'Usunięta', 9],
    ]) {
      repository.createWork({ id, title, authors: ['Pratchett, Terry'] });
      repository.createEdition({ id: `e_${id}`, workId: id, title, publisher: 'X' });
      series(`e_${id}`, 'Świat Dysku', volume);
    }
    series('e_w1', 'Świat Dysku', 1); // already in the label: not suggested
    repository.database
      .prepare('INSERT INTO removed_works(work_id, title, removed_at) VALUES (?,?,?)')
      .run('w6', 'Usunięta', new Date(AT).toISOString());
    assert.deepEqual(seriesCandidates(repository, 'Świat Dysku'), [
      { workId: 'w4', title: 'Mort', volume: 4 },
      { workId: 'w5', title: 'Eryk', volume: null },
    ]);
    assert.equal(mySeriesOverview(repository, { at: AT }).series[0].candidates.length, 2);
    assert.throws(
      () => addSeriesCandidates(repository, { label: 'Świat Dysku', workIds: ['w1'] }),
      /NOT_A_CANDIDATE/,
    );
    assert.deepEqual(
      addSeriesCandidates(repository, { label: 'świat dysku', workIds: ['w4', 'w5'] }),
      {
        label: 'Świat Dysku',
        added: 2,
      },
    );
    const volume = repository.database
      .prepare("SELECT volume FROM work_labels WHERE work_id='w4'")
      .get().volume;
    assert.equal(volume, 4);
    assert.deepEqual(seriesCandidates(repository, 'Świat Dysku'), []);
    // Added books are missing until marked.
    assert.ok(mySeriesWantedIds(repository).has('w4'));
  } finally {
    repository.close();
  }
});

test('„Kup kilka naraz”: a seller with 2+ missing books, the cheapest offer per book, owned books left out', () => {
  const repository = world();
  try {
    const add = (id, workId, price, seller) => {
      repository.upsertOffer({
        id,
        source: 'Vinted',
        normalizedUrl: `https://www.vinted.pl/items/${id}`,
        originalTitle: id,
        currentPrice: price,
        conditionClass: 'good',
        availability: 'available',
        firstSeenAt: new Date(AT).toISOString(),
        sellerId: seller,
      });
      repository.assignOfferToEdition(id, `e_${workId}`, {
        id: `m_${id}`,
        method: 'manual',
        status: 'active',
      });
    };
    add('a1', 'w1', 900, 'S1');
    add('a2', 'w2', 700, 'S1');
    add('a3', 'w2', 600, 'S1');
    add('a4', 'w3', 500, 'S1');
    add('b1', 'w3', 400, 'S2');
    const [first, ...rest] = missingBySeller(repository);
    assert.equal(rest.length, 0);
    assert.deepEqual(
      [first.sellerId, first.books.map((book) => [book.workId, book.price]), first.total],
      [
        'S1',
        [
          ['w3', 500],
          ['w2', 600],
          ['w1', 900],
        ],
        2000,
      ],
    );
    setCollectionStatus(repository, { workIds: ['w1', 'w2'], status: 'owned' });
    assert.deepEqual(missingBySeller(repository), []);
  } finally {
    repository.close();
  }
});

test('„Najbardziej chcę”: newest mark first, the sniper asks them first, deals are marked', () => {
  const repository = world();
  try {
    assert.throws(() => setPriority(repository, { workId: 'w1' }), /INVALID_PRIORITY/);
    setPriority(repository, { workId: 'w3', on: true });
    setPriority(repository, { workId: 'w2', on: true });
    assert.deepEqual(priorityWorkIds(repository), ['w2', 'w3']);
    assert.deepEqual(mySeriesPhrases(repository), [
      'Blask fantastyczny',
      'Równoumagicznienie Pratchett',
      'Kolor magii',
    ]);
    const overview = mySeriesOverview(repository, { at: AT });
    assert.deepEqual(
      overview.series[0].books
        .filter((book) => book.priority)
        .map((book) => book.workId)
        .sort(),
      ['w2', 'w3'],
    );
    assert.equal(overview.summary.priority, 2);
    const deals = dealsForWorks(
      { items: [{ workId: 'w2' }, { workId: 'w1' }], near: [] },
      new Set(['w1', 'w2']),
      new Map([
        ['w1', { series: ['S'] }],
        ['w2', { series: ['S'] }],
      ]),
      new Set(priorityWorkIds(repository)),
    );
    assert.deepEqual(
      deals.items.map((item) => [item.workId, Boolean(item.myPriority)]),
      [
        ['w2', true],
        ['w1', false],
      ],
    );
    setPriority(repository, { workId: 'w2', on: false });
    assert.deepEqual(priorityWorkIds(repository), ['w3']);
    repository.createWork({ id: 'w9', title: 'Diuna', authors: [] });
    assert.throws(() => setPriority(repository, { workId: 'w9', on: true }), /NOT_IN_MY_SERIES/);
  } finally {
    repository.close();
  }
});
