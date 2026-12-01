import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { createProductionCatalog } from '../src/catalog-production.mjs';
import { addCopy, createCollection, linkWork } from '../src/collector.mjs';
import { extensionAction } from '../src/extension-actions.mjs';
import { extensionCards } from '../src/extension-cards.mjs';
import { cardFinishers, gapSellers, sellerGaps } from '../src/extension-seller-gaps.mjs';
import { bundleBody } from '../extension/shared.mjs';

const ISBNS = ['9788373196032', '9788324056309', '9788375780833', '9788373198470'];
const source = (name) => readFileSync(new URL('../extension/' + name, import.meta.url), 'utf8');
const scope = {};
runInNewContext(source('collection.js'), scope);
const panel = scope.bookflipCollection;

/** A collection of 4 volumes (books b1..b4; b4 owned) and Vinted offers: id → { book, price, seller, ... }. */
function fixture(offers) {
  const catalog = createProductionCatalog({ databasePath: ':memory:' });
  const repository = catalog.repository;
  const made = createCollection(repository, {
    name: 'Świat Dysku',
    text: '1. Tom 1\n2. Tom 2\n3. Tom 3\n4. Tom 4',
  });
  const editions = [];
  for (let index = 0; index < 4; index++) {
    const workId = 'b' + (index + 1);
    repository.createWork({
      id: workId,
      title: 'Tom ' + (index + 1),
      authors: ['Pratchett, Terry'],
    });
    editions.push(
      repository.createEditionForISBN({ workId, isbn: ISBNS[index], title: 'Tom ' + (index + 1) }),
    );
    const volume = repository.database
      .prepare('SELECT id FROM collector_volumes WHERE series_id=? AND number=?')
      .get(made.id, index + 1);
    linkWork(repository, volume.id, { workId });
  }
  const volumeOf = (number) =>
    repository.database
      .prepare('SELECT id FROM collector_volumes WHERE series_id=? AND number=?')
      .get(made.id, number).id;
  addCopy(repository, volumeOf(4), { status: 'owned', condition: 'good' });
  const addOffer = (id, spec) => {
    const offerId = 'Vinted:' + id;
    repository.upsertOffer({
      id: offerId,
      source: 'Vinted',
      normalizedUrl: 'https://www.vinted.pl/items/' + id + '-x',
      originalTitle: 'Oferta ' + id,
      currentPrice: spec.price,
      currency: 'PLN',
      availability: spec.availability ?? 'available',
      sellerId: spec.seller ?? '777',
      lastSeenAt: new Date().toISOString(),
    });
    repository.assignOfferToEdition(offerId, editions[spec.book - 1].id, {
      id: 'match-' + id,
      method: 'manual',
      status: 'active',
    });
    if (spec.set)
      repository.database
        .prepare('INSERT INTO offer_sets(offer_id, created_at, updated_at) VALUES (?, ?, ?)')
        .run(offerId, new Date().toISOString(), new Date().toISOString());
  };
  for (const [id, spec] of Object.entries(offers)) addOffer(id, spec);
  return { catalog, repository, volumeOf, addOffer };
}
const bundle = (repository, sellerId, offerIds) =>
  extensionAction(repository, { action: 'ordered_bundle', sellerId, offerIds });
const orderedCount = (repository) =>
  Number(
    repository.database
      .prepare("SELECT count(*) AS n FROM collector_copies WHERE status = 'ordered'")
      .get().n,
  );

test('seller-gaps names the parcel: offers of the seller that bring missing volumes, the open listing too', () => {
  const { catalog, repository } = fixture({
    1: { book: 1, price: 2000 },
    2: { book: 2, price: 1500 },
    3: { book: 3, price: 900 },
    4: { book: 3, price: 700, seller: '888' },
  });
  try {
    const all = sellerGaps(repository, { sellerId: '777' });
    assert.deepEqual([...all.bundle.offerIds].sort(), ['1', '2', '3']);
    assert.equal(all.bundle.volumes, 3);
    const open = sellerGaps(repository, { sellerId: '777', listingId: '2' });
    assert.equal(open.count, 2, 'the open listing is not listed');
    assert.deepEqual([...open.bundle.offerIds].sort(), ['1', '2', '3'], 'but it is in the parcel');
    assert.equal(open.bundle.offerIds[0], '2', 'and comes first');
    // The seller finishes the collection; with the open listing: „ten i jeszcze 2”.
    assert.deepEqual(open.completes, [{ collection: 'Świat Dysku', count: 3, open: 1 }]);
    assert.equal(
      [...panel.completes(open.completes)][0],
      'Kupując ten i jeszcze 2 tomy u tego sprzedawcy kończysz «Świat Dysku»',
    );
    assert.equal(
      [...panel.completes([{ collection: 'X', count: 1, open: 1 }])][0],
      'Kupując ten tom kończysz «X»',
    );
    assert.equal(
      sellerGaps(repository, { sellerId: '888' }).bundle,
      null,
      'one offer is no parcel',
    );
  } finally {
    catalog.close?.();
  }
});

test('the parcel is checked offer by offer; a foreign seller is rejected; idempotent', () => {
  const { catalog, repository } = fixture({
    1: { book: 1, price: 2000 },
    2: { book: 2, price: 1500 },
    3: { book: 3, price: 900, seller: '888' }, // another seller
    5: { book: 3, price: 900, availability: 'sold' },
    6: { book: 3, price: 800, set: true },
  });
  try {
    const answer = bundle(repository, '777', ['1', '2', '3', '5', '6', '404', '2']);
    assert.equal(answer.status, 'done');
    assert.equal(answer.changed, 2);
    assert.deepEqual(
      answer.saved.map((item) => item.offerId),
      ['1', '2'],
    );
    assert.deepEqual(
      Object.fromEntries(answer.rejected.map((item) => [item.offerId, item.reason])),
      {
        3: 'OTHER_SELLER',
        5: 'NOT_ACTIVE',
        6: 'NOT_CERTAIN',
        404: 'UNKNOWN_OFFER',
      },
    );
    assert.equal(orderedCount(repository), 2);
    // The same request again: every saved offer is already on its way, nothing is added.
    const again = bundle(repository, '777', ['1', '2']);
    assert.deepEqual([again.status, again.changed, again.saved.length], ['nothing', 0, 0]);
    assert.deepEqual(
      again.rejected.map((item) => item.reason),
      ['ALREADY', 'ALREADY'],
    );
    assert.equal(orderedCount(repository), 2);
    assert.match(panel.bundleResult(answer), /^Zapisano 2 tomy w drodze\. Pominięto 4:/);
    assert.match(panel.bundleResult(again), /^Nic do zmiany/);
  } finally {
    catalog.close?.();
  }
});

test('a volume offered twice is bought once; bad input is 400; a failing write rolls back all', () => {
  const { catalog, repository } = fixture({
    1: { book: 1, price: 2000 },
    2: { book: 1, price: 1800 }, // a second copy of volume 1
    3: { book: 2, price: 900 },
  });
  try {
    for (const body of [
      { sellerId: 'x', offerIds: ['1'] },
      { sellerId: '777', offerIds: [] },
      { sellerId: '777', offerIds: ['1', 'a'] },
      { sellerId: '777', offerIds: Array.from({ length: 11 }, (_, i) => String(i + 1)) },
      { sellerId: '777' },
    ])
      assert.throws(
        () => extensionAction(repository, { action: 'ordered_bundle', ...body }),
        (error) => error.statusCode === 400,
        JSON.stringify(body),
      );
    const answer = bundle(repository, '777', ['1', '2', '3']);
    assert.equal(answer.changed, 2);
    assert.deepEqual(answer.rejected, [{ offerId: '2', reason: 'DUPLICATE_VOLUME' }]);
  } finally {
    catalog.close?.();
  }
  // Atomic: when the second write throws, the first does not stay.
  const second = fixture({ 1: { book: 1, price: 100 }, 2: { book: 2, price: 100 } });
  try {
    second.repository.database.exec(
      `CREATE TRIGGER stop_second BEFORE INSERT ON collector_copies
         WHEN (SELECT count(*) FROM collector_copies WHERE status = 'ordered') >= 1
         BEGIN SELECT RAISE(ABORT, 'STOP'); END`,
    );
    assert.throws(() => bundle(second.repository, '777', ['1', '2']), /STOP/);
    assert.equal(orderedCount(second.repository), 0);
  } finally {
    second.catalog.close?.();
  }
});

test('the worker body: one seller, at most 10 clean ids, a profile page must be that seller', () => {
  const item = 'https://www.vinted.pl/items/100-mort';
  const message = { type: 'bookflip:bundle', sellerId: '777', offerIds: ['100', '2', '100'] };
  assert.deepEqual(bundleBody(message, item), {
    action: 'ordered_bundle',
    sellerId: '777',
    offerIds: ['100', '2'],
  });
  // On a listing the open listing must be part of the parcel.
  assert.equal(bundleBody({ ...message, offerIds: ['1', '2'] }, item), null);
  assert.notEqual(bundleBody(message, 'https://www.vinted.pl/member/777-x'), null);
  assert.equal(bundleBody(message, 'https://www.vinted.pl/member/778-x'), null);
  assert.equal(bundleBody(message, 'https://www.vinted.pl/catalog'), null);
  assert.equal(bundleBody(message, 'https://evil.example/items/100-x'), null);
  assert.equal(bundleBody({ ...message, offerIds: ['100', 'x'] }, item), null);
  assert.equal(bundleBody({ ...message, offerIds: [] }, item), null);
  assert.equal(
    bundleBody(
      { ...message, offerIds: Array.from({ length: 11 }, (_, i) => String(i + 100)) },
      item,
    ),
    null,
  );
  assert.equal(bundleBody({ ...message, sellerId: '7/../' }, item), null);
});

test('popup: a seller who finishes a collection is on top, „Dokup do mety” lists 1–2 volumes', () => {
  const { catalog, repository, addOffer, volumeOf } = fixture({
    1: { book: 1, price: 2000, seller: '10' },
    2: { book: 2, price: 1000, seller: '10' },
    3: { book: 3, price: 700, seller: '20' },
  });
  try {
    // Nobody offers all three missing volumes yet.
    let result = gapSellers(repository);
    assert.deepEqual(result.finish, []);
    assert.equal(result.sellers[0].sellerId, '10');
    // Seller 30 offers all three: finishes the collection and goes on top.
    addOffer(31, { book: 1, price: 500, seller: '30' });
    addOffer(32, { book: 2, price: 500, seller: '30' });
    addOffer(33, { book: 3, price: 500, seller: '30' });
    result = gapSellers(repository);
    assert.equal(result.sellers[0].sellerId, '30');
    assert.deepEqual(result.sellers[0].completes, [{ collection: 'Świat Dysku', count: 3 }]);
    assert.deepEqual(result.finish, [], 'three volumes are not „do mety” (at most 2)');
    // Own volume 1: two are left, seller 30 offers both.
    addCopy(repository, volumeOf(1), { status: 'owned' });
    result = gapSellers(repository);
    assert.equal(result.finish[0].sellerId, '30');
    assert.equal(result.finish[0].count, 2);
    assert.equal(result.finish[0].totalPrice, 1000);
    const rows = panel.finishRows(result);
    assert.match(
      rows[0].text.replace(/\s/g, ' '),
      /^Brakuje 2 tomy do końca «Świat Dysku» · razem 10,00 zł/,
    );
    assert.equal(rows[0].url, 'https://www.vinted.pl/member/30');
  } finally {
    catalog.close?.();
  }
});

test('list cards carry „kończy «X»” only when the seller of the card finishes its collection', () => {
  const { catalog, repository } = fixture({
    1: { book: 1, price: 2000 },
    2: { book: 2, price: 1500 },
    3: { book: 3, price: 900 },
    4: { book: 1, price: 800, seller: '888' }, // seller 888 brings one of three: no finish
  });
  try {
    const items = extensionCards(repository, ['1', '3', '4']);
    assert.deepEqual(
      items.map((item) => item.finishes),
      [['Świat Dysku'], ['Świat Dysku'], []],
    );
    const sandbox = {};
    for (const name of ['collection.js', 'card-state.js']) runInNewContext(source(name), sandbox);
    const { bookflipCardState: state } = sandbox;
    const shown = state.view({ item: items[0], pagePrice: 2000, state: items[0].status });
    assert.match(shown.text, /kończy «Świat Dysku»/);
    assert.doesNotMatch(
      state.view({ item: items[2], pagePrice: 800, state: items[2].status }).text,
      /kończy/,
    );
  } finally {
    catalog.close?.();
  }
});

test('panel button: two clicks, one request; none without pairing or with fewer than two offers', async () => {
  const data = {
    status: 'ok',
    sellerId: '777',
    bundle: { offerIds: ['1', '2', '3'], offers: 3, volumes: 3 },
  };
  assert.equal(panel.bundle(data).label, 'Kupione — w drodze: cała paczka (3 tomy)');
  assert.equal(panel.bundle({ ...data, bundle: null }), null);
  assert.equal(panel.bundle({ ...data, bundle: { offerIds: ['1'], offers: 1, volumes: 1 } }), null);
  assert.equal(panel.bundle({ ...data, sellerId: '7a' }), null);
  // On a listing the parcel must contain the open listing (the worker refuses it otherwise).
  assert.ok(panel.bundle(data, '2'), 'the open listing is in the parcel');
  assert.equal(panel.bundle(data, '9'), null, 'the open listing is not in the parcel: no button');
  assert.ok(panel.bundle(data), 'on a profile there is no listing to check');
  const make = () => {
    const el = { children: [], hidden: false, disabled: false, listeners: {}, textContent: '' };
    el.addEventListener = (type, fn) => (el.listeners[type] = fn);
    el.append = (...nodes) => el.children.push(...nodes);
    return el;
  };
  const sandbox = {
    document: { createElement: make },
    setTimeout: () => 0,
    clearTimeout() {},
    Date: { now: () => clock },
    Intl,
  };
  let clock = 1_000_000;
  runInNewContext(source('collection.js'), sandbox);
  const mount = sandbox.bookflipCollection.mountBundle;
  const container = make();
  mount(container, data, false, async () => ({ ok: true }));
  assert.equal(container.children.length, 0, 'not paired: no button');
  const sent = [];
  mount(container, data, true, async (message) => {
    sent.push(message);
    return { ok: true, data: { status: 'done', changed: 3, rejected: [] } };
  });
  const [button, , note] = container.children;
  await button.listeners.click();
  assert.equal(sent.length, 0, 'the first click only asks');
  assert.match(button.textContent, /^Potwierdź: zapisać 3 tomy/);
  // A fast double click or a held Enter (< 700 ms after arming) is not a confirmation.
  clock += 300;
  await button.listeners.click();
  assert.equal(sent.length, 0, 'too fast: still only asking');
  assert.match(button.textContent, /^Potwierdź/);
  clock += 500;
  const second = button.listeners.click();
  button.disabled = true; // the real button is disabled by the first send; a second click returns
  await button.listeners.click();
  await second;
  assert.equal(sent.length, 1, 'one request');
  assert.deepEqual(
    [sent[0].type, sent[0].sellerId, [...sent[0].offerIds]],
    ['bookflip:bundle', '777', ['1', '2', '3']],
  );
  assert.equal(note.textContent, 'Zapisano 3 tomy w drodze.');
});

test('card finishers: only buyable cards of the seller, cached per seller until the collection changes', () => {
  const { catalog, repository, addOffer } = fixture({
    1: { book: 1, price: 2000 },
    2: { book: 2, price: 1500 },
    3: { book: 3, price: 900 },
    5: { book: 1, price: 3000 }, // a second copy of volume 1, marked a wrong match below
  });
  try {
    repository.database
      .prepare(
        "INSERT INTO deal_verdicts(offer_id, verdict, created_at) VALUES (?, 'wrong_match', ?)",
      )
      .run('Vinted:5', new Date().toISOString());
    const card = (id) => ({ offerId: 'Vinted:' + id, sellerId: '777' });
    let clock = 1_000_000;
    const ask = (ids) => cardFinishers(repository, ids.map(card), { now: () => clock });
    const names = (map) => [...map].map(([id, list]) => [id, list.join('+')]);
    assert.deepEqual(
      names(ask(['1', '5'])),
      [['Vinted:1', 'Świat Dysku']],
      'wrong match: no badge',
    );
    // A new match of the offers is seen at once (part of the stamp).
    addOffer('6', { book: 3, price: 800 });
    assert.deepEqual(names(ask(['6'])), [['Vinted:6', 'Świat Dysku']]);
    // A change the stamp does not see (availability) waits for the 60 s TTL.
    repository.database
      .prepare("UPDATE offers SET availability = 'sold' WHERE id = 'Vinted:6'")
      .run();
    assert.deepEqual(names(ask(['6'])), [['Vinted:6', 'Świat Dysku']], 'cached');
    clock += 61_000;
    assert.deepEqual(names(ask(['6'])), [], 'after the TTL a sold offer finishes nothing');
    // An order saved drops the cache at once: nothing left to finish.
    bundle(repository, '777', ['1', '2', '3']);
    assert.deepEqual(names(ask(['1'])), []);
  } finally {
    catalog.close?.();
  }
});

test('card finishers: a verdict replaced in place (same count) is seen within the cache TTL', () => {
  const { catalog, repository } = fixture({
    1: { book: 1, price: 2000 },
    2: { book: 2, price: 1500 },
    3: { book: 3, price: 900 },
  });
  try {
    repository.database
      .prepare(
        "INSERT INTO deal_verdicts(offer_id, verdict, created_at) VALUES ('Vinted:1', 'wrong_match', '2026-12-01T10:00:00Z')",
      )
      .run();
    const ask = () =>
      cardFinishers(repository, [{ offerId: 'Vinted:1', sellerId: '777' }], { now: () => 1_000 });
    assert.equal(ask().size, 0, 'wrong match: no badge');
    repository.database
      .prepare(
        "UPDATE deal_verdicts SET verdict = 'good', created_at = '2026-12-01T11:00:00Z' WHERE offer_id = 'Vinted:1'",
      )
      .run();
    assert.equal(ask().size, 1, 'a changed verdict drops the cached seller at once');
  } finally {
    catalog.close?.();
  }
});
