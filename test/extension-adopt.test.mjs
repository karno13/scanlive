import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { createProductionCatalog } from '../src/catalog-production.mjs';
import { addCopy, createCollection, linkWork } from '../src/collector.mjs';
import { extensionAction } from '../src/extension-actions.mjs';
import { collectionContext } from '../src/extension-collection.mjs';
import { editionMarket, limitProposal } from '../src/extension-market.mjs';
import { gapSellers, resolveSeller, sellerGaps } from '../src/extension-seller-gaps.mjs';
import { actionBody } from '../extension/shared.mjs';

const scope = {};
runInNewContext(
  readFileSync(new URL('../extension/collection.js', import.meta.url), 'utf8'),
  scope,
);
const panel = scope.bookflipCollection;
const NOW = new Date().toISOString();

/**
 * Two collections named like universes of the same book (Alfa, Beta); the Polish book „Legion” is a
 * volume of none but carries both names; listing 200 is matched to it, 201 has only a title.
 */
function fixture({ language = null } = {}) {
  const catalog = createProductionCatalog({ databasePath: ':memory:' });
  const repository = catalog.repository;
  repository.createWork({ id: 'legion', title: 'Legion', authors: ['Abnett, Dan'] });
  const edition = repository.createEditionForISBN({
    workId: 'legion',
    isbn: '9788373196032',
    title: 'Legion',
  });
  for (const name of ['alfa', 'beta'])
    repository.database
      .prepare(
        "INSERT INTO edition_series(edition_id, name, normalized_name, kind, source) VALUES (?, ?, ?, 'universe', 'test')",
      )
      .run(edition.id, name, name);
  if (language) repository.database.prepare('UPDATE editions SET language=?').run(language);
  const offer = (id, title, price = 1500) =>
    repository.upsertOffer({
      id: 'Vinted:' + id,
      source: 'Vinted',
      normalizedUrl: 'https://www.vinted.pl/items/' + id + '-x',
      originalTitle: title,
      currentPrice: price,
      currency: 'PLN',
      availability: 'available',
      sellerId: '777',
      lastSeenAt: NOW,
    });
  offer('200', 'Legion');
  repository.assignOfferToEdition('Vinted:200', edition.id, {
    id: 'm200',
    method: 'manual',
    status: 'active',
  });
  offer('201', 'Legion');
  const alfa = createCollection(repository, { name: 'Alfa', text: '1. Pierwszy' });
  const beta = createCollection(repository, { name: 'Beta', text: '1. Inny' });
  return { catalog, repository, alfa, beta, edition, offer };
}
const volumes = (repository) =>
  Number(repository.database.prepare('SELECT count(*) AS n FROM collector_volumes').get().n);
const input = (id) => ({ id, title: 'Legion', isbnText: '' });
const codeOf = (work) => {
  try {
    work();
  } catch (error) {
    return [error.message, error.statusCode];
  }
  return null;
};
const act = (repository, id, rest) => extensionAction(repository, { ...input(id), ...rest });

test('a certain book of no collection that fits two: the context lists them (read only), a title never does', () => {
  const { catalog, repository } = fixture();
  try {
    const before = volumes(repository);
    const known = collectionContext(repository, input('200'));
    assert.equal(known.status, 'none');
    assert.deepEqual(known.fits.map((fit) => [fit.collection, fit.number]).sort(), [
      ['Alfa', 2],
      ['Beta', 2],
    ]);
    // The same book by title only (no match, no ISBN): nothing to add.
    assert.deepEqual(collectionContext(repository, input('201')), { status: 'none' });
    assert.equal(volumes(repository), before);
  } finally {
    catalog.close?.();
  }
});

test('a foreign edition offers no collection', () => {
  const { catalog, repository } = fixture({ language: 'angielski' });
  try {
    assert.deepEqual(collectionContext(repository, input('200')), { status: 'none' });
    assert.deepEqual(
      codeOf(() => act(repository, '200', { action: 'adopt', collectionId: 'x' })),
      ['MATCH_NOT_CERTAIN', 409],
    );
  } finally {
    catalog.close?.();
  }
});

test('adopt: the server checks the collection, writes once, a second click changes nothing', () => {
  const { catalog, repository, alfa, beta } = fixture();
  try {
    const before = volumes(repository);
    // Unknown or malformed collection, an uncertain listing: nothing written.
    assert.deepEqual(
      codeOf(() => act(repository, '200', { action: 'adopt', collectionId: 'nope' })),
      ['NOT_A_FIT', 409],
    );
    assert.deepEqual(
      codeOf(() => act(repository, '200', { action: 'adopt', collectionId: '../x' })),
      ['INVALID_COLLECTION', 400],
    );
    assert.deepEqual(
      codeOf(() => act(repository, '201', { action: 'adopt', collectionId: alfa.id })),
      ['MATCH_NOT_CERTAIN', 409],
    );
    assert.equal(volumes(repository), before);
    const first = act(repository, '200', { action: 'adopt', collectionId: alfa.id });
    assert.deepEqual(
      [first.status, first.changed, first.volumes],
      ['done', 1, [{ number: 2, collection: 'Alfa' }]],
    );
    assert.equal(volumes(repository), before + 1);
    const again = act(repository, '200', { action: 'adopt', collectionId: alfa.id });
    assert.deepEqual([again.status, again.changed], ['nothing', 0]);
    // Now a volume of Alfa: no second collection is added by another click either.
    assert.equal(
      act(repository, '200', { action: 'adopt', collectionId: beta.id }).status,
      'nothing',
    );
    assert.equal(volumes(repository), before + 1);
    const context = collectionContext(repository, input('200'));
    assert.equal(context.status, 'ok');
    assert.equal(context.volumes[0].state, 'missing');
  } finally {
    catalog.close?.();
  }
});

test('adopt: a book the owner removed from the catalogue is refused', () => {
  const { catalog, repository, alfa } = fixture();
  try {
    repository.database
      .prepare(
        "INSERT INTO removed_works(work_id, title, removed_at) VALUES ('legion', 'Legion', ?)",
      )
      .run(NOW);
    assert.deepEqual(
      codeOf(() => act(repository, '200', { action: 'adopt', collectionId: alfa.id })),
      ['WORK_REMOVED', 409],
    );
  } finally {
    catalog.close?.();
  }
});

test('the proposal of „Kupuję do”: 4-week median down to whole zł, at least 3 offers, recomputed by the server', () => {
  assert.equal(limitProposal([1000, 2000]), null);
  assert.equal(limitProposal([1000, 1500, 2599]), 1500);
  assert.equal(limitProposal([1250, 1500, 1990, 2500]), 1700);
  assert.equal(limitProposal([50, 60, 70]), null);
  const { catalog, repository, alfa, edition, offer } = fixture();
  try {
    // „Legion” becomes volume 2 of Alfa, missing.
    act(repository, '200', { action: 'adopt', collectionId: alfa.id });
    const limit = () =>
      repository.database
        .prepare('SELECT max_price AS m FROM collector_volumes WHERE series_id=? AND number=2')
        .get(alfa.id).m;
    assert.equal(editionMarket(repository, input('200')).limitProposal, null);
    assert.deepEqual(
      codeOf(() => act(repository, '200', { action: 'limit', basis: 'median', price: 5 })),
      ['NO_PROPOSAL', 409],
    );
    assert.equal(limit(), null);
    for (const [index, price] of [1250, 1990, 2500].entries()) {
      offer('30' + index, 'Legion', price);
      repository.assignOfferToEdition('Vinted:30' + index, edition.id, {
        id: 'm30' + index,
        method: 'manual',
        status: 'active',
      });
    }
    // An unavailable offer is no price of the market: it does not move the proposal.
    offer('310', 'Legion', 9900);
    repository.assignOfferToEdition('Vinted:310', edition.id, {
      id: 'm310',
      method: 'manual',
      status: 'active',
    });
    repository.database
      .prepare("UPDATE offers SET availability = 'unavailable' WHERE id = 'Vinted:310'")
      .run();
    // The listing itself (200, 1500) is left out too: 1250, 1990, 2500 -> median 1990 -> 1900,
    // whatever price the client names.
    assert.equal(editionMarket(repository, input('200')).limitProposal, 1900);
    const result = act(repository, '200', { action: 'limit', basis: 'median', price: 1 });
    assert.deepEqual([result.status, result.changed], ['done', 1]);
    assert.equal(result.price, 1900, 'the answer names the amount really saved');
    assert.equal(limit(), 1900);
    // A second click leaves the limit that is set.
    assert.equal(act(repository, '200', { action: 'limit', basis: 'median' }).status, 'nothing');
    assert.equal(limit(), 1900);
  } finally {
    catalog.close?.();
  }
});

test('panel: proposal button next to the listing price, adopt buttons per candidate, hint without pairing', () => {
  const ok = {
    status: 'ok',
    works: 1,
    volumes: [{ state: 'missing', collection: 'A', number: 1, maxPrice: null }],
  };
  const market = { status: 'ok', limitProposal: 1700 };
  const list = panel.actions(ok, 1500, true, market);
  assert.deepEqual(
    [...list].map((item) => [item.action, item.basis ?? null, item.price ?? null]),
    [
      ['limit', null, 1500],
      ['limit', 'median', null],
      ['ordered', null, null],
    ],
  );
  assert.equal(panel.actions(ok, 1500, true, { status: 'ok', limitProposal: null }).length, 2);
  // The same amount as the listing price is one button.
  assert.equal(panel.actions(ok, 1700, true, market).length, 2);
  const none = {
    status: 'none',
    fits: [
      { collectionId: 'a', collection: 'Alfa', number: 2 },
      { collectionId: 'b', collection: 'Beta', number: 4 },
    ],
  };
  assert.deepEqual(
    [...panel.actions(none, null, true)].map((item) => [
      item.action,
      item.collectionId,
      item.label,
    ]),
    [
      ['adopt', 'a', 'Dodaj do «Alfa» (propozycja wg serii/etykiety)'],
      ['adopt', 'b', 'Dodaj do «Beta» (propozycja wg serii/etykiety)'],
    ],
  );
  assert.equal(panel.actions(none, null, false)[0].hint != null, true);
  assert.equal(panel.actions({ status: 'none' }, null, true).length, 0);
});

test('the worker builds the adopt and median bodies only from clean input', () => {
  const sender = 'https://www.vinted.pl/items/200-x';
  const base = { type: 'bookflip:action', id: '200', title: 'Legion', isbnText: '' };
  assert.deepEqual(actionBody({ ...base, action: 'adopt', collectionId: 'abc-1' }, sender), {
    action: 'adopt',
    id: '200',
    title: 'Legion',
    isbnText: '',
    collectionId: 'abc-1',
  });
  assert.equal(actionBody({ ...base, action: 'adopt' }, sender), null);
  assert.equal(actionBody({ ...base, action: 'adopt', collectionId: 'a b' }, sender), null);
  const median = actionBody({ ...base, action: 'limit', basis: 'median', price: 99 }, sender);
  assert.equal(median.basis, 'median');
  assert.equal('price' in median, false);
  assert.equal(actionBody({ ...base, action: 'limit' }, sender), null);
});

/** A collection X of volumes 1..3 (books b1..b3, one edition each). */
function sellerFixture(offers) {
  const catalog = createProductionCatalog({ databasePath: ':memory:' });
  const repository = catalog.repository;
  const made = createCollection(repository, { name: 'X', text: '1. Jeden\n2. Dwa\n3. Trzy' });
  const editions = [];
  ['9788373196032', '9788324056309', '9788375780833'].forEach((isbn, index) => {
    const workId = 'b' + (index + 1);
    repository.createWork({ id: workId, title: 'Tom ' + (index + 1), authors: ['A, B'] });
    editions.push(repository.createEditionForISBN({ workId, isbn, title: 'Tom ' + (index + 1) }));
    const volume = repository.database
      .prepare('SELECT id FROM collector_volumes WHERE series_id=? AND number=?')
      .get(made.id, index + 1);
    linkWork(repository, volume.id, { workId });
  });
  for (const [id, spec] of Object.entries(offers)) {
    repository.upsertOffer({
      id: 'Vinted:' + id,
      source: 'Vinted',
      normalizedUrl: 'https://www.vinted.pl/items/' + id + '-x',
      originalTitle: 'Oferta ' + id,
      currentPrice: spec.price ?? 1000,
      currency: 'PLN',
      availability: spec.availability ?? 'available',
      sellerId: spec.seller === undefined ? '777' : spec.seller,
      lastSeenAt: NOW,
    });
    for (const book of [].concat(spec.book))
      repository.assignOfferToEdition('Vinted:' + id, editions[book - 1].id, {
        id: 'match-' + id + '-' + book,
        method: 'manual',
        status: 'active',
      });
  }
  const volumeOf = (number) =>
    repository.database
      .prepare('SELECT id FROM collector_volumes WHERE series_id=? AND number=?')
      .get(made.id, number).id;
  return { catalog, repository, volumeOf };
}

test('a parcel that finishes a collection: only when every missing volume is at the seller', () => {
  const { catalog, repository, volumeOf } = sellerFixture({ 1: { book: 1 }, 2: { book: 2 } });
  try {
    // Volume 3 is missing and not offered: nothing is finished.
    assert.deepEqual(sellerGaps(repository, { sellerId: '777' }).completes, []);
    addCopy(repository, volumeOf(3), { status: 'owned' });
    assert.deepEqual(sellerGaps(repository, { sellerId: '777' }).completes, [
      { collection: 'X', count: 2 },
    ]);
    const top = gapSellers(repository).sellers[0];
    assert.deepEqual(top.completes, [{ collection: 'X', count: 2 }]);
    const rows = panel.gaps({
      status: 'ok',
      count: 2,
      totalPrice: 2000,
      inPrice: 0,
      more: 0,
      completes: top.completes,
      items: [],
    });
    assert.ok(rows.some((row) => row.text === 'Kupując 2 tomy u tego sprzedawcy kończysz «X»'));
    assert.match(panel.gapSellers({ status: 'ok', sellers: [top] })[0].sub, /kończysz «X»/);
  } finally {
    catalog.close?.();
  }
});

test('a lot is one set; a sold listing is no gap; a known listing without seller takes the page hint', () => {
  const { catalog, repository, volumeOf } = sellerFixture({
    1: { book: 2, price: 1800 },
    2: { book: 3, availability: 'sold', price: 700 },
    3: { book: 3, seller: null, price: 900 },
  });
  try {
    // An omnibus: book 2 fills volumes 1 and 2.
    repository.database
      .prepare(
        "INSERT INTO collector_volume_works(volume_id, work_id, match_by, created_at) VALUES (?, 'b2', 'isbn', ?)",
      )
      .run(volumeOf(1), NOW);
    assert.equal(resolveSeller(repository, '3', '999'), '999');
    assert.equal(resolveSeller(repository, '1', '999'), '777');
    const result = sellerGaps(repository, { sellerId: '777', listingId: '2' });
    assert.equal(result.count, 1, 'the sold listing and the seller-less one are not gaps');
    assert.deepEqual(
      result.items[0].volumes.map((volume) => volume.number),
      [1, 2],
    );
    assert.ok(panel.gaps(result)[1].text.startsWith('zestaw: tomy 1, 2 z «X»'));
  } finally {
    catalog.close?.();
  }
});

test('seller of the page: one profile link in a seller block, never a menu or a commenter', () => {
  const selectors = {};
  runInNewContext(
    readFileSync(new URL('../extension/selectors.js', import.meta.url), 'utf8'),
    selectors,
  );
  const pick = selectors.bookflipSelectors.sellerFromLinks;
  assert.equal(pick([{ href: '/member/111-ala', area: 'seller-info' }]), '111');
  assert.equal(
    pick([
      { href: '/member/111-ala', area: 'profile-card' },
      { href: '/member/111-ala?x=1', area: 'user-info' },
    ]),
    '111',
  );
  // The logged-in user in the header, a commenter: no hint.
  assert.equal(pick([{ href: '/member/222-me', area: 'HEADER' }]), null);
  assert.equal(pick([{ href: '/member/333', area: 'item-comments comment-author' }]), null);
  assert.equal(pick([{ href: '/member/333', area: 'seller-feedback-list' }]), null);
  // Two different profiles in seller blocks: unsure.
  assert.equal(
    pick([
      { href: '/member/1', area: 'seller-a' },
      { href: '/member/2', area: 'seller-b' },
    ]),
    null,
  );
  assert.equal(
    pick([
      { href: '/member/111', area: 'seller-info' },
      { href: '/member/222', area: 'NAV' },
    ]),
    '111',
  );
  assert.equal(pick([{ href: '/items/1', area: 'seller-info' }]), null);
  assert.equal(pick(null), null);
  const head = panel.gaps({
    status: 'ok',
    count: 1,
    totalPrice: 100,
    inPrice: 0,
    more: 0,
    items: [],
    sellerBy: 'page',
  })[0];
  assert.match(head.text, /\(sprzedawca wg strony\)/);
});

test('two adopts of the same book into different collections: the second finds it already a volume', () => {
  const { catalog, repository, alfa, beta } = fixture();
  try {
    const first = act(repository, '200', { action: 'adopt', collectionId: alfa.id });
    assert.equal(first.status, 'done');
    const second = act(repository, '200', { action: 'adopt', collectionId: beta.id });
    assert.deepEqual([second.status, second.changed], ['nothing', 0]);
    const rows = repository.database
      .prepare("SELECT count(*) AS n FROM collector_volume_works WHERE work_id = 'legion'")
      .get();
    assert.equal(Number(rows.n), 1);
  } finally {
    catalog.close?.();
  }
});
