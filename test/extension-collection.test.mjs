import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { createProductionCatalog } from '../src/catalog-production.mjs';
import { addCopy, createCollection, linkWork, updateVolume } from '../src/collector.mjs';
import { setUpgradeWish } from '../src/collector-upgrade.mjs';
import { collectionContext, collectionStates } from '../src/extension-collection.mjs';
import { extensionCards } from '../src/extension-cards.mjs';
import { createLocalAppServer } from '../src/local-app.mjs';
import { validateBookflipRequest } from '../src/tailscale-access.mjs';
import { requestPath } from '../extension/shared.mjs';

const ISBN = '9788373196032';
const AT = Date.parse('2026-11-30T12:00:00Z');
const input = (id, title = 'Mort', isbnText = '') => ({ id, title, isbnText });

const scope = {};
runInNewContext(
  readFileSync(new URL('../extension/collection.js', import.meta.url), 'utf8'),
  scope,
);
const { lines, badge } = scope.bookflipCollection;

/** Two books, "Mort" (matched offer 100, unmatched ISBN listing 200) and "Wiedźmin", two collections. */
function fixture() {
  const catalog = createProductionCatalog({ databasePath: ':memory:' });
  const repository = catalog.repository;
  repository.createWork({ id: 'mort', title: 'Mort', authors: ['Pratchett, Terry'] });
  const edition = repository.createEditionForISBN({
    workId: 'mort',
    isbn: ISBN,
    title: 'Mort',
    publisher: 'Prószyński',
  });
  repository.upsertOffer({
    id: 'Vinted:100',
    source: 'Vinted',
    normalizedUrl: 'https://www.vinted.pl/items/100-mort',
    originalTitle: 'Mort',
    currentPrice: 1500,
    currency: 'PLN',
    conditionClass: 'very_good',
    availability: 'available',
  });
  repository.assignOfferToEdition('Vinted:100', edition.id, {
    id: 'match-100',
    method: 'manual',
    status: 'active',
  });
  repository.upsertOffer({
    id: 'Vinted:101',
    source: 'Vinted',
    normalizedUrl: 'https://www.vinted.pl/items/101-other',
    originalTitle: 'Coś innego',
    currentPrice: 900,
    currency: 'PLN',
    conditionClass: 'good',
    availability: 'available',
  });
  const collect = (name, text) => {
    const made = createCollection(repository, { name, text });
    const volume = repository.database
      .prepare('SELECT id FROM collector_volumes WHERE series_id=? AND number=3')
      .get(made.id);
    linkWork(repository, volume.id, { workId: 'mort' });
    return volume.id;
  };
  const volumeA = collect('Świat Dysku', '1. Kolor magii\n2. Blask fantastyczny\n3. Mort');
  const volumeB = collect('Śmierć', '1. Mort w kolekcji 2\n2. Eryk\n3. Mort drugi');
  return { catalog, repository, volumeA, volumeB };
}

const tables = ['collector_volumes', 'collector_copies', 'collector_volume_works', 'offer_matches'];
const counts = (repository) =>
  tables.map((name) =>
    Number(repository.database.prepare(`SELECT count(*) AS n FROM ${name}`).get().n),
  );

test('a matched offer shows what the collections miss, with „Kupuję do”, and writes nothing', () => {
  const { catalog, repository, volumeA } = fixture();
  try {
    updateVolume(repository, volumeA, { maxPrice: 2000 });
    const before = counts(repository);
    const context = collectionContext(repository, input('100'), AT);
    assert.equal(context.status, 'ok');
    assert.equal(context.basis, 'offer');
    assert.equal(context.suggestion, false);
    assert.equal(context.state, 'missing');
    assert.equal(context.volumes.length, 2);
    const a = context.volumes.find((volume) => volume.collection === 'Świat Dysku');
    assert.deepEqual([a.number, a.state, a.maxPrice], [3, 'missing', 2000]);
    assert.deepEqual(counts(repository), before);
    const text = lines(context, 1500).map((line) => line.text);
    assert.match(
      text.join(' | ').replaceAll(/[\u00a0\u202f]/g, ' '),
      /Brakuje Ci: tom 3 z «Świat Dysku»\. Kupuję do 20,00 zł — cena oferty \(bez dostawy\) mieści się w limicie\./,
    );
    assert.ok(
      lines(context, 2500)[0].text.includes('powyżej limitu') ||
        lines(context, 2500)[1].text.includes('powyżej limitu'),
    );
  } finally {
    catalog.close?.();
  }
});

test('an owned volume says „masz”, a better listing condition is a „lepszy egzemplarz”', () => {
  const { catalog, repository, volumeA, volumeB } = fixture();
  try {
    addCopy(repository, volumeA, { status: 'owned', condition: 'good' });
    const context = collectionContext(repository, input('100'), AT);
    // Counted once as a book: owned wins over the missing volume of the second collection.
    assert.equal(context.state, 'owned');
    const owned = context.volumes.find((volume) => volume.state === 'owned');
    assert.equal(owned.ownCondition, 'good');
    assert.equal(owned.better, true);
    assert.equal(context.offerCondition, 'very_good');
    const text = lines(context).map((line) => line.text);
    assert.ok(
      text.some((line) =>
        line.startsWith('Masz już ten tom (tom 3 z «Świat Dysku»; egzemplarz: dobry'),
      ),
    );
    assert.ok(
      text.some((line) =>
        line.startsWith('Lepszy egzemplarz niż Twój? Stan oferty: bardzo dobry, Twój: dobry'),
      ),
    );
    // An equal or unknown condition never claims an upgrade.
    addCopy(repository, volumeB, { status: 'owned', condition: 'very_good' });
    const equal = collectionContext(repository, input('100'), AT).volumes;
    assert.equal(
      equal.find((volume) => volume.number === 3 && volume.ownCondition === 'very_good').better,
      false,
    );
    addCopy(repository, volumeA, { status: 'owned' });
    // The wish of a better copy is shown, not claimed as one.
    setUpgradeWish(repository, volumeA, { condition: 'very_good' });
    const wish = lines(collectionContext(repository, input('100'), AT)).map((line) => line.text);
    assert.ok(
      wish.some(
        (line) =>
          line.startsWith('Szukasz lepszego egzemplarza') || line.startsWith('Lepszy egzemplarz'),
      ),
    );
  } finally {
    catalog.close?.();
  }
});

test('an ISBN from the description is certain, a title alone is only a labelled suggestion', () => {
  const { catalog, repository } = fixture();
  try {
    const isbn = collectionContext(repository, input('200', 'Mort', 'ISBN: ' + ISBN), AT);
    assert.equal(isbn.status, 'ok');
    assert.equal(isbn.basis, 'isbn');
    assert.equal(isbn.suggestion, false);
    const title = collectionContext(repository, input('201', 'Mort Terry Pratchett'), AT);
    assert.equal(title.status, 'ok');
    assert.equal(title.basis, 'title');
    assert.equal(title.suggestion, true);
    for (const line of lines(title, 1500))
      assert.match(line.text, /^Sugestia po tytule \(niepotwierdzona\): /);
    // A suggestion never talks about the price limit or a better copy.
    assert.equal(
      lines(title, 1500).some((line) => /limit|Lepszy/.test(line.text)),
      false,
    );
    assert.equal(collectionContext(repository, input('202', 'Nic podobnego'), AT).status, 'none');
    // A matched offer of a book outside every collection: nothing to say.
    assert.equal(collectionContext(repository, input('101', 'Coś innego'), AT).status, 'none');
  } finally {
    catalog.close?.();
  }
});

test('list cards get the state only for a certain match, once per book', () => {
  const { catalog, repository, volumeA } = fixture();
  try {
    assert.equal(
      collectionStates(repository, ['Vinted:100', 'Vinted:101']).get('Vinted:100'),
      'missing',
    );
    assert.equal(collectionStates(repository, ['Vinted:101']).size, 0);
    addCopy(repository, volumeA, { status: 'ordered' });
    assert.equal(collectionStates(repository, ['Vinted:100']).get('Vinted:100'), 'ordered');
    const cards = extensionCards(repository, ['100', '101', '200'], AT, new Map([['200', 'Mort']]));
    assert.equal(cards[0].collection, 'ordered');
    assert.equal(cards[1].collection, null);
    // A title suggestion for a listing outside the database never carries a collection badge.
    assert.equal('collection' in cards[2], false);
    assert.equal(badge('missing'), 'brakuje w kolekcji');
    assert.equal(badge('owned'), 'masz');
    assert.equal(badge(null), null);
  } finally {
    catalog.close?.();
  }
});

test('the collection route is GET-only, paired with the extension and bounded', async () => {
  const { catalog } = fixture();
  const server = createLocalAppServer({ catalogProvider: () => catalog });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const response = await fetch(base + '/api/extension/collection?id=100&title=Mort');
    assert.equal(response.status, 200);
    assert.equal((await response.json()).status, 'ok');
    assert.equal((await fetch(base + '/api/extension/collection?id=abc')).status, 400);
    const post = await fetch(base + '/api/extension/collection?id=100', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: base },
      body: '{}',
    });
    assert.notEqual(post.status, 200);

    const previous = process.env.BOOKFLIP_EXTENSION_ID;
    const id = 'a'.repeat(32);
    process.env.BOOKFLIP_EXTENSION_ID = id;
    try {
      const request = {
        method: 'GET',
        url: '/api/extension/collection?id=100',
        headers: { host: '127.0.0.1:4317', origin: 'chrome-extension://' + id },
        socket: { localPort: 4317, remoteAddress: '127.0.0.1' },
      };
      assert.equal(validateBookflipRequest(request), null);
      assert.equal(validateBookflipRequest({ ...request, method: 'POST' }).error, 'INVALID_ORIGIN');
      assert.equal(
        validateBookflipRequest({ ...request, url: '/api/collector' }).error,
        'INVALID_ORIGIN',
      );
    } finally {
      if (previous == null) delete process.env.BOOKFLIP_EXTENSION_ID;
      else process.env.BOOKFLIP_EXTENSION_ID = previous;
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    catalog.close?.();
  }
});

test('the worker builds the collection request only for the open listing', () => {
  const url = 'https://www.vinted.pl/items/100-mort';
  const message = { type: 'bookflip:collection', id: '100', title: 'Mort', isbnText: '' };
  assert.equal(
    requestPath(message, url),
    '/api/extension/collection?' + new URLSearchParams({ id: '100', title: 'Mort', isbnText: '' }),
  );
  assert.equal(requestPath({ ...message, id: '999' }, url), null);
  assert.equal(requestPath(message, 'https://example.com/items/100'), null);
  assert.equal(requestPath({ ...message, title: 'x'.repeat(251) }, url), null);
  assert.equal(requestPath({ ...message, cover: true }, url).includes('cover'), false);
});
