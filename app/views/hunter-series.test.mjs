import assert from 'node:assert/strict';
import test from 'node:test';

import { emptySeries, endSeries, seriesCounts, seriesListMarkup, seriesResolved, seriesScan, seriesSummaryMarkup } from './hunter-series.js';

const escapeHtml = (value) => String(value).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const money = (grosze) => `${grosze / 100} zł`;
const styleOf = (verdict) => ({ warto: { tone: 'good', icon: '✔', text: 'Warto brać' }, drogo: { tone: 'bad', icon: '✖', text: 'Drogo' } })[verdict];

test('a new code is checked, the same frame again within 3 s is ignored, a later duplicate only counts', () => {
  let series = emptySeries();
  let step = seriesScan(series, '9788373196032', 1000);
  assert.equal(step.action, 'check');
  series = seriesResolved(step.series, '9788373196032', 'good');
  step = seriesScan(series, '9788373196032', 2500);
  assert.equal(step.action, 'ignore');
  assert.equal(step.series.repeats, 0);
  step = seriesScan(step.series, '9788373196032', 4500);
  assert.equal(step.action, 'repeat');
  assert.equal(step.series.repeats, 1);
  assert.equal(step.series.entries[0].count, 2);
  assert.equal(step.series.entries.length, 1);
});

test('a code that got no answer is checked again on the next scan', () => {
  let series = seriesScan(emptySeries(), '9788373196032', 0).series;
  series = seriesResolved(series, '9788373196032', 'error');
  assert.equal(series.entries[0].status, 'failed');
  const step = seriesScan(series, '9788373196032', 5000);
  assert.equal(step.action, 'check');
  assert.equal(step.series.entries[0].status, 'pending');
  assert.equal(step.series.entries.length, 1);
});

test('counts of verdicts, picked rows and repeats', () => {
  let series = emptySeries();
  for (const [code, kind, at] of [['1', 'good', 0], ['2', 'known', 100], ['3', 'unknown', 200], ['4', 'error', 300]]) series = seriesResolved(seriesScan(series, code, at).series, code, kind);
  series = seriesScan(series, '1', 9000).series;
  const counts = seriesCounts(series, [{ isbn: '1', take: true }, { isbn: '9', take: true }, { isbn: '2', take: false }]);
  assert.deepEqual(counts, { books: 4, good: 1, known: 1, unknown: 1, failed: 1, pending: 0, repeats: 1, taken: 1 });
  assert.match(seriesSummaryMarkup(series, [{ isbn: '1', take: true }]), /Bierz <b>1<\/b>.*Zostaw <b>1<\/b>.*Nieznane <b>2<\/b>.*Biorę <b>1<\/b>.*Powtórki <b>1<\/b>/);
  assert.equal(endSeries(series).active, false);
});

test('series rows: newest first, big verdict, escaped title, pending and failed rows', () => {
  let series = emptySeries();
  series = seriesResolved(seriesScan(series, '1', 0).series, '1', 'good');
  series = seriesResolved(seriesScan(series, '2', 10).series, '2', 'error');
  series = seriesScan(series, '3', 20).series;
  const items = [{ isbn: '1', title: 'Mort <1>', shelf: 1500, estimate: 4000, verdict: 'warto', take: true }];
  const html = seriesListMarkup(series, items, { escapeHtml, money, styleOf });
  assert.ok(html.indexOf('Sprawdzam') < html.indexOf('Nie sprawdzono'));
  assert.ok(html.indexOf('Nie sprawdzono') < html.indexOf('Warto brać'));
  assert.match(html, /Mort &#60;1&#62;/);
  assert.match(html, /półka 15 zł · wycena 40 zł/);
  assert.match(html, /data-hunter-take="1" aria-pressed="true"/);
  assert.ok(!html.includes('<1>'));
});

test('a row keeps the answer when the session no longer holds it (no „brak połączenia”, no Biorę)', () => {
  let series = seriesScan(emptySeries(), '1', 0).series;
  series = seriesResolved(series, '1', 'good', { isbn: '1', title: 'Mort', shelf: 500, estimate: 4000, verdict: 'warto', take: false });
  const html = seriesListMarkup(series, [], { escapeHtml, money, styleOf });
  assert.match(html, /Warto brać/);
  assert.match(html, /Mort/);
  assert.ok(!html.includes('brak połączenia'));
  assert.ok(!html.includes('data-hunter-take'));
});
