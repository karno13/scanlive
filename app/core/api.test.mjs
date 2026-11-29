import test from 'node:test';
import assert from 'node:assert/strict';
import { json } from './api.js';

test('JSON API returns parsed successful payload', async () => {
  assert.deepEqual(await json('/example', undefined, async () => ({
    ok: true, json: async () => ({ value: 5 }),
  })), { value: 5 });
});
test('JSON API exposes a server error code', async () => {
  await assert.rejects(json('/example', undefined, async () => ({
    ok: false, status: 503, json: async () => ({ error: 'CATALOG_DISABLED' }),
  })), /CATALOG_DISABLED/);
});
test('JSON API reports the HTTP code when the body is not JSON', async () => {
  const broken = () => Promise.reject(new SyntaxError('Unexpected end of JSON input'));
  await assert.rejects(
    json('/example', undefined, async () => ({ ok: false, status: 502, json: broken })),
    /HTTP_502/,
  );
  await assert.rejects(
    json('/example', undefined, async () => ({ ok: true, status: 200, json: broken })),
    /INVALID_RESPONSE/,
  );
});
test('JSON API passes a JSON null reply through', async () => {
  assert.equal(await json('/example', undefined, async () => ({ ok: true, json: async () => null })), null);
});
test('a write without a content type is sent as JSON; a read and an explicit type are left alone', async () => {
  const { jsonOptions } = await import('./api.js');
  assert.deepEqual(jsonOptions({ method: 'DELETE' }), { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.deepEqual(jsonOptions({ method: 'post', body: '{"a":1}' }), { method: 'post', headers: { 'Content-Type': 'application/json' }, body: '{"a":1}' });
  assert.deepEqual(jsonOptions({ method: 'PUT', headers: { 'content-type': 'application/json' }, body: '{}' }), { method: 'PUT', headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal(jsonOptions(undefined), undefined);
  const get = { signal: null };
  assert.equal(jsonOptions(get), get);
  let sent;
  await json('/x', { method: 'DELETE' }, async (url, options) => ((sent = options), { ok: true, json: async () => ({}) }));
  assert.equal(sent.headers['Content-Type'], 'application/json');
});
