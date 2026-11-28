import assert from 'node:assert/strict';
import test from 'node:test';

import { chooserMarkup, seriesMarkup, summaryMarkup, watchMarkup } from './my-series.js';

const escapeHtml = (value) => String(value).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

test('the chooser lists every label with its books and marks the chosen ones', () => {
  const html = chooserMarkup([{ label: 'Duchy <Gaunta>', works: 2, chosen: true }, { label: 'Inne', works: 1, chosen: false }], escapeHtml);
  assert.match(html, /value="Duchy &#60;Gaunta&#62;" checked/);
  assert.match(html, /value="Inne">/);
  assert.match(html, /2 książki/);
  assert.match(chooserMarkup([], escapeHtml), /Piaskownica/);
});

test('summary and one series: books, offers and the gaps in the volume numbers', () => {
  assert.match(summaryMarkup({ series: 1, books: 5, withOffer: 2, belowWorth: 1 }), /<b>1<\/b> seria.*<b>5<\/b> książek.*<b>2<\/b> z ofertą.*<b>1<\/b> poniżej wyceny/);
  const html = seriesMarkup({
    label: 'Seria',
    gaps: [3],
    more: 0,
    books: [
      { workId: 'w1', title: 'Tom 1', volume: 1, liveOffers: 1, cheapest: { price: 1500, source: 'Vinted', url: 'https://www.vinted.pl/items/1', worth: null } },
      { workId: 'w2', title: 'Tom 2', volume: 2, liveOffers: 0, cheapest: null },
    ],
  }, escapeHtml);
  assert.match(html, /<h3>Seria<\/h3><small>2 książki, 1 z ofertą<\/small>/);
  assert.match(html, /Brakuje tomów: 3\./);
  assert.match(html, /brak ofert/);
  assert.match(seriesMarkup({ label: 'Pusta', books: [] }, escapeHtml), /nie ma jeszcze książek/);
});

test('watch: what the sniper follows and the alert switch, nothing before a choice', () => {
  assert.equal(watchMarkup({ phrases: 5, slots: 2, sniper: true }, false, 0), '');
  const on = watchMarkup({ phrases: 22, slots: 2, sniper: true }, true, 2);
  assert.match(on, /Snajper pilnuje 22 tytułów z Twoich serii, po 2 w każdym przebiegu/);
  assert.match(on, /data-my-series-alerts checked/);
  assert.match(watchMarkup({ phrases: 1, slots: 2, sniper: false }, false, 1), /Po włączeniu snajpera .* 1 tytułu/);
  assert.match(watchMarkup({ phrases: 0, slots: 2, sniper: true }, false, 1), /nie ma jeszcze tytułów/);
});
