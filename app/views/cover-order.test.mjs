import assert from 'node:assert/strict';
import test from 'node:test';

import { coverOrderMarkup, coverOrderStatus, neighbour, swapped } from './cover-order.js';

const escapeHtml = (value) => String(value).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

test('swapping two covers exchanges their places; invalid pairs change nothing', () => {
  assert.deepEqual(swapped(['a', 'b', 'c', 'd'], 'a', 'c'), ['c', 'b', 'a', 'd']);
  assert.deepEqual(swapped(['a', 'b', 'c'], 'c', 'b'), ['a', 'c', 'b']);
  const ids = ['a', 'b'];
  assert.equal(swapped(ids, 'a', 'a'), ids);
  assert.equal(swapped(ids, 'a', 'x'), ids);
});

test('the neighbour of a cover; none at the ends', () => {
  assert.equal(neighbour(['a', 'b', 'c'], 'b', -1), 'a');
  assert.equal(neighbour(['a', 'b', 'c'], 'b', 1), 'c');
  assert.equal(neighbour(['a', 'b', 'c'], 'a', -1), null);
  assert.equal(neighbour(['a', 'b', 'c'], 'c', 1), null);
  assert.equal(neighbour(['a'], 'x', 1), null);
});

test('arranging is on only in the covers view with a real label in its own order and the whole label visible', () => {
  const base = { view: 'grid', filters: { label: 'Cykl', sort: 'label' }, loaded: 5, total: 5 };
  const on = coverOrderStatus(base);
  assert.equal(on.enabled, true);
  assert.equal(on.label, 'Cykl');
  assert.match(on.message, /Cykl/);
  for (const view of ['list', 'labels']) assert.deepEqual(coverOrderStatus({ ...base, view }), { show: false, enabled: false, label: '', message: '' });
  // Every reason to stay off says why in one sentence.
  const off = [
    { filters: { label: '', sort: 'title' } },
    { filters: { label: '__none__', sort: 'label' } },
    { filters: { label: 'Cykl', sort: 'title' } },
    { filters: { label: 'Cykl', sort: 'label', query: 'x' } },
    { filters: { label: 'Cykl', sort: 'label', gap: 'year' } },
    { incompleteOnly: true },
    { loaded: 3 },
    { loaded: 1, total: 1 },
  ];
  for (const change of off) {
    const result = coverOrderStatus({ ...base, ...change });
    assert.equal(result.enabled, false, JSON.stringify(change));
    assert.equal(result.show, true);
    assert.ok(result.message.length > 10 && (result.message.match(/\./g) || []).length === 1, 'one sentence');
  }
  assert.equal(coverOrderStatus({ ...base, loaded: 0, total: 0 }).show, false, 'an empty label has nothing to explain');
});

test('cover controls: place badge, ← → buttons with names, the ends disabled, text escaped', () => {
  const first = coverOrderMarkup({ id: 'a', title: '<Alfa>', place: 1, count: 3 }, escapeHtml);
  assert.match(first, /class="cover-place"[^>]*>.*1<\/span>/s);
  assert.match(first, /data-cover-move="-1" data-cover-id="a"[^>]*disabled/);
  assert.doesNotMatch(first, /data-cover-move="1"[^>]*disabled/);
  assert.match(first, /aria-label="Przesuń w prawo: &#60;Alfa&#62; \(miejsce 1 z 3\)"/);
  assert.doesNotMatch(first, /<Alfa>/);
  const last = coverOrderMarkup({ id: 'c', title: 'Gamma', place: 3, count: 3 }, escapeHtml);
  assert.match(last, /data-cover-move="1" data-cover-id="c"[^>]*disabled/);
});
