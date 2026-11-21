import assert from 'node:assert/strict';
import test from 'node:test';

import { hunterLookup, priceVerdict } from '../hunter.mjs';
import { createLocalAppServer } from '../local-app.mjs';
import { SqliteCatalogRepository } from '../sqlite-catalog-repository.mjs';

const DAY = 86_400_000;
const AT = Date.parse('2026-11-20T12:00:00Z');
const daysAgo = (days) => new Date(AT - days * DAY).toISOString();
const ISBN13 = '9788373196032';

function shop() {
  const repository = new SqliteCatalogRepository(':memory:');
  repository.createWork({ id: 'w', title: 'Mort', authors: ['Pratchett, Terry'] });
  const edition = repository.createEditionForISBN({
    workId: 'w',
    isbn: ISBN13,
    title: 'Mort',
    publisher: 'Prószyński',
  });
  let n = 0;
  const add = (price, soldAfter = null) => {
    const id = `o${n++}`;
    repository.upsertOffer({
      id,
      source: 'Vinted',
      normalizedUrl: `https://example.test/${id}`,
      originalTitle: 'Mort',
      currentPrice: price,
      conditionClass: 'good',
      availability: soldAfter == null ? 'available' : 'sold',
      firstSeenAt: daysAgo(20),
      favouriteCount: 3,
    });
    if (soldAfter != null)
      repository.database
        .prepare('UPDATE offers SET availability_changed_at=? WHERE id=?')
        .run(daysAgo(20 - soldAfter), id);
    repository.assignOfferToEdition(id, edition.id, {
      id: 'm' + id,
      method: 'manual',
      status: 'active',
    });
  };
  for (let i = 0; i < 5; i++) add(4000 + i * 100, 2 + i);
  add(4500);
  add(4200);
  return repository;
}

test('verdict thresholds run from worth it to too dear', () => {
  assert.equal(priceVerdict(0.3).verdict, 'warto');
  assert.equal(priceVerdict(0.5).verdict, 'warto');
  assert.equal(priceVerdict(0.7).verdict, 'raczej_tak');
  assert.equal(priceVerdict(0.9).verdict, 'granica');
  assert.equal(priceVerdict(1.4).verdict, 'drogo');
});

test('an ISBN in any spelling finds the edition, its value, speed and listings; a price gets a verdict', () => {
  const repository = shop();
  try {
    const found = hunterLookup(repository, '978-83-7319-603-2', { price: 1500, at: AT });
    assert.equal(found.found, true);
    assert.equal(found.edition.title, 'Mort');
    assert.equal(found.isbn, ISBN13);
    assert.ok(found.value.estimate > 3000, String(found.value.estimate));
    assert.ok(found.liquidity.chance > 0);
    assert.equal(found.listed.count, 2);
    assert.equal(found.listed.cheapest, 4200);
    assert.equal(found.verdict.verdict, 'warto');
    // Without a price there is no verdict.
    assert.equal(hunterLookup(repository, ISBN13, { at: AT }).verdict, null);
    // A price above the valuation is too dear.
    assert.equal(
      hunterLookup(repository, ISBN13, { price: 9000, at: AT }).verdict.verdict,
      'drogo',
    );
  } finally {
    repository.close();
  }
});

test('unknown and invalid ISBNs say so, without a network request', () => {
  const repository = shop();
  try {
    assert.deepEqual(hunterLookup(repository, '9780306406157', { at: AT }), {
      found: false,
      reason: 'not_in_catalogue',
      isbn: '9780306406157',
    });
    assert.deepEqual(hunterLookup(repository, 'abc'), {
      found: false,
      reason: 'invalid_isbn',
      isbn: null,
    });
  } finally {
    repository.close();
  }
});

test('GET /api/hunter takes the shelf price in zł', async () => {
  const repository = shop();
  const server = createLocalAppServer({ catalogProvider: () => ({ repository }) });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(null)));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const body = await (await fetch(`${base}/api/hunter?isbn=${ISBN13}&price=15,00`)).json();
    assert.equal(body.found, true);
    assert.equal(body.price, 1500);
    assert.equal(body.verdict.verdict, 'warto');
    assert.equal((await (await fetch(`${base}/api/hunter?isbn=x`)).json()).reason, 'invalid_isbn');
  } finally {
    await new Promise((resolve) => server.close(() => resolve(null)));
    repository.close();
  }
});
