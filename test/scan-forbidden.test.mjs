import test from 'node:test';
import assert from 'node:assert/strict';
import { searchOffers } from '../scan-engine.mjs';

const forbidden = () =>
  Object.assign(Error('SOURCE_HTTP_403'), { status: 403, blocked: false, retryable: true });
const okPage = { offers: [], pagination: { state: 'last' }, rejected: {} };
const run = (scanner, queries = ['a', 'b', 'c']) =>
  searchOffers({ queries, sources: ['Vinted'] }, { scanner, retryWait: async () => {} });

test('two 403 in a row block the source and later phrases do not ask it', async () => {
  let calls = 0;
  const result = await run(async () => {
    calls++;
    throw forbidden();
  });
  assert.equal(calls, 2);
  const diagnostics = result.results?.map((row) => row.diagnostic) ?? [];
  assert.equal(diagnostics.length, 3);
  assert.ok(diagnostics.every((d) => d.blocked === true && d.code === 'SOURCE_HTTP_403'));
  assert.equal(diagnostics.filter((d) => d.skipped).length, 2);
});

test('a 403 followed by a 200 does not block the source', async () => {
  let calls = 0;
  const result = await run(async () => {
    calls++;
    if (calls === 1) throw forbidden();
    return okPage;
  });
  assert.equal(calls, 4);
  assert.ok(result.results.every((row) => row.status === 'ok' && !row.diagnostic));
});

test('429 keeps retrying up to the limit and does not block', async () => {
  let calls = 0;
  const result = await run(async () => {
    calls++;
    throw Object.assign(Error('SOURCE_HTTP_429'), { status: 429, retryable: true });
  }, ['a']);
  assert.equal(calls, 3);
  assert.equal(result.results[0].diagnostic.blocked, false);
});

test('CAPTCHA blocks at once, as before', async () => {
  let calls = 0;
  const result = await run(async () => {
    calls++;
    throw Object.assign(Error('SOURCE_CAPTCHA'), { status: 403, blocked: true });
  });
  assert.equal(calls, 1);
  assert.ok(result.results.every((row) => row.diagnostic.blocked === true));
});
