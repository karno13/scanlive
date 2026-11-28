import test from 'node:test';
import assert from 'node:assert/strict';
import { MODES, groupAllowed, viewAllowed, tabAllowed, readMode, writeMode, shouldAskMode, markModeAsked } from './app-mode.js';

const memory = () => {
  const data = {};
  return { getItem: (key) => data[key] ?? null, setItem: (key, value) => { data[key] = String(value); } };
};
const refusing = { getItem() { throw Error('denied'); }, setItem() { throw Error('denied'); } };

test('„Mój” shows only my series, deals, Łowca and settings; the sandbox everything else', () => {
  assert.deepEqual(MODES.mine.groups, ['mine', 'deals', 'hunter', 'settings']);
  assert.equal(groupAllowed('mine', 'scanner'), false);
  assert.equal(groupAllowed('sandbox', 'mine'), false);
  assert.equal(groupAllowed('sandbox', 'queue'), true);
  // An unknown mode counts as the sandbox.
  assert.equal(groupAllowed('x', 'today'), true);
});

test('a book page opens in „Mój”, the rest of the catalogue group does not', () => {
  assert.equal(viewAllowed('mine', 'catalog', 'catalog'), true);
  assert.equal(viewAllowed('mine', 'offers', 'catalog'), false);
  assert.equal(viewAllowed('mine', 'stock', 'hunter'), true);
  assert.equal(viewAllowed('mine', 'review', 'queue'), false);
});

test('„Okazje” in „Mój” hide the broad-market tabs', () => {
  for (const tab of ['bundles', 'market', 'sniper']) assert.equal(tabAllowed('mine', tab), false, tab);
  for (const tab of ['deals', 'targets']) assert.equal(tabAllowed('mine', tab), true, tab);
  assert.equal(tabAllowed('sandbox', 'sniper'), true);
});

test('the mode is remembered; a missing or refusing storage only loses that memory', () => {
  const storage = memory();
  assert.equal(readMode(storage), null);
  writeMode('mine', storage);
  assert.equal(readMode(storage), 'mine');
  writeMode('nonsense', storage);
  assert.equal(readMode(storage), 'sandbox');
  assert.equal(readMode(refusing), null);
  assert.doesNotThrow(() => writeMode('mine', refusing));
  assert.equal(readMode(null), null);
});

test('the start screen asks once per session and never over an address that names a view', () => {
  const session = memory();
  assert.equal(shouldAskMode('', session), true);
  assert.equal(shouldAskMode('?view=deals&deal=1', session), false);
  markModeAsked(session);
  assert.equal(shouldAskMode('', session), false);
  assert.equal(shouldAskMode('', refusing), true);
});
