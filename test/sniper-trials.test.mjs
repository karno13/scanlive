import assert from 'node:assert/strict';
import test from 'node:test';

import {
  readTrialMemory,
  rekeyTrialMemory,
  readTrialStatus,
  recordTrialSearches,
  trialQueue,
  withTrials,
} from '../src/sniper-trials.mjs';
import {
  authorPairs,
  clusterOf,
  marketDiscovery,
  reclusterListings,
} from '../src/market-discovery.mjs';
import { sniperStream } from '../src/vinted-stream.mjs';
import { saveStreamListings } from '../src/vinted-stream.mjs';
import { createScanScheduler, saveSniper, SNIPER_BATCH } from '../src/scan-schedule.mjs';

// The trial slot is off by default since 2026-11-29; these tests switch it on.
process.env.BOOKFLIP_SNIPER_TRIALS = '1';
import { setPhraseDisabled } from '../src/phrase-stats.mjs';
import { SqliteCatalogRepository } from '../src/sqlite-catalog-repository.mjs';

const HOUR = 3_600_000;
const AT = Date.parse('2026-11-27T12:00:00Z');
const cluster = (phrase, count, medianPrice) => ({
  phrase,
  key: phrase.toLowerCase(),
  count,
  medianPrice,
});

function seed(repo, title, count, price = 3000, from = 1) {
  saveStreamListings(
    repo,
    Array.from({ length: count }, (_, index) => ({ id: from + index, title, price })),
    new Date(AT - 3600_000),
  );
}

function recordScan(repo, clock, queries) {
  repo.database
    .prepare('INSERT OR REPLACE INTO scan_runs(scanned_at,summary_json,created_at) VALUES(?,?,?)')
    .run(
      new Date(clock).toISOString(),
      JSON.stringify({
        context: {
          results: queries.map((query) => ({ source: 'Vinted', query, status: 'ok', count: 0 })),
        },
      }),
      new Date(clock).toISOString(),
    );
}

function sniper(repo, state) {
  return createScanScheduler({
    getRepository: () => repo,
    runScan: async (input) => {
      state.calls.push(input);
      recordScan(repo, state.clock, input.queries);
      return 200;
    },
    getTargets: () => Array.from({ length: 14 }, (_, i) => ({ phrase: `Tytuł ${i}` })),
    getBoostTargets: () => [],
    getPriorityPhrases: () => [],
    getYieldTargets: () => [],
    getIsbnTargets: () => [],
    getIsbnRotation: () => ({ total: 0, due: [], waiting: 0, nextAt: null }),
    now: () => state.clock,
  });
}

test('candidates: at least 5 listings, median 20 zł, two words, not switched off', () => {
  const repo = new SqliteCatalogRepository(':memory:');
  try {
    const clusters = [
      cluster('Dwór cierni', 9, 3500),
      cluster('Tania seria', 9, 1500),
      cluster('Rzadka książka', 4, 5000),
      cluster('Wyłączona fraza', 8, 4000),
    ];
    setPhraseDisabled(repo, 'Wyłączona fraza', true);
    const queue = trialQueue(repo, {
      at: AT,
      clusters,
      allow: (phrases) => phrases.filter((phrase) => phrase !== 'Wyłączona fraza'),
    });
    assert.equal(queue.total, 2, 'two clusters pass the count and price rules');
    assert.deepEqual(
      queue.due.map((item) => item.phrase),
      ['Dwór cierni'],
    );
  } finally {
    repo.close();
  }
});

test('a trial phrase takes one slot of the batch; three searches without an assignment drop it for 30 days', async () => {
  const repo = new SqliteCatalogRepository(':memory:');
  try {
    saveSniper(repo, { enabled: true, everyMinutes: 20 });
    seed(repo, 'Dwór cierni i róż', 6);
    const state = { calls: [], clock: AT };
    const scheduler = sniper(repo, state);
    await scheduler.tick();
    const first = state.calls.at(-1).queries;
    assert.equal(first.length, SNIPER_BATCH, 'the batch keeps its size');
    assert.equal(first.at(-1), 'Dwór cierni');
    assert.equal(readTrialMemory(repo).get('cierni dwor').tries, 1);
    assert.equal(readTrialStatus(repo).candidates, 1);
    // Less than the gap later the phrase is not asked again.
    state.clock += 20 * 60_000;
    await scheduler.tick();
    assert.equal(state.calls.at(-1).queries.includes('Dwór cierni'), false);
    for (let round = 0; round < 2; round++) {
      state.clock += 7 * HOUR;
      await scheduler.tick();
      assert.ok(state.calls.at(-1).queries.includes('Dwór cierni'));
    }
    assert.equal(readTrialMemory(repo).get('cierni dwor').tries, 3);
    // Three tries, no assignment, identification given time: dropped.
    state.clock += 7 * HOUR;
    await scheduler.tick();
    assert.equal(state.calls.at(-1).queries.includes('Dwór cierni'), false);
    const entry = readTrialMemory(repo).get('cierni dwor');
    assert.ok(Date.parse(entry.droppedUntil) > state.clock + 29 * 24 * HOUR);
    assert.equal(readTrialStatus(repo).dropped, 1);
    const shown = withTrials(repo, marketDiscovery(repo, { now: state.clock }), state.clock);
    assert.equal(shown.clusters[0].trial.tries, 3);
    assert.equal(shown.clusters[0].trial.assigned, 0);
    assert.ok(shown.clusters[0].trial.droppedUntil);
    // After the 30 days it is a candidate again, with a fresh count of tries.
    const later = state.clock + 31 * 24 * HOUR;
    assert.equal(
      trialQueue(repo, { at: later, clusters: marketDiscovery(repo, { now: AT }).clusters }).due
        .length,
      1,
    );
  } finally {
    repo.close();
  }
});

test('a phrase whose offers got an ISBN assignment stays; it leaves when the catalogue covers the cluster', async () => {
  const repo = new SqliteCatalogRepository(':memory:');
  try {
    saveSniper(repo, { enabled: true, everyMinutes: 20 });
    seed(repo, 'Dwór cierni i róż', 6);
    const state = { calls: [], clock: AT };
    const scheduler = sniper(repo, state);
    await scheduler.tick();
    // The identification of what the first search found: the offer got an edition by its ISBN.
    repo.createWork({ id: 'w', title: 'Dwór cierni i róż', authors: ['Sarah J. Maas'] });
    const edition = repo.createEditionForISBN({
      workId: 'w',
      isbn: '9788375780307',
      title: 'Dwór cierni i róż',
    });
    repo.upsertOffer({
      id: 'o1',
      source: 'Vinted',
      normalizedUrl: 'https://www.vinted.pl/items/1-x',
      originalTitle: 'Dwór cierni i róż',
      currentPrice: 3000,
      availability: 'available',
      matchedQueries: ['Dwór cierni'],
      firstSeenAt: new Date(state.clock + 60_000).toISOString(),
    });
    repo.upsertOffer({
      id: 'o2',
      source: 'Vinted',
      normalizedUrl: 'https://www.vinted.pl/items/2-x',
      originalTitle: 'Dwór cierni i róż inny',
      currentPrice: 3000,
      availability: 'available',
      matchedQueries: ['Dwór cierni'],
      firstSeenAt: new Date(state.clock + 60_000).toISOString(),
    });
    repo.assignOfferToEdition('o1', edition.id, {
      id: 'm1',
      method: 'structured_isbn',
      status: 'active',
    });
    // The catalogue now holds the work, so the discoverer no longer lists the cluster: no candidate.
    const covered = marketDiscovery(repo, { now: state.clock });
    assert.equal(covered.clusters.length, 0);
    assert.equal(trialQueue(repo, { at: state.clock + 7 * HOUR }).total, 0);
    // With the cluster still in the list (listings of another spelling), the assigned count shows.
    const kept = [cluster('Dwór cierni', 9, 3500)];
    kept[0].key = 'cierni dwor';
    const info = withTrials(repo, { clusters: kept }, state.clock);
    assert.deepEqual(
      [
        info.clusters[0].trial.tries,
        info.clusters[0].trial.offers,
        info.clusters[0].trial.assigned,
      ],
      [1, 2, 1],
    );
    // Four more searches never drop it: it holds an assignment.
    for (let round = 0; round < 4; round++) {
      recordTrialSearches(repo, [{ phrase: 'Dwór cierni', key: 'cierni dwor' }], {
        since: new Date(state.clock).toISOString(),
        at: state.clock + (round + 1) * 7 * HOUR,
      });
      recordScan(repo, state.clock, ['Dwór cierni']);
    }
    const queue = trialQueue(repo, { at: state.clock + 40 * HOUR, clusters: kept });
    assert.equal(queue.dropped, 0);
    assert.equal(queue.assigned, 1);
    assert.deepEqual(
      queue.due.map((item) => item.phrase),
      ['Dwór cierni'],
    );
  } finally {
    repo.close();
  }
});

test('a search the source did not finish is no try, and a failing trial lookup leaves the slot to the regular phrases', async () => {
  const repo = new SqliteCatalogRepository(':memory:');
  try {
    recordTrialSearches(repo, [{ phrase: 'Dwór cierni', key: 'cierni dwor' }], {
      since: new Date(AT).toISOString(),
      at: AT,
    });
    assert.equal(readTrialMemory(repo).size, 0);
    saveSniper(repo, { enabled: true, everyMinutes: 20 });
    const calls = [];
    const scheduler = createScanScheduler({
      getRepository: () => repo,
      runScan: async (input) => (calls.push(input), 200),
      getTargets: () => Array.from({ length: 14 }, (_, i) => ({ phrase: `Tytuł ${i}` })),
      getBoostTargets: () => [],
      getPriorityPhrases: () => [],
      getYieldTargets: () => [],
      getIsbnTargets: () => [],
      getIsbnRotation: () => ({ total: 0, due: [], waiting: 0, nextAt: null }),
      getTrials: () => {
        throw Error('boom');
      },
      now: () => AT,
    });
    await scheduler.tick();
    assert.equal(calls[0].queries.length, SNIPER_BATCH);
    assert.ok(calls[0].queries.every((phrase) => phrase.startsWith('Tytuł')));
  } finally {
    repo.close();
  }
});

test('a removed four-word work blocks its short cluster: not stored, not discovered, not tried', async () => {
  const repo = new SqliteCatalogRepository(':memory:');
  try {
    repo.createWork({
      id: 'hp',
      title: 'Harry Potter i Kamień Filozoficzny',
      authors: ['J. K. Rowling'],
    });
    repo.createEditionForISBN({
      workId: 'hp',
      isbn: '9788375780307',
      title: 'Harry Potter i Kamień Filozoficzny',
    });
    repo.database
      .prepare('INSERT INTO removed_works(work_id,title,removed_at) VALUES(?,?,?)')
      .run('hp', 'Harry Potter i Kamień Filozoficzny', new Date(AT).toISOString());
    // Through the stream: six listings of another volume are not kept; an unrelated title is.
    const page = [
      ...Array.from({ length: 6 }, (_, index) => ({
        url: `https://www.vinted.pl/items/${index + 1}-x`,
        title: 'Harry Potter tom 3',
      })),
      { url: 'https://www.vinted.pl/items/50-x', title: 'Ostatnie życzenie Sapkowski' },
    ];
    await sniperStream(repo, async () => page, { now: () => new Date(AT) });
    assert.deepEqual(
      repo.database
        .prepare('SELECT item_id FROM stream_listings')
        .all()
        .map((row) => row.item_id),
      [50],
    );
    // Rows stored before the removal (a listing of the same cluster) are left out at read, too.
    repo.database
      .prepare(
        'INSERT INTO stream_listings(item_id,cluster_key,phrase,title,price,seen_at) VALUES(?,?,?,?,?,?)',
      )
      .run(
        99,
        'harry potter',
        'Harry Potter',
        'Harry Potter tom 3',
        3000,
        new Date(AT - HOUR).toISOString(),
      );
    for (const id of [100, 101, 102, 103, 104])
      repo.database
        .prepare(
          'INSERT INTO stream_listings(item_id,cluster_key,phrase,title,price,seen_at) VALUES(?,?,?,?,?,?)',
        )
        .run(
          id,
          'harry potter',
          'Harry Potter',
          'Harry Potter tom 3',
          3000,
          new Date(AT - HOUR).toISOString(),
        );
    const found = marketDiscovery(repo, { now: AT });
    assert.equal(
      found.clusters.some((c) => c.key === 'harry potter'),
      false,
    );
    // And as a trial candidate, even from a list that still has it.
    const queue = trialQueue(repo, {
      at: AT,
      clusters: [cluster('Harry Potter', 9, 3000), cluster('Dwór cierni', 9, 3000)],
    });
    assert.deepEqual(
      queue.due.map((item) => item.phrase),
      ['Dwór cierni'],
    );
  } finally {
    repo.close();
  }
});

test('a phrase is not dropped while its offers wait for identification', () => {
  const repo = new SqliteCatalogRepository(':memory:');
  try {
    const first = new Date(AT - 10 * HOUR).toISOString();
    recordScan(repo, AT - 10 * HOUR, ['Dwór cierni']);
    for (let round = 0; round < 3; round++)
      recordTrialSearches(repo, [{ phrase: 'Dwór cierni', key: 'cierni dwor' }], {
        since: first,
        at: AT - (9 - round) * HOUR,
      });
    assert.equal(readTrialMemory(repo).get('cierni dwor').tries, 3);
    repo.upsertOffer({
      id: 'o1',
      source: 'Vinted',
      normalizedUrl: 'https://www.vinted.pl/items/1-x',
      originalTitle: 'Dwór cierni',
      currentPrice: 3000,
      availability: 'available',
      matchedQueries: ['Dwór cierni'],
      firstSeenAt: new Date(AT - 9 * HOUR).toISOString(),
    });
    repo.database
      .prepare(
        "INSERT INTO identification_jobs(id,offer_id,status,created_at,updated_at) VALUES('j1','o1','queued',?,?)",
      )
      .run(first, first);
    const clusters = [{ ...cluster('Dwór cierni', 9, 3500), key: 'cierni dwor' }];
    assert.equal(trialQueue(repo, { at: AT, clusters }).dropped, 0);
    assert.equal(readTrialMemory(repo).get('cierni dwor').droppedUntil, undefined);
    // Once the job is finished with no assignment, the phrase goes.
    repo.database.prepare("UPDATE identification_jobs SET status='review_required'").run();
    assert.equal(trialQueue(repo, { at: AT, clusters }).dropped, 1);
  } finally {
    repo.close();
  }
});

test('rotation and trial both take their slot: the batch stays at its size, eight regular phrases', async () => {
  const repo = new SqliteCatalogRepository(':memory:');
  try {
    saveSniper(repo, { enabled: true, everyMinutes: 20 });
    seed(repo, 'Dwór cierni i róż', 6);
    const calls = [];
    const scheduler = createScanScheduler({
      getRepository: () => repo,
      runScan: async (input) => (calls.push(input), 200),
      getTargets: () => Array.from({ length: 14 }, (_, i) => ({ phrase: `Tytuł ${i}` })),
      getBoostTargets: () => [],
      getPriorityPhrases: () => [],
      getYieldTargets: () => [],
      getIsbnTargets: () => [{ phrase: '9788000000000' }],
      getIsbnRotation: () => ({
        total: 1,
        due: [{ phrase: '9788373196032' }],
        waiting: 0,
        nextAt: null,
      }),
      now: () => AT,
    });
    await scheduler.tick();
    const queries = calls[0].queries;
    assert.equal(queries.length, SNIPER_BATCH);
    assert.ok(queries.includes('9788000000000') && queries.includes('9788373196032'));
    assert.ok(queries.includes('Dwór cierni'));
    assert.equal(queries.filter((phrase) => phrase.startsWith('Tytuł')).length, SNIPER_BATCH - 3);
  } finally {
    repo.close();
  }
});

test('trial memory and stored clusters move to the stemmed keys once, and a second run changes nothing', () => {
  const repo = new SqliteCatalogRepository(':memory:');
  try {
    repo.createWork({ id: 'a', title: 'Legion', authors: ['Andrzej Sapkowski'] });
    const save = (value) =>
      repo.database
        .prepare(
          `INSERT INTO app_preferences(key,value_json,updated_at) VALUES('sniper_trial_memory_v1',?,?)
           ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json`,
        )
        .run(JSON.stringify(value), '2026-11-20T00:00:00Z');
    save({
      'ostatnie zyczenie': {
        phrase: 'Ostatnie życzenie',
        firstAt: '2026-11-10T00:00:00Z',
        lastAt: '2026-11-12T00:00:00Z',
        tries: 2,
        droppedUntil: '2026-12-10T00:00:00Z',
      },
      'ostatnie zyczenia': {
        phrase: 'Ostatnie życzenia',
        firstAt: '2026-11-08T00:00:00Z',
        lastAt: '2026-11-09T00:00:00Z',
        tries: 1,
      },
      mort: { phrase: 'Mort', firstAt: '2026-11-08T00:00:00Z', tries: 1 },
    });
    const insert = repo.database.prepare(
      'INSERT INTO stream_listings(item_id,cluster_key,phrase,title,price,seen_at) VALUES(?,?,?,?,?,?)',
    );
    insert.run(
      1,
      'legion sapkowski',
      'Legion Sapkowski',
      'Andrzej Sapkowski Legion',
      3000,
      '2026-11-20T00:00:00Z',
    );
    const authors = authorPairs(repo);
    assert.deepEqual(rekeyTrialMemory(repo, authors), { kept: 1, dropped: 2 });
    const memory = readTrialMemory(repo);
    assert.deepEqual([...memory.keys()], ['ostatn zyczen']);
    const merged = memory.get('ostatn zyczen');
    assert.equal(merged.tries, 3);
    assert.equal(merged.firstAt, '2026-11-08T00:00:00Z');
    assert.equal(merged.droppedUntil, '2026-12-10T00:00:00Z');
    // Only the title words are the phrase, never a word of the author's name.
    assert.deepEqual(reclusterListings(repo), { changed: 1, dropped: 0 });
    const row = repo.database
      .prepare('SELECT cluster_key AS key, phrase FROM stream_listings')
      .get();
    assert.equal(row.key, clusterOf('Legion Sapkowski').key);
    assert.deepEqual(rekeyTrialMemory(repo, authors), { kept: 1, dropped: 0 });
    assert.deepEqual(reclusterListings(repo), { changed: 0, dropped: 0 });
    assert.deepEqual([...readTrialMemory(repo).keys()], ['ostatn zyczen']);
  } finally {
    repo.close();
  }
});
