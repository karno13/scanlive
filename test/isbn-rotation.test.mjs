import assert from 'node:assert/strict';
import test from 'node:test';

import {
  backoffDays,
  isbnRotation,
  readIsbnMemory,
  readIsbnRotationStatus,
  recordIsbnSearches,
} from '../src/isbn-rotation.mjs';
import { enabledPhrases, setPhraseDisabled } from '../src/phrase-stats.mjs';
import {
  createScanScheduler,
  getScanSchedule,
  saveSniper,
  SNIPER_BATCH,
} from '../src/scan-schedule.mjs';
import { SqliteCatalogRepository } from '../src/sqlite-catalog-repository.mjs';

const DAY = 86_400_000;
const AT = Date.parse('2026-11-26T12:00:00Z');
const ISBNS = ['9788373196032', '9788375780307', '9788324031511', '9788374800426'];
const SORTED = [...ISBNS].sort();
const VALUABLE = '9788000000000';

function catalogue(repo, { language } = {}) {
  ISBNS.forEach((isbn, index) => {
    repo.createWork({ id: `w${index}`, title: `Tytuł ${index}`, authors: [] });
    const edition = repo.createEditionForISBN({
      workId: `w${index}`,
      isbn,
      title: `Tytuł ${index}`,
    });
    if (language && index === 3)
      repo.database.prepare('UPDATE editions SET language=? WHERE id=?').run(language, edition.id);
  });
}

function addOffer(repo, isbn, availability = 'available') {
  const edition = repo.database
    .prepare('SELECT edition_id AS id FROM edition_identifiers WHERE normalized_value=?')
    .get(isbn);
  const id = `offer-${isbn}`;
  repo.upsertOffer({
    id,
    source: 'Vinted',
    normalizedUrl: `https://www.vinted.pl/items/${isbn.slice(-5)}-x`,
    originalTitle: 'x',
    currentPrice: 3000,
    availability,
    lastSeenAt: new Date(AT).toISOString(),
  });
  repo.assignOfferToEdition(id, edition.id, { id: `m-${id}`, method: 'manual', status: 'active' });
}

function record(repo, clock, counts, status = 'ok') {
  repo.database
    .prepare('INSERT OR REPLACE INTO scan_runs(scanned_at,summary_json,created_at) VALUES(?,?,?)')
    .run(
      new Date(clock).toISOString(),
      JSON.stringify({
        context: {
          results: Object.entries(counts).map(([query, count]) => ({
            source: 'Vinted',
            query,
            status,
            count,
          })),
        },
      }),
      new Date(clock).toISOString(),
    );
}

/** A scheduler whose scan answers 200 and saves what a real scan would record for each phrase. */
function sniper(repo, state, status = 'ok') {
  return createScanScheduler({
    getRepository: () => repo,
    runScan: async (input) => {
      state.calls.push(input);
      record(
        repo,
        state.clock,
        Object.fromEntries(input.queries.map((query) => [query, state.counts[query] ?? 0])),
        status,
      );
      return 200;
    },
    getTargets: () => Array.from({ length: 14 }, (_, i) => ({ phrase: `Tytuł ${i}` })),
    getBoostTargets: () => [],
    getPriorityPhrases: () => [],
    getYieldTargets: () => [],
    getIsbnTargets: () => [{ phrase: VALUABLE }],
    now: () => state.clock,
  });
}

test('the rotation queue: no buyable offer, kept works, Polish editions, switched-off phrases left out', () => {
  const repo = new SqliteCatalogRepository(':memory:');
  try {
    catalogue(repo, { language: 'angielski' });
    addOffer(repo, ISBNS[0]);
    // Offer on edition 0, edition 3 is English: 1 and 2 remain.
    assert.deepEqual(
      isbnRotation(repo, { at: AT }).due.map((item) => item.phrase),
      [ISBNS[1], ISBNS[2]].sort(),
    );
    // A sold offer is not an active one; a removed work leaves the queue.
    addOffer(repo, ISBNS[1], 'sold');
    repo.database
      .prepare("INSERT INTO removed_works(work_id,title,removed_at) VALUES('w2','x',?)")
      .run(new Date(AT).toISOString());
    assert.deepEqual(
      isbnRotation(repo, { at: AT }).due.map((item) => item.phrase),
      [ISBNS[1]],
    );
    // The valuable ones are asked elsewhere; a switched-off phrase stays off.
    assert.equal(isbnRotation(repo, { at: AT, exclude: [ISBNS[1]] }).due.length, 0);
    setPhraseDisabled(repo, ISBNS[1], true);
    const queue = isbnRotation(repo, {
      at: AT,
      allow: (isbns) => enabledPhrases(repo, isbns),
    });
    assert.equal(queue.total, 0);
  } finally {
    repo.close();
  }
});

test('the backoff grows after empty searches and stays at the longest gap', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 9].map(backoffDays), [0, 3, 7, 14, 30, 30]);
});

test('the sniper asks the valuable ISBN and one rotation ISBN, remembers it, backs off and resets on a hit', async () => {
  const repo = new SqliteCatalogRepository(':memory:');
  try {
    catalogue(repo);
    saveSniper(repo, { enabled: true, everyMinutes: 20 });
    const state = { calls: [], clock: AT, counts: {} };
    const scheduler = sniper(repo, state);
    // Rotation order: never searched first, in ISBN order; one per run, batch size unchanged.
    const asked = [];
    for (let run = 0; run < 4; run++) {
      await scheduler.tick();
      state.clock += 20 * 60_000;
      asked.push(state.calls.at(-1).queries.at(-1));
    }
    assert.deepEqual(asked, SORTED);
    assert.ok(state.calls.every((call) => call.queries.length === SNIPER_BATCH));
    assert.ok(state.calls.every((call) => call.queries.includes(VALUABLE)));
    // All four found nothing: each backs off 3 days, so no rotation ISBN joins the next batch.
    assert.equal(readIsbnMemory(repo).get(SORTED[0]).misses, 1);
    await scheduler.tick();
    state.clock += 20 * 60_000;
    assert.ok(!ISBNS.some((isbn) => state.calls.at(-1).queries.includes(isbn)));
    assert.equal(isbnRotation(repo, { at: state.clock }).waiting, 4);
    // After 3 days they are due again; one that gives an offer is reset, the next empty one waits 7 days.
    state.clock += 3 * DAY;
    state.counts[SORTED[0]] = 2;
    await scheduler.tick();
    state.clock += 20 * 60_000;
    assert.equal(state.calls.at(-1).queries.at(-1), SORTED[0]);
    assert.deepEqual(
      [readIsbnMemory(repo).get(SORTED[0]).misses, readIsbnMemory(repo).get(SORTED[0]).count],
      [0, 2],
    );
    await scheduler.tick();
    state.clock += 20 * 60_000;
    assert.equal(state.calls.at(-1).queries.at(-1), SORTED[1]);
    assert.equal(readIsbnMemory(repo).get(SORTED[1]).misses, 2);
    // 6 days later it still waits (7-day gap), after 7 it is due.
    assert.ok(
      !isbnRotation(repo, { at: state.clock + 6 * DAY }).due.some((i) => i.phrase === SORTED[1]),
    );
    assert.ok(
      isbnRotation(repo, { at: state.clock + 7 * DAY }).due.some((i) => i.phrase === SORTED[1]),
    );
  } finally {
    repo.close();
  }
});

test('the memory survives a restart: a new scheduler on the same database goes on, not from the start', async () => {
  const repo = new SqliteCatalogRepository(':memory:');
  try {
    catalogue(repo);
    saveSniper(repo, { enabled: true, everyMinutes: 20 });
    const state = { calls: [], clock: AT, counts: {} };
    await sniper(repo, state).tick();
    state.clock += 20 * 60_000;
    const first = state.calls.at(-1).queries.at(-1);
    await sniper(repo, state).tick();
    const second = state.calls.at(-1).queries.at(-1);
    assert.notEqual(second, first);
    assert.equal(readIsbnMemory(repo).size, 3);
    assert.equal(getScanSchedule(repo).sniper.lastResult, 'ok');
  } finally {
    repo.close();
  }
});

test('a search the source did not finish is no miss', async () => {
  const repo = new SqliteCatalogRepository(':memory:');
  try {
    catalogue(repo);
    saveSniper(repo, { enabled: true, everyMinutes: 20 });
    const state = { calls: [], clock: AT, counts: {} };
    await sniper(repo, state, 'unavailable').tick();
    for (const entry of readIsbnMemory(repo).values()) assert.equal(entry.misses, 0);
  } finally {
    repo.close();
  }
});

test('a search that found listings but left no offer waits a day; old entries are forgotten', () => {
  const repo = new SqliteCatalogRepository(':memory:');
  try {
    catalogue(repo);
    const since = new Date(AT - 60_000).toISOString();
    record(repo, AT, { [SORTED[0]]: 3 });
    recordIsbnSearches(repo, [SORTED[0]], { since, at: AT });
    const due = (at) => isbnRotation(repo, { at }).due.map((item) => item.phrase);
    assert.ok(!due(AT + DAY / 2).includes(SORTED[0]));
    assert.ok(due(AT + DAY + 1).includes(SORTED[0]));
    // An entry not searched for over 60 days is dropped at the next save.
    record(repo, AT + 61 * DAY, { [SORTED[1]]: 0 });
    recordIsbnSearches(repo, [SORTED[1]], {
      since: new Date(AT + 61 * DAY - 60_000).toISOString(),
      at: AT + 61 * DAY,
    });
    assert.deepEqual([...readIsbnMemory(repo).keys()], [SORTED[1]]);
  } finally {
    repo.close();
  }
});

test('the sniper saves the queue as it counted it, for the panel', async () => {
  const repo = new SqliteCatalogRepository(':memory:');
  try {
    catalogue(repo);
    assert.equal(readIsbnRotationStatus(repo), null);
    const state = { calls: [], clock: AT, counts: {} };
    saveSniper(repo, { enabled: true, everyMinutes: 20 });
    await sniper(repo, state).tick();
    const status = readIsbnRotationStatus(repo);
    assert.ok(status && status.inRotation >= 1);
  } finally {
    repo.close();
  }
});
