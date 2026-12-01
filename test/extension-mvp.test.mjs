import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyCard, extensionIds } from '../src/extension-cards.mjs';
import { validateBookflipRequest } from '../src/tailscale-access.mjs';
import { listingId, requestPath, summarizeOffer, summarizeHunter } from '../extension/shared.mjs';

const url = 'https://www.vinted.pl/items/12345-book';

test('extension only recognizes Polish Vinted listing URLs', () => {
  assert.equal(listingId(url), '12345');
  assert.equal(listingId('https://vinted.pl/items/12345'), '12345');
  assert.equal(listingId('https://vinted.pl.example/items/12345'), null);
  assert.equal(listingId('https://vinted.pl:8443/items/12345'), null);
  assert.equal(listingId('https://www.vinted.pl/catalog'), null);
});

test('extension worker can only construct read-only BookFlip paths for current listing', () => {
  assert.equal(
    requestPath({ type: 'bookflip:offer', id: '12345' }, url),
    '/api/offers/Vinted%3A12345',
  );
  assert.equal(requestPath({ type: 'bookflip:offer', id: '999' }, url), null);
  assert.equal(requestPath({ type: 'fetch', id: '12345', url: '/api/stock' }, url), null);
  assert.equal(
    requestPath(
      { type: 'bookflip:isbn', id: '12345', isbn: '978-0-306-40615-7', price: '15,50' },
      url,
    ),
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

test('extension pairing is scoped to local read-only routes', () => {
  const previous = process.env.BOOKFLIP_EXTENSION_ID;
  const id = 'a'.repeat(32);
  process.env.BOOKFLIP_EXTENSION_ID = id;
  try {
    const request = {
      method: 'GET',
      url: '/api/offers/Vinted%3A12345',
      headers: { host: '127.0.0.1:4317', origin: 'chrome-extension://' + id },
      socket: { localPort: 4317, remoteAddress: '127.0.0.1' },
    };
    assert.equal(validateBookflipRequest(request), null);
    assert.equal(validateBookflipRequest({ ...request, url: '/api/hunter?isbn=123' }), null);
    assert.equal(
      validateBookflipRequest({ ...request, url: '/api/extension/cards?ids=123' }),
      null,
    );
    const wardrobe = { ...request, url: '/api/extension/wardrobe?id=123' };
    assert.equal(validateBookflipRequest(wardrobe), null);
    assert.equal(validateBookflipRequest({ ...wardrobe, method: 'POST' }).error, 'INVALID_ORIGIN');
    assert.equal(
      validateBookflipRequest({ ...wardrobe, url: '/api/extension/wardrobe/private' }).error,
      'INVALID_ORIGIN',
    );
    assert.equal(
      validateBookflipRequest({ ...request, url: '/api/stock' }).error,
      'INVALID_ORIGIN',
    );
    assert.equal(validateBookflipRequest({ ...request, method: 'POST' }).error, 'INVALID_ORIGIN');
    assert.equal(
      validateBookflipRequest({
        ...request,
        headers: { ...request.headers, origin: 'chrome-extension://' + 'b'.repeat(32) },
      }).error,
      'INVALID_ORIGIN',
    );
  } finally {
    if (previous == null) delete process.env.BOOKFLIP_EXTENSION_ID;
    else process.env.BOOKFLIP_EXTENSION_ID = previous;
  }
});

test('visible cards requests are bounded and restricted to Vinted', () => {
  const request = { type: 'bookflip:cards', ids: ['123', '456', '123'] };
  assert.equal(
    requestPath(request, 'https://www.vinted.pl/catalog'),
    '/api/extension/cards?ids=123%2C456',
  );
  assert.equal(requestPath(request, 'https://example.com/catalog'), null);
  assert.equal(requestPath({ ...request, ids: Array(21).fill('1') }, url), null);
  assert.equal(requestPath({ ...request, ids: ['../api'] }, url), null);
  assert.deepEqual(extensionIds('123,456,123'), ['123', '456']);
  assert.equal(extensionIds('123,foo'), null);
  assert.equal(extensionIds(Array(21).fill('1').join(',')), null);
});

test('deal labels need adequate confidence and an active offer, never a recent observation', () => {
  const at = Date.UTC(2026, 10, 29);
  const row = {
    current_price: 1500,
    currency: 'PLN',
    last_seen_at: new Date(at).toISOString(),
    availability: 'available',
  };
  const worth = { worth: 4000, confidence: 'high' };
  assert.equal(classifyCard(row, worth, at), 'deal');
  assert.equal(classifyCard(row, { ...worth, confidence: 'low' }, at), 'uncertain');
  assert.equal(
    classifyCard({ ...row, last_seen_at: new Date(at - 30 * 86_400_000).toISOString() }, worth, at),
    'deal',
    'no age criterion (owner, 2026-12-01)',
  );
  assert.equal(classifyCard({ ...row, availability: 'sold' }, worth, at), 'stale');
  assert.equal(classifyCard({ ...row, currency: 'EUR' }, worth, at), 'unknown');
  assert.equal(classifyCard(row, null, at), 'unknown');
});
