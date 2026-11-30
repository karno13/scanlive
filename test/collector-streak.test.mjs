import assert from 'node:assert/strict';
import test from 'node:test';

import {
  addCopy,
  collectionDetail,
  collectorHistory,
  collectorShelf,
  createCollection,
} from '../src/collector.mjs';
import { bestStreaks, readingStreak, setReading } from '../src/collector-reading.mjs';
import { SqliteCatalogRepository } from '../src/sqlite-catalog-repository.mjs';

const AT = Date.parse('2026-11-28T12:00:00Z');
const now = () => new Date(AT);
const row = (number, status, finishedOn = null, extra = {}) => ({
  id: `v${number}`,
  number,
  title: `Tom ${number}`,
  section: null,
  state: 'missing',
  reading: status ? { status, finishedOn } : null,
  ...extra,
});

test('seria po kolei (pure): the longest run, the current run holds the last finished volume, the next one after it', () => {
  const rows = [
    row(1, 'read', '2026-01-10'),
    row(2, 'read', '2026-01-20'),
    row(3, 'read', '2026-02-01'),
    row(4, null),
    row(5, 'read', '2026-06-01'),
    row(6, 'read', '2026-06-09'),
    row(7, 'reading'),
    row(8, null, null, { state: 'owned' }),
  ];
  const streak = readingStreak(rows);
  assert.deepEqual(
    [streak.longest.length, streak.longest.from.number, streak.longest.to.number],
    [3, 1, 3],
  );
  assert.deepEqual(
    [streak.current.length, streak.current.from.number, streak.current.to.number],
    [2, 5, 6],
  );
  assert.equal(streak.current.lastFinished, '2026-06-09');
  assert.equal(streak.next.number, 7);
  assert.equal(streak.next.reading, true);
  assert.equal(streak.finished, false);

  // A gap breaks the run; a tie of lengths goes to the one finished later.
  const tie = readingStreak([
    row(1, 'read', '2026-01-01'),
    row(2, 'read', '2026-01-02'),
    row(3, null),
    row(4, 'read', '2026-05-01'),
    row(5, 'read', '2026-05-02'),
  ]);
  assert.equal(tie.longest.from.number, 4);
  assert.deepEqual([tie.current.from.number, tie.next, tie.finished], [4, null, true]);

  // Everything read: no next volume, the run is finished.
  const all = readingStreak([row(1, 'read', '2026-01-01'), row(2, 'read', '2026-01-02')]);
  assert.deepEqual([all.current.length, all.next, all.finished], [2, null, true]);

  // Nothing read: no run at all.
  assert.deepEqual(readingStreak([row(1, null), row(2, 'reading')]), {
    longest: null,
    current: null,
    next: null,
    finished: false,
  });
  assert.deepEqual(bestStreaks([]), { longest: null, current: null });
});

test('seria po kolei: follows the order of the collection (no sub-series first, then the sub-series), skipped volumes are not in it, the history and the shelf carry it', () => {
  const repository = new SqliteCatalogRepository(':memory:');
  try {
    const { id } = createCollection(repository, {
      name: 'Gaunt',
      text: `1. Prolog
2. Drugi
### Duchy
10. Ten
11. Jedenasty
12. Dwunasty
### Imperium
20. Dwudziesty`,
    });
    const volumes = collectionDetail(repository, id, { at: AT }).volumes;
    const byNumber = (number) => volumes.find((volume) => volume.number === number).id;
    // 2, 10 and 11 are read in a row (1 is not): the run 2-10-11 crosses from the plain part into a sub-series only
    // if volume 1 is read too, so 1 stays unread here.
    setReading(repository, byNumber(2), { status: 'read', finishedOn: '2026-02-01' }, { now });
    setReading(repository, byNumber(10), { status: 'read', finishedOn: '2026-03-01' }, { now });
    setReading(repository, byNumber(11), { status: 'read', finishedOn: '2026-04-01' }, { now });
    addCopy(repository, byNumber(12), { status: 'owned' });
    let streak = collectionDetail(repository, id, { at: AT }).reading.streak;
    assert.deepEqual(
      [streak.longest.length, streak.longest.from.number, streak.longest.to.number],
      [3, 2, 11],
    );
    assert.equal(streak.next.number, 12);
    assert.equal(streak.next.owned, true);

    const history = collectorHistory(repository, { at: AT }).reading;
    assert.equal(history.streak.longest.length, 3);
    assert.equal(history.streak.current.collection, 'Gaunt');
    assert.equal(history.streak.current.next.number, 12);
    assert.equal(history.collections[0].streak.longest.length, 3);

    const shelf = collectorShelf(repository, { at: AT }).reading;
    assert.equal(shelf.streaks.length, 1);
    assert.deepEqual(
      [shelf.streaks[0].collection, shelf.streaks[0].length, shelf.streaks[0].next.number],
      ['Gaunt', 3, 12],
    );

    // The volume in front is read: the run grows to the start and the next one stays the same.
    setReading(repository, byNumber(1), { status: 'read', finishedOn: '2026-05-01' }, { now });
    streak = collectionDetail(repository, id, { at: AT }).reading.streak;
    assert.equal(streak.current.length, 4);
    assert.equal(streak.current.from.number, 1);
    // A single read volume is not a streak on the shelf.
    setReading(repository, byNumber(1), { status: 'unread' }, { now });
    setReading(repository, byNumber(2), { status: 'unread' }, { now });
    setReading(repository, byNumber(10), { status: 'unread' }, { now });
    assert.equal(collectorShelf(repository, { at: AT }).reading.streaks.length, 0);
  } finally {
    repository.close?.();
  }
});
