import assert from 'node:assert/strict';
import test from 'node:test';

import {
  addCopy,
  collectionDetail,
  collectorShelf,
  createCollection,
  linkWork,
} from '../src/collector.mjs';
import {
  recordShelfValue,
  shelfValueTrend,
  valuePoints,
  valueTrend,
  VALUE_KEY,
} from '../src/collector-value.mjs';
import { SqliteCatalogRepository } from '../src/sqlite-catalog-repository.mjs';

const DAY = 86_400_000;
const AT = Date.parse('2026-11-29T12:00:00Z');
const day = (/** @type {number} */ offset) => () => new Date(AT + offset * DAY);

test('one point a day, the same day replaced, 400 days kept, malformed rows skipped', () => {
  const repository = new SqliteCatalogRepository(':memory:');
  try {
    recordShelfValue(
      repository,
      { value: 1000, owned: 1, spent: 500, finish: 9000 },
      { now: day(-500) },
    );
    recordShelfValue(
      repository,
      { value: 2000, owned: 2, spent: 900, finish: 8000 },
      { now: day(-40) },
    );
    recordShelfValue(
      repository,
      { value: 2500, owned: 3, spent: 900, finish: 7000 },
      { now: day(0) },
    );
    recordShelfValue(
      repository,
      { value: 2600, owned: 3, spent: 900, finish: 7000 },
      { now: day(0) },
    );
    const trend = shelfValueTrend(repository);
    assert.deepEqual(
      trend.points.map((point) => [point.day, point.value, point.owned]),
      [
        ['2026-10-20', 2000, 2],
        ['2026-11-29', 2600, 3],
      ],
    );
    assert.deepEqual([trend.change, trend.since], [600, '2026-10-20']);
    repository.database
      .prepare('UPDATE app_preferences SET value_json=? WHERE key=?')
      .run(
        JSON.stringify({ '2026-11-01': [1, 2, 3, 4], x: [1, 2, 3, 4], '2026-11-02': 'no' }),
        VALUE_KEY,
      );
    assert.deepEqual(
      shelfValueTrend(repository).points.map((point) => point.day),
      ['2026-11-01'],
    );
  } finally {
    repository.close();
  }
});

test('the change is against the last point at least 30 days old, else the first; none with one point', () => {
  const points = valuePoints({
    '2026-10-01': [100, 1, 0, 0],
    '2026-10-29': [300, 2, 0, 0],
    '2026-11-20': [400, 3, 0, 0],
    '2026-11-29': [450, 3, 0, 0],
  });
  assert.deepEqual(valueTrend(points), { points, change: 150, since: '2026-10-29' });
  assert.deepEqual(valueTrend(points.slice(2)).change, 50);
  assert.deepEqual(valueTrend(points.slice(3)), {
    points: points.slice(3),
    change: null,
    since: null,
  });
  assert.deepEqual(valueTrend([]), { points: [], change: null, since: null });
});

test('opening the shelf records the day; no point for an empty shelf or owned volumes without a valuation', () => {
  const repository = new SqliteCatalogRepository(':memory:');
  try {
    assert.equal(collectorShelf(repository, { at: AT }).valueTrend.points.length, 0);
    repository.createWork({ id: 'w1', title: 'Tom 1', authors: ['A'] });
    const { id } = createCollection(repository, { name: 'Seria', text: '1. Tom 1\n2. Tom 2' });
    assert.deepEqual(
      collectorShelf(repository, { at: AT }).valueTrend.points.map((point) => [
        point.day,
        point.owned,
        point.finish,
      ]),
      [['2026-11-29', 0, 0]],
    );
    const [first] = collectionDetail(repository, id, { at: AT }).volumes;
    linkWork(repository, first.id, { workId: 'w1' });
    addCopy(repository, first.id, { status: 'owned', pricePaid: 2000 });
    // The owned volume has no offers, so no valuation: the next day records nothing.
    assert.equal(collectorShelf(repository, { at: AT + DAY }).valueTrend.points.length, 1);
  } finally {
    repository.close();
  }
});

test('the day is the Polish calendar day; owned volumes valued at 0 zł make no point', () => {
  const repository = new SqliteCatalogRepository(':memory:');
  try {
    // 23:30 UTC on 29 Nov is 00:30 on 30 Nov in Warsaw.
    recordShelfValue(
      repository,
      { value: 100, owned: 1, spent: 0, finish: 0 },
      { now: () => new Date('2026-11-29T23:30:00Z') },
    );
    recordShelfValue(
      repository,
      { value: 0, owned: 2, spent: 0, finish: 0 },
      { now: () => new Date('2026-12-01T10:00:00Z') },
    );
    assert.deepEqual(
      shelfValueTrend(repository).points.map((point) => [point.day, point.value]),
      [['2026-11-30', 100]],
    );
  } finally {
    repository.close();
  }
});
