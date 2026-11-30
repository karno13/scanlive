import assert from 'node:assert/strict';
import test from 'node:test';
import { SqliteCatalogRepository } from '../src/sqlite-catalog-repository.mjs';
import { identificationInput, identifyListing } from '../src/extension-identification.mjs';
import { extensionCards, extensionTitles } from '../src/extension-cards.mjs';
import { requestPath } from '../extension/shared.mjs';
import { validateBookflipRequest } from '../src/tailscale-access.mjs';

const ISBN = '9788373196032';
const AT = Date.parse('2026-11-29T12:00:00Z');
const input = (title, isbnText = '') => ({ id: '12345', title, isbnText });

function fixture() {
  const repository = new SqliteCatalogRepository(':memory:');
  repository.createWork({ id: 'w', title: 'Żółty miecz', authors: ['Kowalski, Jan'] });
  const edition = repository.createEditionForISBN({
    workId: 'w',
    isbn: ISBN,
    title: 'Żółty miecz',
    publisher: 'Test',
  });
  for (let i = 0; i < 5; i++) {
    const id = 'market-' + i;
    repository.upsertOffer({
      id,
      source: 'Vinted',
      normalizedUrl: 'https://example.test/' + id,
      originalTitle: 'Żółty miecz',
      currentPrice: 4000 + i * 100,
      conditionClass: 'good',
      availability: i < 3 ? 'sold' : 'available',
    });
    repository.assignOfferToEdition(id, edition.id, {
      id: 'match-' + i,
      method: 'manual',
      status: 'active',
    });
  }
  return repository;
}

test('new listing ISBN and title suggestions are read-only and use real local valuations', () => {
  const repository = fixture();
  try {
    const isbn = identifyListing(repository, input('Żółty miecz', 'ISBN: ' + ISBN), AT);
    assert.equal(isbn.status, 'isbn_evidence');
    assert.equal(isbn.candidates[0].title, 'Żółty miecz');
    assert.ok(isbn.candidates[0].value.estimate > 0);
    const title = identifyListing(repository, input('Zolty miecz Jan Kowalski'), AT);
    assert.equal(title.status, 'title_suggestion');
    assert.ok(title.candidates[0].value.estimate > 0);
    const [card] = extensionCards(repository, ['12345'], AT, new Map([['12345', 'Żółty miecz']]));
    assert.equal(card.status, 'suggestion');
    assert.ok(card.estimate > 0);
    assert.equal(repository.database.prepare('SELECT count(*) AS n FROM offers').get().n, 5);
    assert.equal(repository.database.prepare('SELECT count(*) AS n FROM offer_matches').get().n, 5);
  } finally {
    repository.close();
  }
});

test('different editions, incompatible ISBN/title and bundles are not automatically identified', () => {
  const repository = fixture();
  try {
    repository.createEdition({ id: 'other', workId: 'w', title: 'Żółty miecz', publisher: 'Inny' });
    assert.equal(identifyListing(repository, input('Żółty miecz'), AT).status, 'ambiguous');
    assert.equal(
      identifyListing(repository, input('Zestaw Żółty miecz', 'ISBN: ' + ISBN), AT).status,
      'bundle',
    );
    assert.equal(
      identifyListing(repository, input('Zupełnie inna książka', 'ISBN: ' + ISBN), AT).status,
      'isbn_review',
    );
    assert.equal(
      identifyListing(
        repository,
        input('Żółty miecz', 'ISBN: ' + ISBN + '; ISBN: 9780306406157'),
        AT,
      ).status,
      'isbn_review',
    );
    assert.equal(
      identifyListing(repository, input('Żółty miecz', 'ISBN: 9780306406158'), AT).status,
      'isbn_review',
    );
    const [card] = extensionCards(repository, ['12345'], AT, new Map([['12345', 'Żółty miecz']]));
    assert.equal(card.status, 'ambiguous');
    assert.equal(card.estimate, null);
  } finally {
    repository.close();
  }
});

test('identification validates bounds and stays scoped to the current listing', () => {
  const url = 'https://www.vinted.pl/items/12345-book';
  const message = { type: 'bookflip:identify', ...input('Żółty miecz', 'ISBN: ' + ISBN) };
  const path = requestPath(message, url);
  assert.equal(new URL(path, 'http://127.0.0.1:4317').pathname, '/api/extension/identify');
  assert.equal(requestPath({ ...message, id: '999' }, url), null);
  assert.equal(requestPath({ ...message, title: 'x'.repeat(251) }, url), null);
  assert.equal(identificationInput({ id: '1', isbnText: 'x'.repeat(181) }), null);
  assert.deepEqual(
    [...extensionTitles('[["12345","Żółty miecz"]]', ['12345'])],
    [['12345', 'Żółty miecz']],
  );
  assert.equal(extensionTitles('[["999","x"]]', ['12345']), null);
  assert.equal(extensionTitles('[["12345","a"],["12345","b"]]', ['12345']), null);
  const old = process.env.BOOKFLIP_EXTENSION_ID;
  process.env.BOOKFLIP_EXTENSION_ID = 'a'.repeat(32);
  try {
    const request = {
      method: 'GET',
      url: path,
      headers: { host: '127.0.0.1:4317', origin: 'chrome-extension://' + 'a'.repeat(32) },
      socket: { localPort: 4317, remoteAddress: '127.0.0.1' },
    };
    assert.equal(validateBookflipRequest(request), null);
    assert.equal(
      validateBookflipRequest({ ...request, url: '/api/extension/identify/extra' }).error,
      'INVALID_ORIGIN',
    );
  } finally {
    if (old == null) delete process.env.BOOKFLIP_EXTENSION_ID;
    else process.env.BOOKFLIP_EXTENSION_ID = old;
  }
});
