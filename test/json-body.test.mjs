import assert from 'node:assert/strict';
import test from 'node:test';

import { SqliteCatalogRepository } from '../sqlite-catalog-repository.mjs';

test('a JSON body that is not an object is a 400, never a 500', async () => {
  const { createLocalAppServer } = await import('../local-app.mjs');
  const repo = new SqliteCatalogRepository(':memory:');
  const server = createLocalAppServer({ catalogProvider: () => ({ repository: repo }) });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(null)));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    for (const body of ['null', '[]', '5', '"text"']) {
      const response = await fetch(`${base}/api/identification-jobs/x/decision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: base },
        body,
      });
      assert.equal(response.status, 400, body);
      assert.equal((await response.json()).error, 'JSON_OBJECT_REQUIRED', body);
    }
  } finally {
    await new Promise((resolve) => server.close(() => resolve(null)));
    repo.close();
  }
});

test('a bulk approval of 400 items is not refused as too large', async () => {
  const { createLocalAppServer } = await import('../local-app.mjs');
  const repo = new SqliteCatalogRepository(':memory:');
  const server = createLocalAppServer({ catalogProvider: () => ({ repository: repo }) });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(null)));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const items = Array.from({ length: 400 }, (_, i) => ({
      jobId: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
      editionId: `00000000-0000-4000-9000-${String(i).padStart(12, '0')}`,
    }));
    const post = (path, body) =>
      fetch(`${base}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: base },
        body: JSON.stringify(body),
      });
    assert.notEqual((await post('/api/review-batches/quick/apply', { items })).status, 413);
    assert.notEqual((await post('/api/identification-jobs/sure-apply', { items })).status, 413);
    // Other routes keep the small limit.
    const big = { text: 'x'.repeat(40_000) };
    assert.equal((await post('/api/identification-jobs/x/decision', big)).status, 413);
  } finally {
    await new Promise((resolve) => server.close(() => resolve(null)));
    repo.close();
  }
});
