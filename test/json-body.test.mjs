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
