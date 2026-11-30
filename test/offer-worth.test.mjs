import assert from 'node:assert/strict';
import test from 'node:test';

import { offerWorth } from '../src/offer-worth.mjs';
import { listDeals } from '../src/deals.mjs';
import { SqliteCatalogRepository } from '../src/sqlite-catalog-repository.mjs';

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

test('the worth of an offer agrees with its deal: the market without the offer, same range and discount', () => {
  const { repository, add } = catalogue();
  try {
    add('s1', 4000, { availability: 'sold' });
    add('s2', 4200, { availability: 'sold' });
    add('a', 4400);
    add('b', 4500);
    add('cheap', 2000);
    const [deal] = listDeals(repository).items;
    const worth = offerWorth(repository, 'cheap');
    assert.equal(worth.worth, deal.worth);
    assert.equal(worth.worthLow, deal.worthLow);
    assert.equal(worth.worthHigh, deal.worthHigh);
    assert.equal(worth.saving, deal.saving);
    assert.equal(worth.discount, deal.discount);
    assert.equal(worth.confidenceLabel, deal.confidenceLabel);
  } finally {
    repository.close();
  }
});

test('no worth without an edition or without enough other prices', () => {
  const { repository, add } = catalogue();
  try {
    add('only', 2000);
    assert.equal(offerWorth(repository, 'only'), null, 'no other price of the edition');
    repository.upsertOffer({
      id: 'loose',
      source: 'Vinted',
      normalizedUrl: 'https://example.test/loose',
      originalTitle: 'Bez wydania',
      currentPrice: 1000,
    });
    assert.equal(offerWorth(repository, 'loose'), null);
    assert.equal(offerWorth(repository, 'missing'), null);
  } finally {
    repository.close();
  }
});

test('no worth when the rest of the market is only new books in shops, as in Okazje', () => {
  const { repository, add } = catalogue();
  try {
    add('shop1', 5000, { source: 'Empik' });
    add('shop2', 5200, { source: 'Empik' });
    add('used', 2000);
    assert.equal(offerWorth(repository, 'used'), null);
    add('s1', 4000, { availability: 'sold' });
    add('s2', 4200, { availability: 'sold' });
    assert.notEqual(offerWorth(repository, 'used'), null, 'with used copies sold, a worth again');
  } finally {
    repository.close();
  }
});
