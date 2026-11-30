import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createProductionCatalog } from '../src/catalog-production.mjs';

test('identification batch continues after transient resolver failure', async () => {
  const catalog = createProductionCatalog({ databasePath: ':memory:' });
  try {
    catalog.ingestOffers(
      [
        {
          source: 'fixture',
          url: 'https://example.test/items/101',
          title: 'First printing',
          price: 120,
        },
        {
          source: 'fixture',
          url: 'https://example.test/items/102',
          title: 'Second printing',
          price: 130,
        },
      ],
      new Date('2026-01-01T10:00:00Z'),
    );
    const jobs = catalog.repository.database
      .prepare('SELECT offer_id FROM identification_jobs ORDER BY created_at,id')
      .all();
    assert.equal(jobs.length, 2);
    const first = jobs[0].offer_id;
    catalog.resolver.resolve = async ({ offerId }) =>
      offerId === first
        ? Promise.reject(
            Object.assign(Error('TEMPORARY_METADATA_FAILURE'), { status: 503, retryable: true }),
          )
        : { decision: 'review_required', reason: ['no_isbn_evidence'] };
    const result = await catalog.processQueued(2);
    assert.equal(result.processed, 1);
    assert.equal(result.failed, 1);
    const rows = catalog.repository.database
      .prepare('SELECT offer_id,status,run_after FROM identification_jobs')
      .all();
    assert.equal(rows.find((row) => row.offer_id === first).status, 'retry_wait');
    assert.ok(rows.find((row) => row.offer_id === first).run_after);
    assert.equal(rows.find((row) => row.offer_id !== first).status, 'review_required');
  } finally {
    catalog.close();
  }
});

test('the scanner no longer awaits remote ISBN resolution before responding', () => {
  const app =
    readFileSync(new URL('../src/scan-engine.mjs', import.meta.url), 'utf8') +
    readFileSync(new URL('../src/background-jobs.mjs', import.meta.url), 'utf8');
  assert.match(app, /scheduleCatalogResolution\(catalog\)/);
  assert.doesNotMatch(app, /await catalogStore\.processQueued\(\)/);
  assert.match(app, /runningCatalogResolution/);
});

test('an ISBN unknown to the national sources stays in the review queue instead of closing the job', async () => {
  const catalog = createProductionCatalog({ databasePath: ':memory:' });
  try {
    catalog.ingestOffers(
      [
        {
          source: 'fixture',
          url: 'https://example.test/items/201',
          title: 'Obscure book',
          price: 120,
        },
      ],
      new Date('2026-01-01T10:00:00Z'),
    );
    catalog.resolver.resolve = async () => ({
      decision: 'not_found',
      reason: ['isbn_not_found_in_metadata_sources'],
    });
    await catalog.processQueued(1);
    const job = catalog.repository.database
      .prepare('SELECT status,result_json FROM identification_jobs')
      .get();
    assert.equal(job.status, 'review_required');
    assert.equal(JSON.parse(job.result_json).decision, 'not_found');
  } finally {
    catalog.repository.close();
  }
});

test('a placeholder price is stored as unknown instead of polluting price history', () => {
  const catalog = createProductionCatalog({ databasePath: ':memory:' });
  try {
    catalog.ingestOffers(
      [
        {
          source: 'fixture',
          url: 'https://example.test/items/301',
          title: 'Joke price',
          price: 1_000_000,
        },
        {
          source: 'fixture',
          url: 'https://example.test/items/302',
          title: 'Real price',
          price: 3200,
        },
      ],
      new Date('2026-01-01T10:00:00Z'),
    );
    const rows = catalog.repository.database
      .prepare('SELECT original_title t,current_price p FROM offers ORDER BY t')
      .all();
    assert.deepEqual(
      rows.map((r) => [r.t, r.p]),
      [
        ['Joke price', null],
        ['Real price', 3200],
      ],
    );
    assert.equal(
      catalog.repository.database.prepare('SELECT count(*) n FROM offer_price_history').get().n,
      1,
    );
  } finally {
    catalog.repository.close();
  }
});

test('a placeholder price saved before the limit is cleared once at start', async () => {
  const { runStartupJobs } = await import('../src/startup-jobs.mjs');
  const catalog = createProductionCatalog({ databasePath: ':memory:' });
  try {
    const at = new Date('2026-01-01T10:00:00Z');
    catalog.ingestOffers(
      [
        {
          source: 'fixture',
          url: 'https://example.test/items/401',
          title: 'Old joke',
          price: 3200,
        },
      ],
      at,
    );
    const db = catalog.repository.database;
    db.prepare('UPDATE offers SET current_price=1000000').run();
    db.prepare('UPDATE offer_price_history SET price=1000000').run();
    db.prepare("DELETE FROM app_preferences WHERE key='implausible_prices_v1'").run();
    const report = runStartupJobs(catalog.repository, { env: { BOOKFLIP_STARTER_PROFILES: '0' } });
    assert.deepEqual(report.prices, { offers: 1, observations: 1 });
    assert.equal(db.prepare('SELECT current_price p FROM offers').get().p, null);
    assert.equal(
      runStartupJobs(catalog.repository, { env: { BOOKFLIP_STARTER_PROFILES: '0' } }).prices
        .skipped,
      true,
    );
  } finally {
    catalog.repository.close();
  }
});
