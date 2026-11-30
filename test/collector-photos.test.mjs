import assert from 'node:assert/strict';
import test from 'node:test';

import { createProductionCatalog } from '../src/catalog-production.mjs';
import { addCopy, collectionDetail, createCollection, deleteCopy } from '../src/collector.mjs';
import { copyPhoto, imageType, setCopyPhoto } from '../src/collector-photos.mjs';
import { createLocalAppServer } from '../src/local-app.mjs';

// A JPEG head and some bytes: enough for the type check (the bytes are not decoded).
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(300, 7)]);
const dataUrl = (bytes, type = 'image/jpeg') => `data:${type};base64,${bytes.toString('base64')}`;

test('the image type comes from the bytes', () => {
  assert.equal(imageType(JPEG), 'image/jpeg');
  assert.equal(
    imageType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])),
    'image/png',
  );
  assert.equal(imageType(Buffer.from('RIFF0000WEBPVP8 ')), 'image/webp');
  assert.equal(imageType(Buffer.from('<svg onload=alert(1)>')), null);
});

test('a photo of an owned copy becomes the cover of its volume; removed with the copy; over HTTP', async () => {
  const catalog = createProductionCatalog({ databasePath: ':memory:' });
  const repository = catalog.repository;
  const { id } = createCollection(repository, { name: 'WH', text: '1. Nekropolia\n2. Zdrajca' });
  const [first, second] = collectionDetail(repository, id).volumes;
  const owned = addCopy(repository, first.id, {});
  const ordered = addCopy(repository, second.id, { status: 'ordered' });
  assert.throws(
    () =>
      setCopyPhoto(repository, owned.id, {
        dataUrl: dataUrl(Buffer.from('<svg>'.repeat(50)), 'image/svg+xml'),
      }),
    /INVALID_PHOTO/,
  );
  assert.throws(
    () => setCopyPhoto(repository, owned.id, { dataUrl: 'http://x/y.jpg' }),
    /INVALID_PHOTO/,
  );
  assert.throws(
    () => setCopyPhoto(repository, 'nope', { dataUrl: dataUrl(JPEG) }),
    /COPY_NOT_FOUND/,
  );
  const saved = setCopyPhoto(
    repository,
    owned.id,
    { dataUrl: dataUrl(JPEG), width: 1200, height: 1600 },
    { now: () => new Date('2026-11-28T10:00:00Z') },
  );
  assert.equal(
    saved.photo,
    `/api/collector/copies/${owned.id}/photo?v=2026-11-28T10%3A00%3A00.000Z`,
  );
  setCopyPhoto(repository, ordered.id, { dataUrl: dataUrl(JPEG) });
  let detail = collectionDetail(repository, id);
  assert.equal(detail.volumes[0].cover, saved.photo);
  assert.equal(detail.volumes[0].ownPhoto, true);
  assert.equal(detail.volumes[0].copies[0].photo, saved.photo);
  // A copy on its way keeps its photo but does not make the cover.
  assert.equal(detail.volumes[1].ownPhoto, false);
  assert.match(detail.volumes[1].copies[0].photo, /photo\?v=/);
  const server = createLocalAppServer({ catalogProvider: () => catalog });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const image = await fetch(base + saved.photo);
    assert.equal(image.status, 200);
    assert.equal(image.headers.get('content-type'), 'image/jpeg');
    assert.equal(Buffer.from(await image.arrayBuffer()).length, JPEG.length);
    const big = await fetch(`${base}/api/collector/copies/${owned.id}/photo`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Origin: base },
      body: JSON.stringify({ dataUrl: dataUrl(Buffer.concat([JPEG, Buffer.alloc(200_000)])) }),
    });
    assert.equal(big.status, 200);
    assert.equal((await big.json()).bytes, JPEG.length + 200_000);
    const removed = await fetch(`${base}/api/collector/copies/${owned.id}/photo`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Origin: base },
      body: '{}',
    });
    assert.deepEqual(await removed.json(), { deleted: true });
    assert.equal((await fetch(`${base}/api/collector/copies/${owned.id}/photo`)).status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
  deleteCopy(repository, ordered.id);
  assert.equal(copyPhoto(repository, ordered.id), null);
  catalog.close?.();
});
