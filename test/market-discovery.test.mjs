import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

import { SqliteCatalogRepository } from '../src/sqlite-catalog-repository.mjs';
import { createLocalAppServer } from '../src/local-app.mjs';
import {
  catalogPhrases,
  clusterOf,
  discoverClusters,
  marketDiscovery,
  reclusterListings,
  removedBlocker,
  removedPhrases,
} from '../src/market-discovery.mjs';
import {
  saveStreamListings,
  sniperStream,
  STREAM_MAX_ROWS,
  STREAM_RETENTION_DAYS,
  vintedStreamPage,
} from '../src/vinted-stream.mjs';

const DAY = 86_400_000;
const NOW = Date.parse('2026-11-26T12:00:00Z');
const at = (daysAgo) => new Date(NOW - daysAgo * DAY).toISOString();
const rows = (titles, { price = 3000, daysAgo = 1, from = 1 } = {}) =>
  titles.map((title, index) => ({ itemId: from + index, title, price, seenAt: at(daysAgo) }));
const same = (title, count, from, price) =>
  Array.from({ length: count }, (_, index) => ({ id: from + index, title, price }));

function stored(repo) {
  return repo.database.prepare('SELECT * FROM stream_listings ORDER BY item_id').all();
}

const fixtureHtml = () =>
  JSON.parse(
    readFileSync(
      new URL('../fixtures/marketplaces/vinted-search-captured.json', import.meta.url),
      'utf8',
    ),
  ).html;

test('a stream page keeps the price in grosze (zł converted), read from the fixture', async () => {
  const page = await vintedStreamPage(1, { read: async () => fixtureHtml() });
  assert.equal(page[0].price, 1500);
  assert.equal(page[1].price, 3107);
  assert.ok(Number.isInteger(page[2].price) && page[2].price > 0);
});

test('the stream keeps new listings it reads, with a cluster key, price in grosze and time', async () => {
  const repo = new SqliteCatalogRepository(':memory:');
  try {
    const readPage = (page) => vintedStreamPage(page, { read: async () => fixtureHtml() });
    const result = await sniperStream(repo, readPage, { now: () => new Date(NOW) });
    assert.equal(result.listings, 3);
    const saved = stored(repo);
    assert.deepEqual(
      saved.map((row) => row.item_id),
      [9000000001, 9000000002, 9000000003],
    );
    assert.equal(saved[0].title, 'Kolor magii - Terry Pratchett');
    assert.equal(saved[0].cluster_key, 'kolor magii');
    assert.equal(saved[0].phrase, 'Kolor magii');
    assert.equal(saved[0].price, 1500);
    assert.equal(saved[0].seen_at, at(0));
    // The same page again adds nothing.
    await sniperStream(repo, readPage, { now: () => new Date(NOW + 1000) });
    assert.equal(stored(repo).length, 3);
  } finally {
    repo.close();
  }
});

test('only listings outside the catalogue and removed works, no bundles, with a key are stored', async () => {
  const repo = new SqliteCatalogRepository(':memory:');
  try {
    repo.createWork({ id: 'a', title: 'Smoki jesiennego zmierzchu', authors: [] });
    repo.createEditionForISBN({
      workId: 'a',
      isbn: '9788375780307',
      title: 'Smoki jesiennego zmierzchu',
    });
    repo.createWork({ id: 'd', title: 'Dwór cierni i róż', authors: [] });
    repo.createEditionForISBN({ workId: 'd', isbn: '9788324031511', title: 'Dwór cierni i róż' });
    repo.database
      .prepare('INSERT INTO removed_works(work_id, title, removed_at) VALUES (?,?,?)')
      .run('d', 'Dwór cierni i róż', at(1));
    const titles = [
      'Smoki jesiennego zmierzchu Dragonlance',
      'Dwór cierni i róż Maas',
      'Zestaw książek Ostatnie życzenie',
      'Mort',
      'Ostatnie życzenie Sapkowski',
    ];
    const page = titles.map((title, index) => ({
      url: `https://www.vinted.pl/items/${index + 1}-x`,
      title,
    }));
    await sniperStream(repo, async () => page, { now: () => new Date(NOW) });
    assert.deepEqual(
      stored(repo).map((row) => [row.item_id, row.cluster_key]),
      [[5, 'ostatn zyczen']],
    );
  } finally {
    repo.close();
  }
});

test('rows older than 21 days go, the row cap drops the oldest, a failing write never throws', () => {
  const repo = new SqliteCatalogRepository(':memory:');
  try {
    assert.equal(STREAM_RETENTION_DAYS, 21);
    assert.equal(STREAM_MAX_ROWS, 250_000);
    saveStreamListings(repo, [{ id: 1, title: 'Dwór cierni' }], new Date(NOW - 22 * DAY));
    saveStreamListings(repo, [{ id: 2, title: 'Dwór cierni' }], new Date(NOW - 20 * DAY));
    const added = saveStreamListings(
      repo,
      [{ id: 3, title: 'Dwór cierni', price: 1200 }],
      new Date(NOW),
    );
    assert.equal(added, 1);
    assert.deepEqual(
      stored(repo).map((row) => row.item_id),
      [2, 3],
    );
    // A listing already stored, or one without a key, adds nothing.
    const again = saveStreamListings(
      repo,
      [
        { id: 3, title: 'Dwór cierni' },
        { id: 9, title: 'Mort' },
      ],
      new Date(NOW),
    );
    assert.equal(again, 0);
    // Cap: the oldest rows beyond it are removed.
    saveStreamListings(
      repo,
      [4, 5, 6].map((id) => ({ id, title: 'Dwór cierni' })),
      new Date(NOW + DAY),
      { maxRows: 3 },
    );
    assert.deepEqual(
      stored(repo).map((row) => row.item_id),
      [4, 5, 6],
    );
    repo.database.exec('DROP TABLE stream_listings');
    assert.equal(saveStreamListings(repo, [{ id: 4, title: 'Dwór cierni' }], new Date(NOW)), 0);
  } finally {
    repo.close();
  }
});

test('titles cluster by their first two significant words, in any order, without volumes', () => {
  assert.equal(clusterOf('Komiks Wiedźmin tom 3')?.key, clusterOf('Wiedźmin komiks')?.key);
  assert.equal(clusterOf('Dwór cierni i róż - Sarah J. Maas')?.key, 'cierni dwor');
  assert.equal(clusterOf('Mort'), null);
  // Bundles and school material are noise.
  assert.equal(clusterOf('Zestaw książek fantasy Sapkowski'), null);
  assert.equal(clusterOf('Podręcznik do matematyki klasa 5'), null);
  const clustered = discoverClusters(
    rows([
      'Dwór cierni i róż',
      'Dwór cierni i róż tom 1',
      'Dwór cierni i róż - Maas',
      'Kuchnia polska',
    ]),
    { now: NOW },
  );
  assert.equal(clustered.clusters.length, 1);
  assert.equal(clustered.clusters[0].phrase, 'Dwór cierni');
  assert.equal(clustered.clusters[0].count, 3);
});

test('statistics, windows, ranking and links of a cluster', () => {
  const data = [
    ...rows(['Dwór cierni i róż', 'Dwór cierni i róż', 'Dwór cierni i róż'], { daysAgo: 2 }).map(
      (row, index) => ({ ...row, price: [2000, 3000, 5000][index] }),
    ),
    ...rows(['Dwór cierni i róż'], { daysAgo: 15, from: 10, price: 4000 }),
    ...rows(['Dwór cierni i róż'], { daysAgo: 45, from: 20 }),
    // Cheap but frequent against dear but rarer: frequency × median price decides.
    ...rows(Array(5).fill('x'), { price: 500, from: 100 }).map((row, index) => ({
      ...row,
      title: `Tania seria tytuł ${index}`,
    })),
    ...rows(Array(4).fill('x'), { price: 9000, from: 200 }).map((row) => ({
      ...row,
      title: 'Drogie albumy sztuki',
    })),
  ];
  const { clusters, total } = discoverClusters(data, { now: NOW });
  assert.equal(total, 3);
  const court = clusters.find((cluster) => cluster.key === 'cierni dwor');
  assert.equal(court.count, 4);
  assert.equal(court.count7, 3);
  assert.equal(court.medianPrice, 3500);
  assert.equal(court.q1Price, 2750);
  assert.equal(court.q3Price, 4250);
  assert.equal(court.links.length, 3);
  assert.ok(court.links.every((link) => /^https:\/\/www\.vinted\.pl\/items\/\d+$/.test(link)));
  assert.equal(court.links[0].endsWith('/items/10'), false, 'newest first: not the 15-day one');
  assert.deepEqual(
    clusters.map((cluster) => cluster.key),
    ['albumy drogie', 'cierni dwor', 'tania tytul'],
  );
  // Too few listings: nothing.
  assert.equal(discoverClusters(rows(['Dwór cierni i róż', 'Dwór cierni']), { now: NOW }).total, 0);
});

test('the discoverer groups in SQL and drops clusters the catalogue has grown to cover', () => {
  const repo = new SqliteCatalogRepository(':memory:');
  try {
    saveStreamListings(
      repo,
      [
        ...same('Ostatnie życzenie Sapkowski', 4, 1, 2000),
        ...same('Dwór cierni i róż Maas', 3, 10, 3000),
        ...same('Rzadka książka historia', 2, 20, 1000),
      ],
      new Date(NOW - DAY),
    );
    // Outside the 21-day window of the discoverer (kept by the stream, not counted).
    saveStreamListings(
      repo,
      same('Ostatnie życzenie Sapkowski', 1, 30, 2000),
      new Date(NOW - 25 * DAY),
    );
    const found = marketDiscovery(repo, { now: NOW });
    assert.equal(found.listings, 10, 'rows stored');
    assert.deepEqual(
      found.clusters.map((cluster) => [cluster.phrase, cluster.count]),
      // 3 × 30 zł beats 4 × 20 zł.
      [
        ['Dwór cierni', 3],
        ['Ostatnie życzenie', 4],
      ],
    );
    // The catalogue learns the work after the listings were saved: the cluster is gone at read.
    repo.createWork({ id: 'w', title: 'Ostatnie życzenie', authors: [] });
    repo.createEditionForISBN({ workId: 'w', isbn: '9788375780307', title: 'Ostatnie życzenie' });
    assert.equal(catalogPhrases(repo).length, 1);
    assert.deepEqual(
      marketDiscovery(repo, { now: NOW }).clusters.map((cluster) => cluster.phrase),
      ['Dwór cierni'],
    );
    // A removed work does not come back either.
    repo.database
      .prepare('INSERT INTO removed_works(work_id, title, removed_at) VALUES (?,?,?)')
      .run('w', 'Ostatnie życzenie', at(0));
    assert.equal(removedPhrases(repo).length, 1);
    assert.equal(catalogPhrases(repo).length, 0);
    assert.deepEqual(
      marketDiscovery(repo, { now: NOW }).clusters.map((cluster) => cluster.phrase),
      ['Dwór cierni'],
    );
  } finally {
    repo.close();
  }
});

// 50 000 rows keep the test fast under a loaded verify; measured by hand on 250 000 (the cap): 39-86 ms.
const ROWS = 50_000;
test('discovery over 50 000 stored rows answers in under a second', () => {
  const repo = new SqliteCatalogRepository(':memory:');
  try {
    const insert = repo.database.prepare(
      'INSERT INTO stream_listings(item_id,cluster_key,phrase,title,price,seen_at) VALUES(?,?,?,?,?,?)',
    );
    repo.database.exec('BEGIN');
    for (let id = 1; id <= ROWS; id++) {
      const group = id % 4_000;
      insert.run(
        id,
        `slowo${group} drugie`,
        null,
        `Slowo${group} drugie tytul ${id}`,
        500 + (id % 3000),
        at((id % 20) + 0.5),
      );
    }
    repo.database.exec('COMMIT');
    const started = performance.now();
    const found = marketDiscovery(repo, { now: NOW });
    const elapsed = performance.now() - started;
    console.log(`discovery over ${ROWS} rows: ${elapsed.toFixed(0)} ms`);
    assert.equal(found.clusters.length, 50);
    assert.ok(found.total <= 300);
    assert.ok(elapsed < 1000, `took ${elapsed} ms`);
  } finally {
    repo.close();
  }
});

test('GET /api/discovery lists the clusters', async () => {
  const repository = new SqliteCatalogRepository(':memory:');
  saveStreamListings(
    repository,
    Array.from({ length: 4 }, (_, index) => ({
      id: index + 1,
      title: `Ostatnie życzenie tom ${index + 1}`,
      price: 2200,
    })),
    new Date(),
  );
  const server = createLocalAppServer({ catalogProvider: () => ({ repository }) });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(null)));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/discovery`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.clusters.length, 1);
    assert.equal(body.clusters[0].phrase, 'Ostatnie życzenie');
    assert.equal(body.clusters[0].count, 4);
    assert.equal(body.clusters[0].medianPrice, 2200);
    assert.equal(body.days, 21);
  } finally {
    await new Promise((resolve) => server.close(() => resolve(null)));
    repository.close();
  }
});

test('a stem joins word forms, a leading author name is skipped, descriptive words are ignored', () => {
  assert.equal(clusterOf('Komiks Wiedźmin')?.key, clusterOf('Wiedźmin komiksy')?.key);
  const authors = new Set(['ben macintyre']);
  assert.equal(clusterOf('Ben Macintyre Agent Zigzag', authors)?.key, 'agent zigzag');
  assert.equal(clusterOf('Agent Zigzag Ben Macintyre', authors)?.key, 'agent zigzag');
  // Without the author list the name is part of the key, as before.
  assert.equal(clusterOf('Ben Macintyre Agent Zigzag')?.key, 'ben macint');
  // A bare name is no title.
  assert.equal(clusterOf('Ben Macintyre', authors), null);
  // „Oficjalna” and „saga” describe the edition: the title words follow.
  assert.equal(clusterOf('Oficjalna księga kucharska')?.key, 'ksiega kuchar');
  assert.equal(clusterOf('Kompletna saga Wiedźmin'), null);
});

test('a removed work blocks clusters by stems, and stored keys are reworked once at start', () => {
  const repo = new SqliteCatalogRepository(':memory:');
  try {
    repo.createWork({
      id: 'w',
      title: 'Wiedźmin Ostatnie życzenie',
      authors: ['Andrzej Sapkowski'],
    });
    repo.database
      .prepare('INSERT INTO removed_works(work_id, title, removed_at) VALUES (?,?,?)')
      .run('w', 'Wiedźmin Ostatnie życzenie', at(0));
    const blocked = removedBlocker(repo);
    assert.equal(blocked(clusterOf('Wiedźminie komiksy')?.key.split(' ') ?? []), false);
    assert.equal(blocked(clusterOf('Wiedźminie Sapkowski')?.key.split(' ') ?? []), true);
    // Rows saved by the old rule (whole words) get the new key once.
    const insert = repo.database.prepare(
      'INSERT INTO stream_listings(item_id,cluster_key,phrase,title,price,seen_at) VALUES(?,?,?,?,?,?)',
    );
    insert.run(1, 'komiks wiedzmin', 'Komiks Wiedźmin', 'Komiks Wiedźmin', 3000, at(1));
    insert.run(2, 'komiksy wiedzmin', 'Wiedźmin komiksy', 'Wiedźmin komiksy', 3000, at(1));
    insert.run(3, 'zestaw x', null, 'Zestaw książek X', 3000, at(1));
    assert.deepEqual(reclusterListings(repo), { changed: 2, dropped: 1 });
    assert.deepEqual(
      stored(repo).map((row) => row.cluster_key),
      ['komiks wiedzm', 'komiks wiedzm'],
    );
  } finally {
    repo.close();
  }
});
