import assert from 'node:assert/strict';
import test from 'node:test';

import { SqliteCatalogRepository } from '../src/sqlite-catalog-repository.mjs';
import { createLocalAppServer } from '../src/local-app.mjs';
import { apiRoute } from '../src/api-routes.mjs';
import { editionDemand, listDeals, removeDealVerdict, saveDealVerdict } from '../src/deals.mjs';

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
    repository.assignOfferToEdition(id, 'e', {
      id: 'm_' + id,
      method: 'manual',
      status: 'active',
    });
  };
  return { repository, add };
}

test('an offer clearly below the value of its edition is a deal; the rest is not', () => {
  const { repository, add } = catalogue();
  try {
    add('s1', 4000, { availability: 'sold' });
    add('s2', 4200, { availability: 'sold' });
    add('a', 4400);
    add('b', 4500);
    add('cheap', 2000);
    add('gone', 1000, { availability: 'unavailable' });
    add('worn', 3000, { conditionClass: 'satisfactory' });
    const { items } = listDeals(repository);
    assert.deepEqual(
      items.map((item) => item.offerId),
      ['cheap'],
      'market-priced, removed and worn-but-fairly-priced offers are not deals',
    );
    const [deal] = items;
    // Worth comes from the other offers: the cheap one does not lower its own reference.
    assert.equal(deal.worth, 4000);
    assert.equal(deal.saving, 2000);
    assert.equal(deal.discount, 50);
    assert.equal(deal.suspicious, false);
    assert.equal(deal.workId, 'w');
    assert.ok(deal.reasons.length);
  } finally {
    repository.close();
  }
});

test('a deal carries its own favourites and the demand of the other Vinted listings of its edition', () => {
  const { repository, add } = catalogue();
  try {
    add('s1', 4000, { availability: 'sold', favouriteCount: 9 });
    add('a', 4400, { favouriteCount: 12 });
    add('b', 4500, { favouriteCount: 3 });
    add('cheap', 2000, { favouriteCount: 40 });
    const [deal] = listDeals(repository).items;
    assert.equal(deal.offerId, 'cheap');
    assert.equal(deal.favourites, 40);
    // Its own 40 favourites are left out of the edition's demand: median of 3, 9, 12.
    assert.deepEqual(deal.demand, { median: 9, offers: 3, level: 'high' });
  } finally {
    repository.close();
  }
});

test('edition demand needs two listings and is graded by the median', () => {
  assert.equal(editionDemand([5]), null);
  assert.deepEqual(editionDemand([1, 2]), { median: 1, offers: 2, level: 'low' });
  assert.deepEqual(editionDemand([4, 5, 0]), { median: 4, offers: 3, level: 'medium' });
});

test('no deal without two other prices, and a far too cheap offer is flagged', () => {
  const { repository, add } = catalogue();
  try {
    add('a', 4000);
    add('cheap', 1000);
    assert.deepEqual(listDeals(repository).items, []);
    add('b', 4200);
    add('c', 4400);
    const [deal] = listDeals(repository).items;
    assert.equal(deal.offerId, 'cheap');
    assert.equal(deal.suspicious, true);
  } finally {
    repository.close();
  }
});

test('GET /api/deals returns the list', async () => {
  const { repository, add } = catalogue();
  add('a', 4000);
  add('b', 4200);
  add('c', 4400);
  add('cheap', 2400);
  const server = createLocalAppServer({ catalogProvider: () => ({ repository }) });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(null)));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/deals`);
    assert.equal(response.status, 200);
    const { items } = await response.json();
    assert.deepEqual(
      items.map((item) => item.offerId),
      ['cheap'],
    );
  } finally {
    await new Promise((resolve) => server.close(() => resolve(null)));
    repository.close();
  }
});

test('a verdict is stored with the deal as listed, replaces the previous one and can be taken back', () => {
  const { repository, add } = catalogue();
  try {
    add('a', 4000);
    add('b', 4200);
    add('c', 4400);
    add('cheap', 2000);
    add('fair', 4300);
    const at = Date.parse('2026-11-17T12:00:00Z');
    const saved = saveDealVerdict(repository, 'cheap', 'wrong_match', { at });
    assert.equal(saved.verdict, 'wrong_match');
    const row = repository.database
      .prepare('SELECT verdict, price, worth, confidence FROM deal_verdicts WHERE offer_id=?')
      .get('cheap');
    assert.deepEqual(
      { ...row },
      {
        verdict: 'wrong_match',
        price: 2000,
        worth: listDeals(repository).items[0].worth,
        confidence: listDeals(repository).items[0].confidence,
      },
    );
    saveDealVerdict(repository, 'cheap', 'good', { at });
    // An offer that is not on the list can still be rated; its snapshot is empty.
    saveDealVerdict(repository, 'fair', 'overvalued', { at });
    const { items, verdicts } = listDeals(repository);
    assert.equal(items.find((item) => item.offerId === 'cheap').verdict, 'good');
    assert.equal(verdicts.total, 2);
    assert.deepEqual(verdicts.counts, { good: 1, wrong_match: 0, condition: 0, overvalued: 1 });
    assert.equal(verdicts.byConfidence.none.total, 1, 'the off-list verdict has no confidence');
    assert.equal(removeDealVerdict(repository, 'cheap').verdicts.total, 1);
    assert.equal(listDeals(repository).items[0].verdict, null);
    assert.throws(() => saveDealVerdict(repository, 'cheap', 'maybe'), /INVALID_DEAL_VERDICT/);
    assert.throws(() => saveDealVerdict(repository, 'nope', 'good'), /OFFER_NOT_FOUND/);
  } finally {
    repository.close();
  }
});

test('PUT and DELETE /api/deals/:offerId/verdict', async () => {
  const { repository, add } = catalogue();
  try {
    add('a', 4000);
    add('b', 4200);
    add('c', 4400);
    add('cheap', 2500);
    const path = '/api/deals/cheap/verdict';
    const saved = await apiRoute({
      repo: repository,
      method: 'PUT',
      path,
      input: { verdict: 'good' },
    });
    assert.equal(saved.verdicts.counts.good, 1);
    await assert.rejects(
      apiRoute({ repo: repository, method: 'PUT', path, input: { verdict: 'x' } }),
      (error) => error.statusCode === 400,
    );
    const removed = await apiRoute({ repo: repository, method: 'DELETE', path });
    assert.equal(removed.verdicts.total, 0);
  } finally {
    repository.close();
  }
});

test('an offer not seen for two weeks is no deal; a fresh one is', () => {
  const { repository, add } = catalogue();
  add('s1', 4000, { availability: 'sold' });
  add('s2', 4200, { availability: 'sold' });
  add('a', 4400);
  add('fresh', 2000);
  add('stale', 2000);
  repository.database
    .prepare('UPDATE offers SET last_seen_at=? WHERE id=?')
    .run(new Date(Date.now() - 20 * 86_400_000).toISOString(), 'stale');
  assert.deepEqual(
    listDeals(repository).items.map((item) => item.offerId),
    ['fresh'],
  );
});

test("a shop's copies of one edition at one price are one deal, with the number of copies", () => {
  const { repository, add } = catalogue();
  try {
    for (const [n, price] of [4000, 4200, 4100, 4300, 4000].entries())
      add('s' + n, price, { availability: 'sold' });
    add('a', 4400);
    add('b', 4500);
    for (const id of ['t1', 't2', 't3']) add(id, 2000, { source: 'Tezeusz.pl' });
    add('t4', 2100, { source: 'Tezeusz.pl' });
    add('v1', 1900);
    add('v2', 1900);
    const { items } = listDeals(repository);
    const byId = new Map(items.map((item) => [item.offerId, item]));
    assert.equal(byId.get('t1')?.copies, 3);
    assert.ok(!byId.has('t2') && !byId.has('t3'));
    assert.equal(byId.get('t4')?.copies, 1);
    // Private copies stay separate deals.
    assert.equal(byId.get('v1')?.copies, 1);
    assert.equal(byId.get('v2')?.copies, 1);
  } finally {
    repository.close();
  }
});

test("the copy standing for a shop's copies stays the one already rated, and is seen when any is", () => {
  const { repository, add } = catalogue();
  try {
    for (const [n, price] of [4000, 4200, 4100, 4300, 4000].entries())
      add('s' + n, price, { availability: 'sold' });
    add('a', 4400);
    add('b', 4500);
    const shop = { source: 'Tezeusz.pl' };
    add('t1', 2000, { ...shop, firstSeenAt: '2026-11-01T10:00:00Z' });
    add('t2', 2000, { ...shop, firstSeenAt: '2026-11-05T10:00:00Z' });
    const first = listDeals(repository).items.find((item) => item.copies === 2);
    assert.equal(first?.offerId, 't1', 'the copy seen first stands for the group');
    saveDealVerdict(repository, 't2', 'good');
    const rated = listDeals(repository).items.find((item) => item.copies === 2);
    assert.equal(rated?.offerId, 't2', 'a rated copy stands for the group, so its verdict holds');
    assert.equal(rated?.verdict, 'good');
  } finally {
    repository.close();
  }
});
