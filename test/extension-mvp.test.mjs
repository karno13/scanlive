import assert from 'node:assert/strict';
import test from 'node:test';
import { listingId, requestPath, summarizeOffer, summarizeHunter } from '../extension/shared.mjs';

const url = 'https://www.vinted.pl/items/12345-book';

test('extension only recognizes Polish Vinted listing URLs', () => {
  assert.equal(listingId(url), '12345');
  assert.equal(listingId('https://vinted.pl/items/12345'), '12345');
  assert.equal(listingId('https://vinted.pl.example/items/12345'), null);
  assert.equal(listingId('https://www.vinted.pl/catalog'), null);
});

test('extension worker can only construct read-only BookFlip paths for current listing', () => {
  assert.equal(requestPath({ type: 'bookflip:offer', id: '12345' }, url), '/api/offers/Vinted%3A12345');
  assert.equal(requestPath({ type: 'bookflip:offer', id: '999' }, url), null);
  assert.equal(requestPath({ type: 'fetch', id: '12345', url: '/api/stock' }, url), null);
  assert.equal(
    requestPath({ type: 'bookflip:isbn', id: '12345', isbn: '978-0-306-40615-7', price: '15,50' }, url),
    '/api/hunter?isbn=9780306406157&price=15.50',
  );
  assert.equal(requestPath({ type: 'bookflip:isbn', id: '12345', isbn: '../api' }, url), null);
});

test('extension does not forward seller data or conflate asking price and valuation', () => {
  const offer = summarizeOffer({
    title: 'Book',
    currency: 'PLN',
    currentPrice: 1500,
    sellerName: 'private',
    worth: { worth: 5000, worthLow: 4000, worthHigh: 6000 },
  });
  assert.equal(offer.storedPrice, 1500);
  assert.equal(offer.worth.estimate, 5000);
  assert.equal('sellerName' in offer, false);
  assert.equal(summarizeHunter({ found: false, reason: 'invalid_isbn' }).value, null);
});
