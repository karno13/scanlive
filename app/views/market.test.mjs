import assert from 'node:assert/strict';
import test from 'node:test';

import { backtestMarkup, discoveryMarkup, trialLabel } from './market.js';

const escapeHtml = (text) => String(text).replace(/</g, '&lt;');
const group = (samples, extra = {}) =>
  samples >= 20
    ? { samples, enough: true, median: 1.05, p25: 0.9, p75: 1.2, inBandShare: 0.62, ...extra }
    : { samples, enough: false, median: null };

test('backtest shows figures only for groups with enough samples', () => {
  const html = backtestMarkup(
    {
      days: 90,
      minSamples: 20,
      band: { low: 0.8, high: 1.2 },
      overall: group(40),
      byConfidence: { high: group(25), medium: group(7), low: group(0) },
    },
    { escapeHtml },
  );
  assert.match(html, /1,05/);
  assert.match(html, /62%/);
  assert.equal((html.match(/za mało danych/g) ?? []).length, 2);
  assert.match(backtestMarkup(null, { escapeHtml }), /Nie udało się/);
});

test('the backtest shows the price and sales tables when the server sends them', () => {
  const group = { samples: 3, enough: false };
  const data = { overall: group, byConfidence: { high: group, medium: group, low: group }, byPrice: [{ label: 'do 15 zł', ...group }], bySales: [{ label: 'bez potwierdzonej sprzedaży', ...group }], minSamples: 20, days: 90, band: { low: 0.8, high: 1.2 } };
  const html = backtestMarkup(data, { escapeHtml: (value) => String(value) });
  assert.match(html, /Wartość wyceny/);
  assert.match(html, /bez potwierdzonej sprzedaży/);
});

test('discovery shows phrase, counts, median, examples and escaped links; an empty list says why', () => {
  const html = discoveryMarkup(
    {
      listings: 120,
      days: 21,
      total: 1,
      clusters: [
        {
          phrase: 'Dwór <cierni>',
          count: 7,
          count7: 3,
          medianPrice: 3500,
          q1Price: 2500,
          q3Price: 4500,
          examples: ['Dwór cierni <b>'],
          links: ['https://www.vinted.pl/items/1', 'https://www.vinted.pl/items/2'],
        },
      ],
    },
    { escapeHtml },
  );
  assert.match(html, /Dwór &lt;cierni>/);
  assert.ok(html.includes('7 ogłoszeń w 21 dni, 3 w 7 dni · mediana 35 zł (25–45 zł)'));
  assert.ok(html.includes('href="https://www.vinted.pl/items/2"'));
  assert.doesNotMatch(html, /<b>/);
  assert.match(discoveryMarkup({ listings: 4, total: 0, clusters: [] }, { escapeHtml }), /4 ogłoszeń/);
  assert.match(discoveryMarkup(null, { escapeHtml }), /Nie udało się/);
});

test('the trial state of a discovered cluster: tried and assigned, or dropped until a date', () => {
  assert.equal(trialLabel(null), '');
  assert.equal(
    trialLabel({ tries: 2, offers: 14, assigned: 3, droppedUntil: null }),
    'Snajper próbował 2×, ogłoszeń 14, przypisane po ISBN 3.',
  );
  assert.equal(
    trialLabel({ tries: 3, offers: 5, assigned: 0, droppedUntil: '2026-12-27T10:00:00.000Z' }),
    'Snajper odpuścił tę frazę do 2026-12-27 (3× bez przypisania).',
  );
  const cluster = { phrase: 'Dwór cierni', count: 7, count7: 3, medianPrice: 3500, q1Price: 3500, q3Price: 3500, examples: [], links: [], trial: { tries: 1, offers: 2, assigned: 0, droppedUntil: null } };
  assert.match(discoveryMarkup({ listings: 9, total: 1, days: 21, clusters: [cluster] }, { escapeHtml }), /Snajper próbował 1×/);
});
