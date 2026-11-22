import assert from 'node:assert/strict';
import test from 'node:test';

import { searchUrl } from '../marketplaces.mjs';
import { searchOffers, VINTED_BAND_PAGES_PER_SCAN } from '../scan-engine.mjs';

const offer = (n, price = 2000) => ({
  url: `https://www.vinted.pl/items/${n}-warcraft`,
  title: `Warcraft ${n}`,
  price,
  language: 'Polski',
});
const scan = (scanner) =>
  searchOffers(
    { queries: ['warcraft'], sources: ['Vinted'], polishOnly: false },
    { scanner, retryWait: async () => {} },
  );
// A fake Vinted: every query is cut at 10 pages; a price band has fewer results.
const fakeVinted = (bandPages, calls) => async (task) => {
  const banded = task.priceFrom !== undefined || task.priceTo !== undefined;
  calls.push({ page: task.page, from: task.priceFrom, to: task.priceTo });
  const total = banded ? bandPages : 10;
  const id = (banded ? 1000 * ((task.priceFrom ?? 0) + 1) : 0) + task.page;
  return {
    offers: [offer(id)],
    rejected: {},
    pagination: {
      state: task.page < total ? 'more' : 'end',
      nextPage: task.page < total ? task.page + 1 : null,
      digest: `d-${id}`,
      totalPages: total,
    },
  };
};

test('the search address carries a price band only when asked', () => {
  const task = { source: 'Vinted', host: 'www.vinted.pl', searchQuery: 'Warcraft', page: 1 };
  assert.equal(new URL(searchUrl(task)).searchParams.has('price_to'), false);
  const url = new URL(searchUrl({ ...task, priceFrom: 15, priceTo: 30 }));
  assert.equal(url.searchParams.get('price_from'), '15');
  assert.equal(url.searchParams.get('price_to'), '30');
  assert.throws(() => searchUrl({ ...task, priceTo: -1 }), /INVALID_VINTED_PRICE/);
});

test('a phrase that reaches the 10-page depth is read again in price bands', async () => {
  const calls = [];
  const result = await scan(fakeVinted(2, calls));
  const banded = calls.filter((c) => c.from !== undefined || c.to !== undefined);
  assert.equal(calls.length - banded.length, 10);
  assert.equal(banded.length, 8); // 4 bands x 2 pages
  assert.equal(result.offers.length, 10 + 8);
  assert.equal(result.results[0].pagination.state, 'end');
});

test('a phrase below the cap is read once, without bands', async () => {
  const calls = [];
  const result = await scan(async (task) => {
    calls.push(task);
    return {
      offers: [offer(1)],
      rejected: {},
      pagination: { state: 'end', digest: 'x', totalPages: 3 },
    };
  });
  assert.equal(calls.length, 1);
  assert.equal(result.results[0].pagination.state, 'end');
});

test('extra pages are capped per scan and a partly read phrase is never "end"', async () => {
  const calls = [];
  const result = await scan(fakeVinted(10, calls)); // every band capped too
  const banded = calls.filter((c) => c.from !== undefined || c.to !== undefined);
  assert.ok(banded.length <= VINTED_BAND_PAGES_PER_SCAN);
  assert.equal(banded.length, VINTED_BAND_PAGES_PER_SCAN);
  assert.equal(result.results[0].pagination.state, 'limit');
});

test('a quick scan (newest) does not split into bands', async () => {
  const calls = [];
  await searchOffers(
    { queries: ['warcraft'], sources: ['Vinted'], polishOnly: false, mode: 'newest' },
    { scanner: fakeVinted(2, calls), retryWait: async () => {} },
  );
  assert.equal(calls.length, 1);
});
