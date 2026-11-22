import assert from 'node:assert/strict';
import test from 'node:test';

import { SqliteCatalogRepository } from '../sqlite-catalog-repository.mjs';
import { dealRank, listDeals } from '../deals.mjs';

function seed(repository, workId, prefix, { sold, live }) {
  repository.createWork({ id: workId, title: 'Mort ' + workId, authors: ['Pratchett, Terry'] });
  repository.createEdition({ id: 'e' + workId, workId, title: 'Mort', publisher: 'P' });
  const add = (id, price, extra = {}) => {
    repository.upsertOffer({
      id: prefix + id,
      source: 'Vinted',
      normalizedUrl: `https://example.test/${prefix}${id}`,
      originalTitle: 'Mort ' + id,
      currentPrice: price,
      conditionClass: 'good',
      availability: 'available',
      ...extra,
    });
    repository.assignOfferToEdition(prefix + id, 'e' + workId, {
      id: 'm_' + prefix + id,
      method: 'manual',
      status: 'active',
    });
  };
  for (let i = 0; i < sold; i += 1) add('s' + i, 4000, { availability: 'sold' });
  for (let i = 0; i < live; i += 1) add('l' + i, 4400);
  add('cheap', 2000);
}

test('rank weighs the saving by confidence', () => {
  assert.ok(dealRank('high', 2000) > dealRank('medium', 2000));
  assert.ok(dealRank('medium', 2000) > dealRank('low', 2000));
  assert.ok(dealRank('low', 2000) > dealRank('none', 2000));
});

test('a deal with a weaker valuation never outranks a stronger one at the same saving', () => {
  const repository = new SqliteCatalogRepository(':memory:');
  try {
    seed(repository, 'strong', 'a', { sold: 6, live: 3 });
    seed(repository, 'weak', 'b', { sold: 0, live: 2 });
    const { items } = listDeals(repository);
    const strong = items.find((item) => item.offerId === 'acheap');
    const weak = items.find((item) => item.offerId === 'bcheap');
    assert.ok(strong && weak);
    assert.equal(strong.saving, weak.saving);
    assert.notEqual(strong.confidence, weak.confidence);
    assert.ok(strong.rank > weak.rank);
    assert.ok(items.indexOf(strong) < items.indexOf(weak));
  } finally {
    repository.close();
  }
});

test('an offer not seen for days before the latest sighting at its source is marked maybe gone', () => {
  const repository = new SqliteCatalogRepository(':memory:');
  try {
    const now = Date.now();
    seed(repository, 'w', 'a', { sold: 3, live: 2 });
    const database = repository.database;
    const iso = (ms) => new Date(now - ms).toISOString();
    database
      .prepare('UPDATE offers SET last_seen_at=?, first_seen_at=?')
      .run(iso(0), iso(9 * 86_400_000));
    database.prepare("UPDATE offers SET last_seen_at=? WHERE id='acheap'").run(iso(4 * 86_400_000));
    const [deal] = listDeals(repository, { at: now }).items;
    assert.equal(deal.offerId, 'acheap');
    assert.equal(deal.maybeGone, true);
    assert.ok(deal.lastSeenAt && deal.firstSeenAt);
    database.prepare("UPDATE offers SET last_seen_at=? WHERE id='acheap'").run(iso(3_600_000));
    assert.equal(listDeals(repository, { at: now }).items[0].maybeGone, false);
  } finally {
    repository.close();
  }
});
