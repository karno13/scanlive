import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { requestPath } from '../extension/shared.mjs';

const scope = {};
runInNewContext(readFileSync(new URL('../extension/purchase.js', import.meta.url), 'utf8'), scope);
const { grosze, visiblePrice, purchase, maxPurchasePrice } = scope.bookflipPurchase;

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

test('maximum purchase price subtracts all costs and the target profit in grosze', () => {
  assert.equal(maxPurchasePrice(4500, 501, 299, 1501), 2199);
  assert.equal(maxPurchasePrice(4500, 501, 299, 3700), 0);
  assert.equal(maxPurchasePrice(4500, 501, 299, 3701), -1);
  assert.equal(maxPurchasePrice(4500, 0, 0, 0), 4500);
  assert.equal(maxPurchasePrice(4500, null, 299, 1500), null);
  assert.equal(maxPurchasePrice(4500, 0, 0, null), null);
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
