import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createProductionCatalog } from '../src/catalog-production.mjs';
import { addCopy, createCollection, linkWork, updateCopy } from '../src/collector.mjs';
import { createExtensionToken } from '../src/extension-pairing.mjs';
import { extensionAction } from '../src/extension-actions.mjs';
import { extensionTransit } from '../src/extension-transit.mjs';
import { createLocalAppServer } from '../src/local-app.mjs';
import { DEFAULT_EXTENSION_ID } from '../src/tailscale-access.mjs';
import { receivedBody, requestPath } from '../extension/shared.mjs';
import { daysText, receivedText, transitView } from '../extension/transit.mjs';

const EXTENSION = 'chrome-extension://' + DEFAULT_EXTENSION_ID;
const DAY = 86_400_000;
const NOW = Date.parse('2026-12-01T12:00:00Z');

/** Two collections sharing the book "Mort" (tom 2 / tom 5), plus "Kolor magii" and a missing tom 3. */
function world() {
  const catalog = createProductionCatalog({ databasePath: ':memory:' });
  const repository = catalog.repository;
  for (const [id, title] of [
    ['mort', 'Mort'],
    ['kolor', 'Kolor magii'],
  ])
    repository.createWork({ id, title, authors: ['Pratchett, Terry'] });
  const dysk = createCollection(repository, {
    name: 'Dysk',
    text: '1. Kolor magii\n2. Mort\n3. Eryk',
  });
  const mini = createCollection(repository, { name: 'Mini', text: '5. Mort' });
  const volume = (series, number) =>
    String(
      repository.database
        .prepare('SELECT id FROM collector_volumes WHERE series_id=? AND number=?')
        .get(series.id, number).id,
    );
  linkWork(repository, volume(dysk, 1), { workId: 'kolor' });
  linkWork(repository, volume(dysk, 2), { workId: 'mort' });
  linkWork(repository, volume(mini, 5), { workId: 'mort' });
  const ago = (days) => new Date(NOW - days * DAY).toISOString().slice(0, 10);
  const kolor = addCopy(repository, volume(dysk, 1), { status: 'ordered', acquiredOn: ago(20) });
  const mortA = addCopy(repository, volume(dysk, 2), { status: 'ordered', acquiredOn: ago(3) });
  const mortB = addCopy(repository, volume(mini, 5), { status: 'ordered', acquiredOn: ago(3) });
  return { catalog, repository, kolor, mortA, mortB, volume, dysk };
}
const status = (repository, id) =>
  repository.database.prepare('SELECT status FROM collector_copies WHERE id=?').get(id)?.status;
const byCopy = (a, b) => a.copyId.localeCompare(b.copyId);

test('the list: oldest first, a book of two collections once, with its days', () => {
  const { catalog, repository, kolor, mortA, mortB } = world();
  try {
    const answer = extensionTransit(repository, { at: NOW });
    assert.equal(answer.total, 2);
    assert.equal(answer.stale, 1);
    assert.deepEqual(
      answer.items.map((item) => [item.title, item.days, item.also]),
      [
        ['Kolor magii', 20, []],
        ['Mort', 3, ['Mini']],
      ],
    );
    assert.deepEqual(answer.items[0].copyIds, [kolor.id]);
    assert.deepEqual([...answer.items[1].copyIds].sort(), [mortA.id, mortB.id].sort());
    // A volume that already has a copy on the shelf is not "w drodze".
    updateCopy(repository, kolor.id, { status: 'owned' });
    assert.equal(extensionTransit(repository, { at: NOW }).total, 1);
  } finally {
    catalog.close?.();
  }
});

test('received: only copies still on their way, one transaction, idempotent', () => {
  const { catalog, repository, kolor, mortA, mortB, volume, dysk } = world();
  try {
    const eryk = addCopy(repository, volume(dysk, 3), { status: 'owned' });
    const answer = extensionAction(repository, {
      action: 'received',
      copyIds: [kolor.id, mortA.id, mortB.id, eryk.id, 'nie-ma-takiego'],
    });
    assert.equal(answer.status, 'done');
    assert.equal(answer.changed, 3);
    assert.deepEqual(
      [...answer.rejected].sort(byCopy),
      [
        { copyId: eryk.id, reason: 'ALREADY' },
        { copyId: 'nie-ma-takiego', reason: 'UNKNOWN_COPY' },
      ].sort(byCopy),
    );
    for (const id of [kolor.id, mortA.id, mortB.id]) assert.equal(status(repository, id), 'owned');
    // The second click: nothing left to change, no error, no second copy.
    const again = extensionAction(repository, {
      action: 'received',
      copyIds: [kolor.id, mortA.id],
    });
    assert.equal(again.status, 'nothing');
    assert.equal(again.changed, 0);
    assert.deepEqual(
      again.rejected.map((item) => item.reason),
      ['ALREADY', 'ALREADY'],
    );
    assert.equal(
      Number(repository.database.prepare('SELECT count(*) AS n FROM collector_copies').get().n),
      4,
    );
    assert.equal(extensionTransit(repository, { at: NOW }).total, 0);
  } finally {
    catalog.close?.();
  }
});

test('received refuses bad ids and rolls the whole list back when one write fails', () => {
  const { catalog, repository, kolor, mortA } = world();
  try {
    for (const copyIds of [
      undefined,
      [],
      [1],
      ['a b'],
      'c1',
      Array.from({ length: 61 }, (_, i) => 'c' + i),
    ])
      assert.throws(
        () => extensionAction(repository, { action: 'received', copyIds }),
        /INVALID_COPY_IDS/,
      );
    repository.database.exec(
      `CREATE TRIGGER boom BEFORE UPDATE ON collector_copies WHEN old.id = '${mortA.id}'
       BEGIN SELECT RAISE(ABORT, 'boom'); END`,
    );
    assert.throws(() =>
      extensionAction(repository, { action: 'received', copyIds: [kolor.id, mortA.id] }),
    );
    assert.equal(status(repository, kolor.id), 'ordered', 'rolled back');
    assert.equal(status(repository, mortA.id), 'ordered');
  } finally {
    catalog.close?.();
  }
});

test('HTTP: no token = 403, a token = saved/rejected; the list is open to the paired origin', async () => {
  const { catalog, repository, kolor } = world();
  const server = createLocalAppServer({ catalogProvider: () => catalog });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const send = (headers) =>
      fetch(base + '/api/extension/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: EXTENSION, ...headers },
        body: JSON.stringify({ action: 'received', copyIds: [kolor.id] }),
      });
    assert.equal((await send({})).status, 403);
    assert.equal(status(repository, kolor.id), 'ordered');
    const list = await fetch(base + '/api/extension/in-transit', {
      headers: { Origin: EXTENSION },
    });
    assert.equal(list.status, 200);
    assert.equal((await list.json()).total, 2);
    const token = createExtensionToken(repository);
    const done = await (await send({ 'X-BookFlip-Token': token })).json();
    assert.deepEqual(done.saved, [{ copyId: kolor.id }]);
    const twice = await (await send({ 'X-BookFlip-Token': token })).json();
    assert.equal(twice.status, 'nothing');
    assert.equal(twice.rejected[0].reason, 'ALREADY');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    catalog.close?.();
  }
});

test('the worker: the list and the received action only from the popup', () => {
  const popup = 'chrome-extension://abc/popup.html';
  assert.equal(requestPath({ type: 'bookflip:in-transit' }, popup), '/api/extension/in-transit');
  for (const sender of [
    'https://www.vinted.pl/items/1-x',
    'chrome-extension://abc/options.html',
    undefined,
    'junk',
  ]) {
    assert.equal(requestPath({ type: 'bookflip:in-transit' }, sender), null, String(sender));
    assert.equal(receivedBody({ type: 'bookflip:received', copyIds: ['c1'] }, sender), null);
  }
  assert.deepEqual(
    receivedBody({ type: 'bookflip:received', copyIds: ['c1', 'c1', 'c2'] }, popup),
    { action: 'received', copyIds: ['c1', 'c2'] },
  );
  for (const copyIds of [[], 'c1', [1], ['a b'], Array.from({ length: 61 }, (_, i) => 'c' + i)])
    assert.equal(receivedBody({ type: 'bookflip:received', copyIds }, popup), null);
  // The popup cannot smuggle a price or a state: the body holds only the ids.
  assert.deepEqual(
    Object.keys(receivedBody({ type: 'bookflip:received', copyIds: ['c1'], price: 1 }, popup)),
    ['action', 'copyIds'],
  );
});

test('popup texts: rows, the note about the oldest, the answer', () => {
  assert.equal(daysText(0), 'od dziś');
  assert.equal(daysText(1), 'od 1 dnia');
  assert.equal(daysText(5), 'od 5 dni');
  assert.equal(transitView({ items: [] }), null);
  const view = transitView({
    total: 2,
    staleDays: 14,
    items: [
      { copyIds: ['a'], title: 'Mort', number: 2, collection: 'Dysk', also: [], days: 20 },
      { copyIds: ['b', 'c'], title: 'Eryk', number: 4, collection: 'Dysk', also: ['X'], days: 2 },
    ],
  });
  assert.equal(view.head, 'W drodze (2)');
  assert.equal(view.note, 'Najstarsza czeka od 20 dni — sprawdź przesyłkę.');
  assert.deepEqual(view.allIds, ['a', 'b', 'c']);
  assert.equal(view.rows[1].meta, 'Dysk (też: X) · w drodze od 2 dni');
  assert.deepEqual([view.rows[0].late, view.rows[1].late], [true, false]);
  assert.equal(receivedText({ status: 'nothing' }), 'Nic do zmiany — już na półce.');
  assert.match(
    receivedText({ status: 'done', changed: 2, rejected: [{}] }),
    /Na półce: 2 egz\. Pominięto 1/,
  );
});

test('manifest: icons exist and are real PNGs, the notification uses the big one', () => {
  const dir = new URL('../extension/', import.meta.url);
  const manifest = JSON.parse(readFileSync(new URL('manifest.json', dir), 'utf8'));
  for (const size of ['16', '32', '48', '128']) {
    assert.equal(manifest.icons[size], `icons/icon-${size}.png`);
    assert.equal(manifest.action.default_icon[size], `icons/icon-${size}.png`);
    const png = readFileSync(new URL(manifest.icons[size], dir));
    assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
    assert.equal(png.readUInt32BE(16), Number(size));
    assert.equal(png.readUInt32BE(20), Number(size));
  }
  assert.match(
    readFileSync(new URL('notify.mjs', dir), 'utf8'),
    /getURL\('icons\/icon-128\.png'\)/,
  );
});
