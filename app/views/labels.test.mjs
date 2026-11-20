import assert from 'node:assert/strict';
import test from 'node:test';

import { labelChipsMarkup, seriesFromLabelMessage, withLabel, withoutLabel } from './labels.js';
import { candidateMarkup, cycleActionsMarkup, newSeriesMarkup } from './own-series.js';

const escapeHtml = (value) => String(value).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

test('labels: chips on a row, no duplicate whatever the case, removal', () => {
  assert.equal(labelChipsMarkup([], escapeHtml), '');
  assert.match(labelChipsMarkup(['Gaunt', '<x>'], escapeHtml), /<span class="work-label">Gaunt<\/span><span class="work-label">&#60;x&#62;<\/span>/);
  const labels = ['Gaunt'];
  assert.equal(withLabel(labels, 'gaunt'), labels, 'the same label is not added twice');
  assert.equal(withLabel(labels, '   '), labels);
  assert.deepEqual(withLabel(labels, '  do   sprawdzenia '), ['Gaunt', 'do sprawdzenia']);
  assert.deepEqual(withoutLabel(['Gaunt', 'x'], 'Gaunt'), ['x']);
});

test('a series from a label says what happened, books in another series included', () => {
  assert.equal(
    seriesFromLabelMessage('Gaunt', { added: 5, inOtherSeries: [{ workId: 'a', series: 'X' }] }),
    'Utworzono serię „Gaunt”: 5 książek. 1 jest już w innej serii — została tam. Seria jest w widoku „Serie”.',
  );
  assert.equal(
    seriesFromLabelMessage('Gaunt', { added: 2, inOtherSeries: [] }, true),
    'Dodano do serii „Gaunt”: 2 książki. Seria jest w widoku „Serie”.',
  );
});

test('series tree: „Nowa seria” form, buttons of a cycle, a found book', () => {
  const bar = newSeriesMarkup(['Warhammer', 'Świat Dysku'], escapeHtml);
  assert.match(bar, /data-own-new/);
  assert.match(bar, /<option value="Warhammer">/);
  assert.equal(cycleActionsMarkup({ name: null }, 'Warhammer', escapeHtml), '');
  const bn = cycleActionsMarkup({ name: 'Herezja Horusa', own: false }, 'Warhammer', escapeHtml);
  assert.match(bn, /data-series-add="Herezja Horusa"/);
  assert.doesNotMatch(bn, /data-series-delete/, 'only an own series can be deleted');
  const own = cycleActionsMarkup({ name: 'Duchy Gaunta', own: true }, 'Duchy Gaunta', escapeHtml);
  assert.match(own, /data-series-delete="Duchy Gaunta"/);
  assert.match(own, /data-grouping=""/, 'a series that is its own group has no group to show');
  assert.match(candidateMarkup({ id: 'w', title: 'Mort', series: null }, 'S', escapeHtml), /data-add-work="w">Dodaj</);
  assert.match(candidateMarkup({ id: 'w', title: 'Mort', series: 'Inna' }, 'S', escapeHtml), /teraz w serii „Inna”.*data-move="1">Przenieś tutaj/);
  assert.match(candidateMarkup({ id: 'w', title: 'Mort', series: 'S' }, 'S', escapeHtml), /już w tej serii/);
});
