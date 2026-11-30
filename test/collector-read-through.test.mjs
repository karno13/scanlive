import assert from 'node:assert/strict';
import test from 'node:test';

import {
  collectionDetail,
  collectorHistory,
  createCollection,
  updateVolume,
} from '../src/collector.mjs';
import { readThrough, readingStreak, setReading } from '../src/collector-reading.mjs';
import { SqliteCatalogRepository } from '../src/sqlite-catalog-repository.mjs';

const AT = Date.parse('2026-11-28T12:00:00Z');
const now = () => new Date(AT);
const row = (number, reading, extra = {}) => ({
  id: `v${number}`,
  number,
  state: 'missing',
  reading,
  ...extra,
});
const read = (startedOn, finishedOn) => ({ status: 'read', startedOn, finishedOn });

test('przeczytane od A do Z (pure): all but the skipped volumes read, two at least, the first and the last day', () => {
  assert.deepEqual(
    readThrough([
      row(1, read('2026-01-02', '2026-01-10')),
      row(2, read(null, '2026-03-05')),
      row(3, read('2026-02-01', '2026-02-20')),
    ]),
    {
      volumes: 3,
      firstOn: '2026-01-02',
      lastOn: '2026-03-05',
    },
  );
  // A skipped volume does not count; a volume still being read does.
  assert.equal(
    readThrough([
      row(1, read(null, '2026-01-10')),
      row(2, null, { state: 'skipped' }),
      row(3, read(null, '2026-02-01')),
    ]).volumes,
    2,
  );
  assert.equal(
    readThrough([row(1, read(null, '2026-01-10')), row(2, { status: 'reading' })]),
    null,
  );
  assert.equal(readThrough([row(1, read(null, '2026-01-10'))]), null);
  assert.equal(readThrough([]), null);
  // A volume read without any day: counted, no dates.
  assert.deepEqual(readThrough([row(1, read(null, null)), row(2, read(null, null))]), {
    volumes: 2,
    firstOn: null,
    lastOn: null,
  });
});

test('czytaj dalej: the next volume carries its state and the cheapest offer', () => {
  const streak = readingStreak([
    row(1, read(null, '2026-01-10')),
    row(2, null, {
      title: 'Dwa',
      cheapest: { price: 2500, url: 'https://x.test/o', source: 'vinted' },
    }),
  ]);
  assert.deepEqual(
    [streak.next.state, streak.next.owned, streak.next.offer],
    ['missing', false, { price: 2500, url: 'https://x.test/o', source: 'vinted' }],
  );
  const owned = readingStreak([row(1, read(null, '2026-01-10')), row(2, null, { state: 'owned' })]);
  assert.deepEqual([owned.next.owned, owned.next.offer], [true, null]);
});

test('przeczytane od A do Z: the collection and its sub-series appear in the detail and in the history', () => {
  const repository = new SqliteCatalogRepository(':memory:');
  try {
    const { id } = createCollection(repository, {
      name: 'Gaunt',
      text: `1. Prolog
2. Drugi
### Duchy
10. Ten
11. Jedenasty
### Imperium
20. Dwudziesty
21. Dwudziesty pierwszy`,
    });
    const volumes = () => collectionDetail(repository, id, { at: AT }).volumes;
    const byNumber = (number) => volumes().find((volume) => volume.number === number).id;
    const finish = (number, day, started) =>
      setReading(
        repository,
        byNumber(number),
        { status: 'read', finishedOn: day, startedOn: started },
        { now },
      );
    finish(10, '2026-03-01', '2026-02-20');
    finish(11, '2026-04-01');
    let reading = collectionDetail(repository, id, { at: AT }).reading;
    assert.equal(reading.through, null);
    assert.deepEqual(reading.sectionsThrough, [
      { section: 'Duchy', volumes: 2, firstOn: '2026-02-20', lastOn: '2026-04-01' },
    ]);
    assert.deepEqual(
      collectorHistory(repository, { at: AT }).reading.through.map((item) => [
        item.collection,
        item.section,
        item.volumes,
      ]),
      [['Gaunt', 'Duchy', 2]],
    );

    finish(20, '2026-05-01');
    finish(21, '2026-06-01');
    finish(1, '2026-07-01');
    // One volume is still unread: only the sub-series; skipping it completes the collection.
    reading = collectionDetail(repository, id, { at: AT }).reading;
    assert.equal(reading.through, null);
    assert.equal(reading.sectionsThrough.length, 2);
    updateVolume(repository, byNumber(2), { skipped: true });
    reading = collectionDetail(repository, id, { at: AT }).reading;
    assert.deepEqual(reading.through, { volumes: 5, firstOn: '2026-02-20', lastOn: '2026-07-01' });
    const list = collectorHistory(repository, { at: AT }).reading.through;
    assert.deepEqual(
      list.map((item) => item.section),
      [null, 'Duchy', 'Imperium'],
    );
    assert.equal(list[0].collectionId, id);
  } finally {
    repository.close?.();
  }
});
