import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { requestPath } from '../extension/shared.mjs';

const scope = {};
runInNewContext(readFileSync(new URL('../extension/purchase.js', import.meta.url), 'utf8'), scope);
const { grosze, visiblePrice, purchase } = scope.bookflipPurchase;

test('reads a single displayed PLN price and rejects ambiguous or foreign values', () => {
  assert.equal(visiblePrice('1\u202f234,50 zł'), 123450);
  assert.equal(visiblePrice('11.99 PLN'), 1199);
  assert.equal(visiblePrice('10 zł / 12 zł'), null);
  assert.equal(visiblePrice('10,00 EUR'), null);
  assert.equal(grosze(''), null);
  assert.equal(grosze('0,01'), 1);
});

test('purchase includes shipping and sale costs and supports zero cost', () => {
  const { total, profit, roi } = purchase([2000, 500, 500], 4500);
  assert.deepEqual({ total, profit, roi }, { total: 3000, profit: 1500, roi: 50 });
  assert.equal(purchase([0, 0, 0], 100).roi, null);
  assert.equal(purchase([100, null, 0], 100), null);
});

test('wardrobe query derives the seller exclusively from the sender', () => {
  const message = { type: 'bookflip:wardrobe', id: '999' };
  assert.equal(
    requestPath(message, 'https://www.vinted.pl/member/123-name'),
    '/api/extension/wardrobe?id=123',
  );
  assert.equal(requestPath(message, 'https://www.vinted.pl/items/123'), null);
  assert.equal(requestPath(message, 'https://www.vinted.pl.example.com/member/123'), null);
});
