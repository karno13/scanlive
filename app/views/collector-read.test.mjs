import assert from 'node:assert/strict';
import test from 'node:test';

import { historyMarkup, readThroughHistoryMarkup, readThroughItemMarkup, readThroughStripMarkup, readingStripMarkup, readingTabMarkup, streakLineMarkup } from './collector.js';
import { readPosterDetail, readPosterLayout, readPosterSubtitle, readRangeText } from './collector-read-poster.js';

const escapeHtml = (value) => String(value).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const point = (number) => ({ volumeId: `v${number}`, number, title: `Tom ${number}`, section: null });
const base = { length: 2, from: point(1), to: point(2), longest: 2, finished: false, collection: 'Gaunt', collectionId: 's1' };

test('czytaj dalej: one click on the next volume (start reading, the cheapest offer or the drawer)', () => {
  const owned = streakLineMarkup({ ...base, next: { ...point(3), owned: true, state: 'owned', reading: false } }, escapeHtml);
  assert.match(owned, /<button type="button" class="button secondary compact" data-read-start="v3">Zacznij czytać<\/button>/);
  assert.doesNotMatch(owned, /Szukaj oferty/);

  const offer = streakLineMarkup({ ...base, next: { ...point(3), owned: false, state: 'missing', reading: false, offer: { price: 2550, url: 'https://x.test/o?a=1&b=2', source: 'vinted' } } }, escapeHtml);
  assert.match(offer, /\(jeszcze go nie masz\)<\/small> <a class="button secondary compact" href="https:\/\/x\.test\/o\?a=1&#38;b=2"/);
  assert.match(offer, /target="_blank" rel="noopener noreferrer">Szukaj oferty · od /);
  assert.doesNotMatch(offer, /data-read-start/);

  const none = streakLineMarkup({ ...base, next: { ...point(3), owned: false, state: 'missing', reading: false, offer: null } }, escapeHtml);
  assert.match(none, /<button type="button" class="button secondary compact" data-read-open="v3" data-collection="s1">Szukaj oferty<\/button>/);

  assert.match(streakLineMarkup({ ...base, next: { ...point(3), owned: false, state: 'ordered', reading: false } }, escapeHtml), /\(w drodze\)/);
  const reading = streakLineMarkup({ ...base, next: { ...point(3), owned: true, state: 'owned', reading: true } }, escapeHtml);
  assert.doesNotMatch(reading, /data-read-start|Szukaj oferty/);
});

test('przeczytane od A do Z: the badge with the dates in the collection and in the history, the poster button', () => {
  const through = { volumes: 12, firstOn: '2026-01-05', lastOn: '2026-09-14' };
  const strip = readThroughStripMarkup({ through, sectionsThrough: [{ section: 'Duchy <1>', volumes: 3, firstOn: '2026-02-01', lastOn: '2026-02-01' }] }, escapeHtml);
  assert.match(strip, /Przeczytane od A do Z<\/span>.*12 tomów · 2026-01-05 – 2026-09-14/);
  assert.match(strip, /<b>Duchy &#60;1&#62;<\/b><small>3 tomy · 2026-02-01<\/small>/);
  assert.match(strip, /data-read-poster data-first="2026-01-05" data-last="2026-09-14">Plakat serii \(PNG\)/);
  assert.match(strip, /data-section="Duchy &#60;1&#62;"/);
  assert.doesNotMatch(strip, /style=|<1>/);
  assert.equal(readThroughStripMarkup({ through: null, sectionsThrough: [] }, escapeHtml), '');
  assert.equal(readThroughStripMarkup(undefined, escapeHtml), '');

  const reading = { read: 12, base: 12, percent: 100, allRead: true, reading: [], next: null, average: null, streak: null, through, sectionsThrough: [] };
  assert.match(readingStripMarkup(reading, escapeHtml), /collector-through-badge/);
  assert.doesNotMatch(readingStripMarkup({ ...reading, through: null }, escapeHtml), /collector-through/);

  const history = readThroughHistoryMarkup([{ collectionId: 's1', collection: 'Gaunt', section: null, ...through }], escapeHtml);
  assert.match(history, /<h3 class="collector-section">Przeczytane od A do Z<\/h3>.*<b>Gaunt<\/b>.*data-collection="s1" data-first=/);
  assert.equal(readThroughHistoryMarkup([], escapeHtml), '');
  assert.equal(readThroughItemMarkup({ section: null, volumes: 1, firstOn: null, lastOn: null }, escapeHtml).includes(' · '), false);

  // „Przeczytane od A do Z” lives in the „Czytanie” tab now, not in the history.
  const full = readingTabMarkup({ shelfReading: null, history: { read: 0, reading: 0, through: [{ collectionId: 's1', collection: 'Gaunt', section: null, ...through }] }, year: null }, escapeHtml);
  assert.match(full, /Przeczytane od A do Z/);
  const gone = historyMarkup({ totals: { copies: 0, owned: 0, ordered: 0, spent: 0, average: null, shelfValue: 0 }, months: [], complete: [], recent: [], reading: { through: [{ collectionId: 's1', collection: 'Gaunt', section: null, ...through }] } }, escapeHtml);
  assert.doesNotMatch(gone, /Przeczytane od A do Z/);
});

test('plakat serii: the dates, the volumes of the scope all in colour', () => {
  assert.equal(readRangeText('2026-01-05', '2026-09-14'), '2026-01-05 – 2026-09-14');
  assert.equal(readRangeText('2026-01-05', '2026-01-05'), '2026-01-05');
  assert.equal(readRangeText(null, null), '');
  assert.equal(readPosterSubtitle(12, '2026-01-05', '2026-09-14'), 'Przeczytane od A do Z · 12 tomów · 2026-01-05 – 2026-09-14');
  assert.equal(readPosterSubtitle(3, null, null), 'Przeczytane od A do Z · 3 tomy');
  const detail = {
    name: 'Gaunt',
    volumes: [
      { number: 1, state: 'owned', section: null },
      { number: 2, state: 'skipped', section: 'Duchy' },
      { number: 3, state: 'missing', section: 'Duchy' },
      { number: 4, state: 'ordered', section: 'Duchy' },
    ],
  };
  const all = readPosterDetail(detail);
  assert.deepEqual(all.volumes.map((volume) => [volume.number, volume.state]), [[1, 'owned'], [3, 'owned'], [4, 'owned']]);
  const duchy = readPosterLayout(detail, { section: 'Duchy', firstOn: '2026-02-01', lastOn: '2026-03-01' });
  assert.equal(duchy.title, 'Gaunt · Duchy');
  assert.equal(duchy.tiles.length, 2);
  assert.equal(duchy.subtitle, 'Przeczytane od A do Z · 2 tomy · 2026-02-01 – 2026-03-01');
  assert.equal(duchy.percent, 100);
});
