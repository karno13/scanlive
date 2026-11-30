import assert from 'node:assert/strict';
import test from 'node:test';

import { recordDealAlerts } from '../src/deal-alerts.mjs';
import { addToLabel, createLabel } from '../src/label-collections.mjs';
import { getMySeries, mySeriesPhrases, recentOffers, saveMySeries } from '../src/my-series.mjs';
import { setPhraseDisabled } from '../src/phrase-stats.mjs';
import { setPriceTarget } from '../src/price-targets.mjs';
import {
  createScanScheduler,
  getScanSchedule,
  saveSniper,
  SNIPER_BATCH,
  SNIPER_MINE_SLOTS,
} from '../src/scan-schedule.mjs';
import { SqliteCatalogRepository } from '../src/sqlite-catalog-repository.mjs';
import { STREAM_SLOTS } from '../src/vinted-stream.mjs';

const AT = Date.parse('2026-11-28T12:00:00Z');

/** Two works under the owner's target (both deals), one in the label „Świat Dysku”. */
function world() {
  const repository = new SqliteCatalogRepository(':memory:');
  const books = [
    ['w1', 'Mort', 'Pratchett, Terry'],
    ['w2', 'Kolor magii. Świat Dysku tom 1', 'Pratchett, Terry'],
    ['w3', 'Diuna', 'Herbert, Frank'],
  ];
  for (const [id, title, author] of books) {
    repository.createWork({ id, title, authors: [author] });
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
  addToLabel(repository, 'Świat Dysku', { workIds: ['w2', 'w1'] });
  return repository;
}

test('sniper phrases of my series: the label order, one per phrase, none without a choice', () => {
  const repository = world();
  try {
    assert.deepEqual(mySeriesPhrases(repository), []);
    saveMySeries(repository, { labels: ['Świat Dysku'] });
    assert.deepEqual(mySeriesPhrases(repository), ['Kolor magii', 'Mort Pratchett']);
  } finally {
    repository.close();
  }
});

test('the alert switch is saved on its own and keeps the chosen series', () => {
  const repository = world();
  try {
    saveMySeries(repository, { labels: ['Świat Dysku'] });
    assert.equal(getMySeries(repository).alertsOnlyMine, false);
    const saved = saveMySeries(repository, { alertsOnlyMine: true });
    assert.equal(saved.alertsOnlyMine, true);
    assert.deepEqual(saved.chosen, ['Świat Dysku']);
    assert.throws(() => saveMySeries(repository, { alertsOnlyMine: 'tak' }), /INVALID_MY_SERIES/);
    assert.throws(() => saveMySeries(repository, {}), /INVALID_MY_SERIES/);
  } finally {
    repository.close();
  }
});

test('alerts only from my series: other books are not announced; no series = everything', () => {
  const repository = world();
  try {
    saveMySeries(repository, { alertsOnlyMine: true });
    // No series chosen yet: the switch does not silence the alerts.
    assert.equal(recordDealAlerts(repository, { at: AT }).length, 3);
  } finally {
    repository.close();
  }
  const mine = world();
  try {
    saveMySeries(mine, { labels: ['Świat Dysku'], alertsOnlyMine: true });
    const announced = recordDealAlerts(mine, { at: AT }).map((item) => item.workId);
    assert.deepEqual(announced.sort(), ['w1', 'w2']);
    // Switched off later: the other deal (still recent) is announced then.
    saveMySeries(mine, { alertsOnlyMine: false });
    assert.deepEqual(
      recordDealAlerts(mine, { at: AT }).map((item) => item.workId),
      ['w3'],
    );
  } finally {
    mine.close();
  }
});

test('my series take SNIPER_MINE_SLOTS of every batch in turn; a switched-off phrase stays off', async () => {
  const repo = new SqliteCatalogRepository(':memory:');
  saveSniper(repo, { enabled: true, everyMinutes: 20 });
  setPhraseDisabled(repo, 'Wyłączona', true);
  const calls = [];
  let clock = AT;
  const mine = ['Mort Pratchett', 'Kolor magii', 'Wyłączona', 'Straż! Straż!'];
  const scheduler = createScanScheduler({
    getRepository: () => repo,
    runScan: async (input) => (calls.push(input), 200),
    getTargets: () => Array.from({ length: 14 }, (_, i) => ({ phrase: `Tytuł ${i}` })),
    getBoostTargets: () => [],
    getPriorityPhrases: () => [],
    getYieldTargets: () => [],
    getIsbnTargets: () => [],
    getMinePhrases: () => mine,
    now: () => clock,
  });
  try {
    for (let run = 0; run < 3; run++) {
      await scheduler.tick();
      clock += 20 * 60_000;
    }
    assert.ok(calls.every((call) => call.queries.length === SNIPER_BATCH));
    const asked = calls.map((call) => call.queries.filter((phrase) => mine.includes(phrase)));
    assert.ok(asked.every((list) => list.length === SNIPER_MINE_SLOTS));
    assert.deepEqual(asked, [
      ['Mort Pratchett', 'Kolor magii'],
      ['Straż! Straż!', 'Mort Pratchett'],
      ['Kolor magii', 'Straż! Straż!'],
    ]);
    assert.equal(getScanSchedule(repo).sniper.mineCursor, 0);
  } finally {
    repo.close();
  }
});

test('stream: a new listing of my series is scanned in this tick, ahead of the others', async () => {
  const repo = new SqliteCatalogRepository(':memory:');
  saveSniper(repo, { enabled: true, everyMinutes: 20 });
  const calls = [];
  const others = Array.from({ length: STREAM_SLOTS + 2 }, (_, i) => `Dzieło ${i}`);
  const scheduler = createScanScheduler({
    getRepository: () => repo,
    runScan: async (input) => (calls.push(input), 200),
    getTargets: () => Array.from({ length: 14 }, (_, i) => ({ phrase: `Tytuł ${i}` })),
    getBoostTargets: () => [],
    getPriorityPhrases: () => [],
    getYieldTargets: () => [],
    getIsbnTargets: () => [],
    getMinePhrases: () => ['Kolor magii', 'Mort Pratchett'],
    readStream: async () => ({ phrases: [...others, 'mort pratchett'], listings: 30, pages: 1 }),
    now: () => AT,
  });
  try {
    await scheduler.tick(); // the sniper batch
    await scheduler.tick(); // the stream
    assert.equal(calls[1].queries.length, STREAM_SLOTS);
    assert.deepEqual(calls[1].queries.slice(0, 2), ['mort pratchett', 'Dzieło 0']);
    assert.ok(
      getScanSchedule(repo).sniper.lastStream.pending.includes(`Dzieło ${STREAM_SLOTS - 1}`),
    );
  } finally {
    repo.close();
  }
});

test('recent offers of my series: last 7 days, buyable, newest first, other books left out', () => {
  const repository = world();
  try {
    assert.deepEqual(recentOffers(repository, { at: AT }), []);
    saveMySeries(repository, { labels: ['Świat Dysku'] });
    repository.database
      .prepare("UPDATE offers SET first_seen_at=? WHERE id='Vinted:w1'")
      .run(new Date(AT - 2 * 3_600_000).toISOString());
    repository.upsertOffer({
      id: 'Vinted:old',
      source: 'Vinted',
      normalizedUrl: 'https://www.vinted.pl/items/9-old',
      originalTitle: 'Mort',
      currentPrice: 900,
      conditionClass: 'good',
      availability: 'available',
      firstSeenAt: new Date(AT - 8 * 86_400_000).toISOString(),
    });
    repository.assignOfferToEdition('Vinted:old', 'e_w1', {
      id: 'm_old',
      method: 'manual',
      status: 'active',
    });
    const recent = recentOffers(repository, { at: AT });
    assert.deepEqual(
      recent.map((item) => [item.workId, item.price, item.label]),
      [
        ['w2', 1000, 'Świat Dysku'],
        ['w1', 1000, 'Świat Dysku'],
      ],
    );
    repository.database.prepare("UPDATE offers SET availability='sold' WHERE id='Vinted:w2'").run();
    assert.deepEqual(
      recentOffers(repository, { at: AT }).map((item) => item.workId),
      ['w1'],
    );
  } finally {
    repository.close();
  }
});
