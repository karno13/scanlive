import assert from 'node:assert/strict';
import test from 'node:test';

import { SqliteCatalogRepository } from '../src/sqlite-catalog-repository.mjs';
import { DEAL_MIN_DISCOUNT_BY_CONFIDENCE, dealMinDiscount, listDeals } from '../src/deals.mjs';

function catalogue() {
  const repository = new SqliteCatalogRepository(':memory:');
  repository.createWork({ id: 'w', title: 'Mort', authors: ['Pratchett, Terry'] });
  repository.createEdition({ id: 'e', workId: 'w', title: 'Mort', publisher: 'Prószyński' });
  const add = (id, price, extra = {}) => {
    repository.upsertOffer({
      id,
      source: 'Vinted',
      normalizedUrl: `https://example.test/${id}`,
      originalTitle: 'Mort ' + id,
      currentPrice: price,
      conditionClass: 'good',
      availability: 'available',
      ...extra,
    });
    repository.assignOfferToEdition(id, 'e', { id: 'm_' + id, method: 'manual', status: 'active' });
  };
  return { repository, add };
}

test('a less certain valuation needs a deeper discount; an unknown level counts as low', () => {
  assert.deepEqual(DEAL_MIN_DISCOUNT_BY_CONFIDENCE, { high: 0.2, medium: 0.25, low: 0.35 });
  assert.equal(dealMinDiscount('high'), 0.2);
  assert.equal(dealMinDiscount('medium'), 0.25);
  assert.equal(dealMinDiscount('low'), 0.35);
  assert.equal(dealMinDiscount('none'), 0.35);
});

test('on a low valuation (asking prices only) 30% below is not a deal, 40% below is', () => {
  const { repository, add } = catalogue();
  try {
    add('a', 4000);
    add('b', 4200);
    add('c', 4400);
    add('cheap', 2400);
    const { items } = listDeals(repository);
    assert.deepEqual(
      items.map((item) => item.offerId),
      ['cheap'],
    );
    assert.equal(items[0].confidence, 'low');
    assert.ok(items[0].discount >= 35);
    // The same offer at about 30% below: neither a deal nor a near deal.
    repository.upsertOffer({
      id: 'cheap',
      source: 'Vinted',
      normalizedUrl: 'https://example.test/cheap',
      originalTitle: 'Mort cheap',
      currentPrice: 2700,
      conditionClass: 'good',
      availability: 'available',
    });
    const after = listDeals(repository, { includeNear: true });
    assert.deepEqual(after.items, []);
    assert.deepEqual(after.near ?? [], []);
  } finally {
    repository.close();
  }
});

test('every listed deal clears the threshold of its own valuation level', () => {
  const { repository, add } = catalogue();
  try {
    for (const [index, price] of [4000, 4100, 4200, 4300].entries())
      add('s' + index, price, { availability: 'sold' });
    add('a', 4400);
    for (const price of [2600, 2800, 3000, 3200, 3400]) add('p' + price, price);
    const { items } = listDeals(repository);
    assert.ok(items.length > 0);
    for (const item of items)
      assert.ok(
        item.saving / item.worth >= dealMinDiscount(item.confidence),
        `${item.offerId} at ${item.discount}% on ${item.confidence}`,
      );
  } finally {
    repository.close();
  }
});
