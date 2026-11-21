import assert from 'node:assert/strict';
import test from 'node:test';

import {
  inflowCounts,
  MAX_INTERVAL,
  MIN_INTERVAL,
  SLOTS,
  slotOf,
  sniperIntervals,
  sniperProfile,
} from '../inflow-profile.mjs';
import { getScanSchedule, nextSniperRunAt, saveSniper } from '../scan-schedule.mjs';
import { SqliteCatalogRepository } from '../sqlite-catalog-repository.mjs';

/** Local-time date builder: the profile works in the machine's own hours. */
const local = (day, hour, minute = 0) => new Date(2026, 10, day, hour, minute, 0).getTime();
const AT = local(28, 12);

/** Offers first seen over the last 20 days: many in the evening (18-21), a few in the night. */
function evenings(repository) {
  let n = 0;
  const add = (time) =>
    repository.upsertOffer({
      id: `o${n++}`,
      source: 'Vinted',
      normalizedUrl: `https://example.test/${n}`,
      originalTitle: 'Mort',
      currentPrice: 2000,
      firstSeenAt: new Date(time).toISOString(),
    });
  for (let day = 8; day <= 27; day++) {
    for (let i = 0; i < 16; i++) add(local(day, 18 + (i % 4), (i * 7) % 60));
    add(local(day, 3));
  }
}
const scansPerWeek = (intervals) => intervals.reduce((sum, minutes) => sum + 60 / minutes, 0);

test('a known evening peak gets the shortest interval, the night the longest, all within bounds', () => {
  const repository = new SqliteCatalogRepository(':memory:');
  try {
    evenings(repository);
    const profile = sniperProfile(repository, 20, { at: AT });
    assert.equal(profile.enough, true);
    assert.equal(profile.intervals.length, SLOTS);
    for (const minutes of profile.intervals)
      assert.ok(minutes >= MIN_INTERVAL && minutes <= MAX_INTERVAL);
    // Every weekday: 19:00 is the peak, 05:00 the quiet.
    for (let day = 0; day < 7; day++) {
      assert.equal(profile.intervals[day * 24 + 19], MIN_INTERVAL);
      assert.equal(profile.intervals[day * 24 + 5], MAX_INTERVAL);
    }
    // The weekly number of scans does not exceed the fixed interval's.
    assert.ok(scansPerWeek(profile.intervals) <= SLOTS * (60 / 20) + 1e-9);
  } finally {
    repository.close();
  }
});

test('too little history gives the fixed interval everywhere', () => {
  const repository = new SqliteCatalogRepository(':memory:');
  try {
    // Plenty of offers but only three days of them: not enough to trust a pattern.
    for (let i = 0; i < 300; i++)
      repository.upsertOffer({
        id: `s${i}`,
        source: 'Vinted',
        normalizedUrl: `https://example.test/s${i}`,
        originalTitle: 'Mort',
        currentPrice: 2000,
        firstSeenAt: new Date(local(25 + (i % 3), 19)).toISOString(),
      });
    const profile = sniperProfile(repository, 30, { at: AT });
    assert.equal(profile.enough, false);
    assert.deepEqual(profile.intervals, new Array(SLOTS).fill(30));
    assert.deepEqual(sniperIntervals(new Array(SLOTS).fill(0), 20), new Array(SLOTS).fill(20));
  } finally {
    repository.close();
  }
});

test('for any pattern the intervals stay within bounds and the weekly budget never grows', () => {
  let seed = 11;
  const random = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (const base of [15, 20, 30, 60])
    for (let round = 0; round < 25; round++) {
      const counts = Array.from({ length: SLOTS }, () => Math.floor(random() ** 3 * 100));
      const intervals = sniperIntervals(counts, base);
      for (const minutes of intervals)
        assert.ok(minutes >= MIN_INTERVAL && minutes <= MAX_INTERVAL);
      assert.ok(
        scansPerWeek(intervals) <= SLOTS * (60 / base) + 1e-9,
        `base ${base}, round ${round}`,
      );
    }
  assert.equal(inflowCounts(new SqliteCatalogRepository(':memory:'), { at: AT }).offers, 0);
});

test('the next sniper run follows the interval of the hour of the last run; non-adaptive stays fixed', () => {
  const repository = new SqliteCatalogRepository(':memory:');
  try {
    evenings(repository);
    saveSniper(repository, { enabled: true, everyMinutes: 20, adaptive: true }, AT);
    const schedule = getScanSchedule(repository);
    assert.equal(schedule.sniper.adaptive, true);
    assert.equal(schedule.sniper.profile.intervals.length, SLOTS);
    const peak = local(30, 19, 10);
    const quiet = local(30, 5, 10);
    const at = (lastRunAt) => ({
      sniper: { ...schedule.sniper, lastRunAt: new Date(lastRunAt).toISOString() },
    });
    assert.equal(nextSniperRunAt(at(peak)), peak + 15 * 60_000);
    assert.equal(nextSniperRunAt(at(quiet)), quiet + 60 * 60_000);
    // Switched off: the fixed interval again, and the profile is dropped.
    saveSniper(repository, { enabled: true, everyMinutes: 20, adaptive: false }, AT);
    const plain = getScanSchedule(repository);
    assert.equal(plain.sniper.adaptive, false);
    assert.equal(plain.sniper.profile, null);
    assert.equal(
      nextSniperRunAt({ sniper: { ...plain.sniper, lastRunAt: new Date(peak).toISOString() } }),
      peak + 20 * 60_000,
    );
    assert.equal(slotOf(local(30, 19, 10)), new Date(local(30, 19, 10)).getDay() * 24 + 19);
  } finally {
    repository.close();
  }
});
