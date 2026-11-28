import assert from 'node:assert/strict';
import test from 'node:test';

import { dealKeyAction, dealKeysIgnored, enterOwnedByControl, indexAfterRemoval, stepIndex } from './deals-keys.js';

test('keys map to actions in either case, arrows included, unknown keys to nothing', () => {
  assert.deepEqual(
    ['j', 'J', 'ArrowDown', 'k', 'ArrowUp', 'o', 'Enter', 'w', 'l', 'N', 'b', 'd', '?', 'Escape', 'x', 's', undefined].map(dealKeyAction),
    ['next', 'next', 'next', 'prev', 'prev', 'open', 'open', 'seen', 'snoozed', 'dismissed', 'bought', 'details', 'help', 'closeHelp', null, null, null],
  );
});

test('J/K move one card, stop at the ends and start at the first card without a current one', () => {
  assert.equal(stepIndex(0, -1, 'next'), -1);
  assert.equal(stepIndex(5, -1, 'next'), 0);
  assert.equal(stepIndex(5, -1, 'prev'), 0);
  assert.equal(stepIndex(5, 1, 'next'), 2);
  assert.equal(stepIndex(5, 1, 'prev'), 0);
  assert.equal(stepIndex(5, 0, 'prev'), 0);
  assert.equal(stepIndex(5, 4, 'next'), 4);
  assert.equal(stepIndex(5, 9, 'next'), 0);
});

test('after a card leaves the list the focus goes to the next one, to the last at the end, to nothing when empty', () => {
  assert.equal(indexAfterRemoval(4, 1), 1);
  assert.equal(indexAfterRemoval(4, 3), 3);
  assert.equal(indexAfterRemoval(3, 3), 2);
  assert.equal(indexAfterRemoval(0, 0), -1);
});

test('the keys stay silent with modifiers, repeats, fields, an open drawer or dialog, touch or a hidden list', () => {
  const ok = { listVisible: true };
  assert.equal(dealKeysIgnored(ok), false);
  for (const flag of ['ctrlKey', 'metaKey', 'altKey', 'repeat', 'inField', 'drawerOpen', 'dialogOpen', 'touch']) assert.equal(dealKeysIgnored({ ...ok, [flag]: true }), true, flag);
  assert.equal(dealKeysIgnored({ listVisible: false }), true);
});

test('Enter belongs to a focused button or link, O always opens', () => {
  assert.equal(enterOwnedByControl('open', 'Enter', true), true);
  assert.equal(enterOwnedByControl('open', 'Enter', false), false);
  assert.equal(enterOwnedByControl('open', 'o', true), false);
});

test('card keys are armed by J/K only and disarmed by a pointer press', async () => {
  const { nextKeyMode } = await import('./deals-keys.js');
  assert.equal(nextKeyMode(false, 'next'), true);
  assert.equal(nextKeyMode(false, 'prev'), true);
  assert.equal(nextKeyMode(false, 'seen'), false);
  assert.equal(nextKeyMode(true, 'seen'), true);
  assert.equal(nextKeyMode(true, 'pointer'), false);
});

test('a purchase by key needs a second press for the same deal within 3 s', async () => {
  const { confirmPurchase } = await import('./deals-keys.js');
  const first = confirmPurchase(null, 'a', 1000);
  assert.deepEqual(first, { confirmed: false, pending: { offerId: 'a', at: 1000 } });
  assert.deepEqual(confirmPurchase(first.pending, 'a', 3900), { confirmed: true, pending: null });
  assert.equal(confirmPurchase(first.pending, 'a', 4100).confirmed, false, 'too late');
  assert.equal(confirmPurchase(first.pending, 'b', 1500).confirmed, false, 'another deal');
  assert.deepEqual(confirmPurchase(first.pending, 'b', 1500).pending, { offerId: 'b', at: 1500 });
});
