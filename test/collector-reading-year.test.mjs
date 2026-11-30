import assert from 'node:assert/strict';
import test from 'node:test';

import { apiRoute } from '../src/api-routes.mjs';
import { collectionDetail, collectorWantedWorkIds, createCollection } from '../src/collector.mjs';
import { setReading } from '../src/collector-reading.mjs';
import {
  readingGoals,
  readingPace,
  readingYear,
  setReadingGoal,
} from '../src/collector-reading-year.mjs';
import { SqliteCatalogRepository } from '../src/sqlite-catalog-repository.mjs';

const AT = Date.parse('2026-11-28T12:00:00Z');
const LIST = `1. Pierwszy
2. Drugi
3. Trzeci
4. Czwarty`;

test('rok w książkach: the goal per year, the pace and forecast, the wall of the year with the best book, the busiest month and the top collection', async () => {
  const repository = new SqliteCatalogRepository(':memory:');
  const now = () => new Date(AT);
  try {
    const { id } = createCollection(repository, { name: 'WH', text: LIST });
    const [v1, v2, v3, v4] = collectionDetail(repository, id, { at: AT }).volumes.map(
      (volume) => volume.id,
    );
    setReading(repository, v1, { status: 'read', finishedOn: '2026-03-02', rating: 4 }, { now });
    setReading(repository, v2, { status: 'read', finishedOn: '2026-03-20', rating: 5 }, { now });
    setReading(repository, v3, { status: 'read', finishedOn: '2026-10-05' }, { now });
    setReading(repository, v4, { status: 'read', finishedOn: '2025-12-31', rating: 2 }, { now });

    // Without a goal: the summary is there, the pace is not about a goal.
    let year = readingYear(repository, undefined, { now, at: AT });
    assert.equal(year.year, 2026);
    assert.deepEqual(year.years, [2026, 2025]);
    assert.equal(year.goal, null);
    assert.equal(year.percent, null);
    assert.equal(year.read, 3);
    assert.equal(year.average, 4.5);
    assert.deepEqual(
      year.books.map((book) => book.number),
      [1, 2, 3],
    );
    assert.equal(year.best.number, 2);
    assert.deepEqual(year.busiest, { month: '2026-03', read: 2 });
    assert.deepEqual(year.topCollection, { id, name: 'WH', read: 3 });
    assert.equal(year.months.length, 12);

    // A goal: day 332 of 365; expected 24 * 332 / 365 = 22, forecast 3 / 332 * 365 = 3.
    assert.deepEqual(setReadingGoal(repository, 2026, 24, { now }), { year: '2026', goal: 24 });
    year = readingYear(repository, 2026, { now, at: AT });
    assert.equal(year.goal, 24);
    assert.equal(year.percent, 13);
    assert.equal(year.pace.day, 332);
    assert.equal(year.pace.expected, 22);
    assert.equal(year.pace.ahead, -19);
    assert.equal(year.pace.forecast, 3);
    assert.equal(year.pace.left, 21);

    // A past year is finished; a future one has no pace.
    const past = readingYear(repository, 2025, { now, at: AT });
    assert.equal(past.read, 1);
    assert.equal(past.goal, null);
    assert.equal(past.pace.finished, true);
    assert.equal(readingPace(0, 5, 2027, new Date(AT)), null);
    const midYear = readingPace(10, 12, 2026, new Date('2026-07-02T00:00:00Z'));
    assert.deepEqual(
      [midYear.day, midYear.expected, midYear.ahead, midYear.forecast],
      [183, 6, 4, 20],
    );

    // The goal is removed with an empty target and refused when wrong.
    assert.deepEqual(readingGoals(repository), { 2026: 24 });
    setReadingGoal(repository, 2026, '', { now });
    assert.deepEqual(readingGoals(repository), {});
    assert.throws(() => setReadingGoal(repository, 2026, 0.5, { now }), /INVALID_GOAL/);
    assert.throws(() => setReadingGoal(repository, 2026, 5000, { now }), /INVALID_GOAL/);
    assert.throws(() => setReadingGoal(repository, 'x', 5, { now }), /INVALID_YEAR/);
    assert.throws(() => readingYear(repository, 'abc', { now }), /INVALID_YEAR/);

    // The routes; reading never changes what the hunt wants.
    const wanted = [...collectorWantedWorkIds(repository)];
    const put = await apiRoute({
      repo: repository,
      method: 'PUT',
      path: '/api/collector/reading-goal',
      input: { year: 2025, target: 12 },
    });
    assert.deepEqual(put, { year: '2025', goal: 12 });
    const got = await apiRoute({
      repo: repository,
      method: 'GET',
      path: '/api/collector/reading-year',
      query: { year: '2025' },
    });
    assert.equal(got.goal, 12);
    assert.deepEqual([...collectorWantedWorkIds(repository)], wanted);
  } finally {
    repository.close?.();
  }
});
