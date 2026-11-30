import assert from 'node:assert/strict';
import test from 'node:test';

import { SqliteCatalogRepository } from '../src/sqlite-catalog-repository.mjs';
import { createLocalAppServer } from '../src/local-app.mjs';
import { createProductionCatalog } from '../src/catalog-production.mjs';
import { addToLabel, createLabel, deleteLabel } from '../src/label-collections.mjs';
import {
  dealsForWorks,
  getMySeries,
  mySeriesOverview,
  mySeriesWorkIds,
  saveMySeries,
} from '../src/my-series.mjs';

function catalogue() {
  const repository = new SqliteCatalogRepository(':memory:');
  for (const id of ['w1', 'w2', 'w3']) {
    repository.createWork({ id, title: `Tom ${id}`, authors: ['Autor'] });
    repository.createEdition({ id: `e_${id}`, workId: id, title: `Tom ${id}`, language: 'pl' });
  }
  createLabel(repository, { name: 'Duchy Gaunta' });
  createLabel(repository, { name: 'Inne' });
  addToLabel(repository, 'Duchy Gaunta', { workIds: ['w1', 'w2'] });
  addToLabel(repository, 'Inne', { workIds: ['w3'] });
  return repository;
}

test('nothing is chosen at first; the choice is saved, any spelling, without duplicates', () => {
  const repository = catalogue();
  assert.deepEqual(getMySeries(repository).chosen, []);
  assert.equal(mySeriesWorkIds(repository).size, 0);
  const saved = saveMySeries(repository, { labels: ['duchy gaunta', 'Duchy Gaunta'] });
  assert.deepEqual(saved.chosen, ['Duchy Gaunta']);
  assert.deepEqual(saved.labels.map((item) => [item.label, item.chosen]).sort(), [
    ['Duchy Gaunta', true],
    ['Inne', false],
  ]);
  assert.deepEqual([...mySeriesWorkIds(repository)].sort(), ['w1', 'w2']);
});

test('an unknown label is refused and a deleted one drops out of the choice', () => {
  const repository = catalogue();
  assert.throws(() => saveMySeries(repository, { labels: ['Nie ma'] }), /LABEL_NOT_FOUND/);
  assert.throws(() => saveMySeries(repository, {}), /INVALID_MY_SERIES/);
  saveMySeries(repository, { labels: ['Inne', 'Duchy Gaunta'] });
  deleteLabel(repository, 'Inne');
  assert.deepEqual(getMySeries(repository).chosen, ['Duchy Gaunta']);
  assert.deepEqual([...mySeriesWorkIds(repository)].sort(), ['w1', 'w2']);
});

test('overview: the market of each chosen label in the chosen order, with a summary', () => {
  const repository = catalogue();
  repository.upsertOffer({
    id: 'o1',
    source: 'Vinted',
    normalizedUrl: 'https://example.test/o1',
    originalTitle: 'Tom w1',
    currentPrice: 1500,
    conditionClass: 'good',
    availability: 'available',
  });
  repository.assignOfferToEdition('o1', 'e_w1', { id: 'm1', method: 'manual', status: 'active' });
  saveMySeries(repository, { labels: ['Inne', 'Duchy Gaunta'] });
  const overview = mySeriesOverview(repository);
  assert.deepEqual(
    overview.series.map((item) => item.label),
    ['Inne', 'Duchy Gaunta'],
  );
  assert.deepEqual(overview.summary, {
    series: 2,
    books: 3,
    withOffer: 1,
    belowWorth: 0,
    owned: 0,
    ordered: 0,
    missing: 3,
    percent: 0,
    finishCost: 1500,
    missingWithoutOffer: 2,
    priority: 0,
  });
  assert.equal(overview.series[1].books[0].cheapest.price, 1500);
});

test('deals of my series: other books left out and the counts counted again, the input untouched', () => {
  const deals = {
    items: [
      { offerId: 'a', workId: 'w1', hidden: false },
      { offerId: 'b', workId: 'w9', hidden: false },
      { offerId: 'c', workId: 'w2', hidden: true, triage: { state: 'snoozed' } },
    ],
    near: [
      { offerId: 'd', workId: 'w9' },
      { offerId: 'e', workId: 'w1' },
    ],
    triage: { counts: { new: 2, snoozed: 1, seen: 0, dismissed: 0 }, reactionMedianMinutes: 7 },
  };
  const mine = dealsForWorks(deals, new Set(['w1', 'w2']));
  assert.deepEqual(
    mine.items.map((item) => item.offerId),
    ['a', 'c'],
  );
  assert.deepEqual(
    mine.near.map((item) => item.offerId),
    ['e'],
  );
  assert.deepEqual(mine.triage, {
    counts: { new: 1, snoozed: 1, seen: 0, dismissed: 0 },
    reactionMedianMinutes: 7,
  });
  assert.equal(deals.items.length, 3);
});

test('HTTP: choice, overview and „Okazje” of my series', async () => {
  const catalog = createProductionCatalog({ databasePath: ':memory:' });
  const server = createLocalAppServer({ catalogProvider: () => catalog });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (path, method = 'GET', body) => {
    const response = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', Origin: base },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: await response.json() };
  };
  try {
    catalog.repository.createWork({ id: 'w', title: 'Tom', authors: [] });
    await call('/api/catalog/labels', 'POST', { name: 'Seria' });
    await call('/api/catalog/labels/Seria/works', 'POST', { workIds: ['w'] });
    assert.deepEqual((await call('/api/my-series')).body.chosen, []);
    const saved = await call('/api/my-series', 'PUT', { labels: ['Seria'] });
    assert.equal(saved.status, 200);
    assert.deepEqual(saved.body.chosen, ['Seria']);
    assert.equal((await call('/api/my-series', 'PUT', { labels: ['Nope'] })).status, 404);
    const overview = await call('/api/my-series/overview');
    assert.equal(overview.body.summary.books, 1);
    const deals = await call('/api/deals?scope=mine');
    assert.equal(deals.status, 200);
    assert.equal(deals.body.scope, 'mine');
    assert.deepEqual(deals.body.items, []);
    assert.equal((await call('/api/deals')).body.scope, undefined);
    // The owner's own series keep their own routes.
    assert.equal((await call('/api/catalog/my-series')).status, 200);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    catalog.close?.();
  }
});
