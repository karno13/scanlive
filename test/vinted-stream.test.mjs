import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

import { SqliteCatalogRepository } from '../sqlite-catalog-repository.mjs';
import {
  createScanScheduler,
  getScanSchedule,
  saveSniper,
  SNIPER_BATCH,
} from '../scan-schedule.mjs';
import { setPhraseDisabled } from '../phrase-stats.mjs';
import {
  catalogPhrases,
  readStream,
  sniperStream,
  STREAM_DEADLINE_MS,
  STREAM_MAX_PAGES,
  STREAM_SLOTS,
  streamPageUrl,
  streamPhrases,
  vintedStreamPage,
} from '../vinted-stream.mjs';

const listing = (id, title) => ({ url: `https://www.vinted.pl/items/${id}-x`, title });

test('the first reading takes one page; later ones read until a page is mostly known', async () => {
  const asked = [];
  const pages = {
    1: [listing(30, 'a'), listing(29, 'b')],
    2: [listing(28, 'c'), listing(27, 'd')],
    3: [listing(26, 'e'), listing(25, 'f')],
  };
  const readPage = async (page) => (asked.push(page), pages[page] ?? []);
  const first = await readStream(readPage);
  assert.deepEqual(asked, [1]);
  assert.deepEqual(
    first.listings.map((row) => row.id),
    [30, 29],
  );
  assert.deepEqual(first.seen, [30, 29]);
  // Nothing on page 1 or 2 was seen: read on; page 3 holds a remembered id (half): stop there.
  asked.length = 0;
  const later = await readStream(readPage, { seen: [26, 1] });
  assert.deepEqual(asked, [1, 2, 3]);
  assert.deepEqual(
    later.listings.map((row) => row.id),
    [30, 29, 28, 27, 25],
  );
  assert.equal(later.caughtUp, true);
  // Never more than the page cap, and an empty page ends the reading.
  asked.length = 0;
  const capped = await readStream(async (page) => (asked.push(page), [listing(100 + page, 'x')]), {
    seen: [1],
  });
  assert.equal(asked.length, STREAM_MAX_PAGES);
  assert.equal(capped.caughtUp, false);
  asked.length = 0;
  await readStream(async (page) => (asked.push(page), []), { seen: [1] });
  assert.deepEqual(asked, [1]);
});

test('a listing picks the most specific catalogue phrase whose every word is in its title', () => {
  const phrases = [
    { phrase: 'Smoki', words: ['smoki'] },
    { phrase: 'Smoki jesiennego zmierzchu', words: ['smoki', 'jesiennego', 'zmierzchu'] },
    { phrase: 'Mort Pratchett', words: ['mort', 'pratchett'] },
  ];
  const listings = [
    { title: 'Weis Hickman SMOKI JESIENNEGO ZMIERZCHU Zysk 1997' },
    { title: 'Mort - Terry Pratchett, stan dobry' },
    { title: 'Smoki jesiennego zmierzchu twarda' },
    { title: 'Mort i inne' },
    { title: 'Kuchnia polska' },
  ];
  assert.deepEqual(streamPhrases(listings, phrases), [
    'Smoki jesiennego zmierzchu',
    'Mort Pratchett',
  ]);
});

test('catalogue phrases leave out removed works and works without an edition', () => {
  const repo = new SqliteCatalogRepository(':memory:');
  try {
    repo.createWork({ id: 'a', title: 'Smoki jesiennego zmierzchu', authors: ['Weis, Margaret'] });
    repo.createEditionForISBN({
      workId: 'a',
      isbn: '9788375780307',
      title: 'Smoki jesiennego zmierzchu',
    });
    repo.createWork({ id: 'b', title: 'Mort', authors: ['Terry Pratchett'] });
    repo.createEditionForISBN({ workId: 'b', isbn: '9788373196032', title: 'Mort' });
    repo.createWork({ id: 'c', title: 'Bez wydania', authors: [] });
    repo.createWork({ id: 'd', title: 'Usunięta', authors: [] });
    repo.createEditionForISBN({ workId: 'd', isbn: '9788324031511', title: 'Usunięta' });
    repo.database
      .prepare('INSERT INTO removed_works(work_id, title, removed_at) VALUES (?,?,?)')
      .run('d', 'Usunięta', '2026-11-20T00:00:00Z');
    assert.deepEqual(
      catalogPhrases(repo).map((row) => row.phrase),
      ['Smoki jesiennego zmierzchu', 'Mort Pratchett'],
    );
  } finally {
    repo.close();
  }
});

test('the sniper stream remembers what it saw between runs', async () => {
  const repo = new SqliteCatalogRepository(':memory:');
  try {
    repo.createWork({ id: 'b', title: 'Mort', authors: ['Terry Pratchett'] });
    repo.createEditionForISBN({ workId: 'b', isbn: '9788373196032', title: 'Mort' });
    let page1 = [listing(2, 'Mort Pratchett'), listing(1, 'Kuchnia')];
    const first = await sniperStream(repo, async () => page1);
    assert.deepEqual(first.phrases, ['Mort Pratchett']);
    assert.equal(first.listings, 2);
    // Same page again: nothing new, nothing to ask.
    const again = await sniperStream(repo, async () => page1);
    assert.deepEqual([again.phrases, again.listings], [[], 0]);
    page1 = [
      listing(3, 'Mort Terry Pratchett'),
      listing(2, 'Mort Pratchett'),
      listing(1, 'Kuchnia'),
    ];
    assert.deepEqual((await sniperStream(repo, async () => page1)).phrases, ['Mort Pratchett']);
    // Universe phrases given as extra are picked too; a work's own phrase still wins over them.
    page1 = [
      listing(5, 'Warhammer 40k Duchy Ognia'),
      listing(4, 'Mort Pratchett Warhammer'),
      ...page1,
    ];
    assert.deepEqual(
      (await sniperStream(repo, async () => page1, { extra: ['Warhammer', 'Mort Pratchett'] }))
        .phrases,
      ['Warhammer', 'Mort Pratchett'],
    );
  } finally {
    repo.close();
  }
});

test('a stream page is read through the given reader at the category URL, newest first', async () => {
  const urls = [];
  const html = JSON.parse(
    readFileSync(
      new URL('../fixtures/marketplaces/vinted-search-captured.json', import.meta.url),
      'utf8',
    ),
  ).html;
  const rows = await vintedStreamPage(2, {
    read: async (url, options) => (urls.push([url, options.source]), html),
  });
  assert.deepEqual(urls, [[streamPageUrl(2), 'Vinted']]);
  assert.equal(
    streamPageUrl(2),
    'https://www.vinted.pl/catalog/2312-books?order=newest_first&page=2',
  );
  assert.equal(streamPageUrl(1).includes('page='), false);
  // Every card is kept (no phrase filter here), with its URL and the seller's title.
  assert.deepEqual(
    rows.map((row) => row.url),
    [
      'https://www.vinted.pl/items/9000000001-kolor-magii-terry-pratchett',
      'https://www.vinted.pl/items/9000000002-faust-erik-terry-pratchett',
      'https://www.vinted.pl/items/9000000003-wyprawa-czarownic-swiat-dysku-12-terry-pratchett',
    ],
  );
  assert.ok(rows.every((row) => row.title.length > 0));
});

function setup(readStream) {
  const repo = new SqliteCatalogRepository(':memory:');
  saveSniper(repo, { enabled: true, everyMinutes: 20 });
  const calls = [];
  const state = { clock: Date.parse('2026-11-23T12:00:00Z') };
  const scheduler = createScanScheduler({
    getRepository: () => repo,
    runScan: async (input) => (calls.push(input), 200),
    getTargets: () => Array.from({ length: 14 }, (_, i) => ({ phrase: `Tytuł ${i}` })),
    getBoostTargets: () => [
      { phrase: 'Niepewna' },
      { phrase: 'Niepewna 2' },
      { phrase: 'Niepewna 3' },
    ],
    getPriorityPhrases: () => ['Warhammer', 'Dragonlance'],
    getYieldTargets: () => [{ phrase: 'Pratchett' }, { phrase: 'Weis' }],
    readStream,
    now: () => state.clock,
  });
  return { repo, calls, tick: () => scheduler.tick() };
}

test('stream phrases come first in the batch, the batch size stays and nothing is asked twice', async () => {
  const streamed = ['Mort Pratchett', 'Tytuł 0', 'Smoki', 'Legion', 'Ucieczka', 'Diablo', 'Siódma'];
  const { repo, calls, tick } = setup(async () => ({ phrases: streamed, listings: 40, pages: 1 }));
  try {
    setPhraseDisabled(repo, 'Smoki', true);
    await tick();
    const queries = calls[0].queries;
    assert.equal(queries.length, SNIPER_BATCH);
    assert.equal(new Set(queries).size, queries.length);
    // Switched-off phrases stay off; at most STREAM_SLOTS from the stream.
    const fromStream = streamed.filter((phrase) => phrase !== 'Smoki').slice(0, STREAM_SLOTS);
    assert.deepEqual(queries.slice(0, STREAM_SLOTS), fromStream);
    assert.equal(queries.filter((phrase) => phrase === 'Tytuł 0').length, 1);
    // The other slot kinds share the rest: boost first, as before.
    assert.deepEqual(queries.slice(STREAM_SLOTS), [
      'Niepewna',
      'Niepewna 2',
      'Niepewna 3',
      'Warhammer',
    ]);
    const sniper = getScanSchedule(repo).sniper;
    assert.deepEqual(sniper.lastStream, {
      listings: 40,
      pages: 1,
      phrases: fromStream,
      error: null,
    });
  } finally {
    repo.close();
  }
});

test('a failing or switched-off stream leaves the batch as it was', async () => {
  const off = setup(async () => null);
  const broken = setup(async () => {
    throw Error('SOURCE_HTTP_429');
  });
  try {
    await off.tick();
    await broken.tick();
    assert.deepEqual(broken.calls[0].queries, off.calls[0].queries);
    assert.equal(off.calls[0].queries.length, SNIPER_BATCH);
    assert.equal(getScanSchedule(off.repo).sniper.lastStream, null);
    assert.match(getScanSchedule(broken.repo).sniper.lastStream.error, /SOURCE_HTTP_429/);
  } finally {
    off.repo.close();
    broken.repo.close();
  }
});

test('Vinted refusing the stream (429) ends the run as source-down without a scan; cursors stay', async () => {
  const { repo, calls, tick } = setup(async () => {
    throw Object.assign(Error('SOURCE_HTTP_429'), { status: 429 });
  });
  try {
    await tick();
    assert.equal(calls.length, 0);
    const sniper = getScanSchedule(repo).sniper;
    assert.equal(sniper.lastResult, 'source-down');
    assert.equal(sniper.cursor, 0);
    assert.match(sniper.lastStream.error, /429/);
  } finally {
    repo.close();
  }
});

test('the stream gets an abort signal and a reading that never ends does not hold the run', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let given = null;
  const { repo, calls, tick } = setup(async (_repo, { signal }) => {
    given = signal;
    return new Promise(() => {});
  });
  try {
    const run = tick();
    await Promise.resolve();
    t.mock.timers.tick(STREAM_DEADLINE_MS + 1000);
    await run;
    assert.ok(given instanceof AbortSignal);
    assert.equal(calls.length, 1);
    assert.match(getScanSchedule(repo).sniper.lastStream.error, /STREAM_TIMEOUT/);
  } finally {
    repo.close();
  }
});
