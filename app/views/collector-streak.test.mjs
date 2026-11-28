import assert from 'node:assert/strict';
import test from 'node:test';

import {
  readingHistoryMarkup,
  readingPanelMarkup,
  readingStripMarkup,
  readingYearMarkup,
  streakLineMarkup,
} from './collector.js';

const escapeHtml = (value) => String(value).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const point = (number, title = `Tom ${number}`) => ({ volumeId: `v${number}`, number, title, section: null });

test('seria po kolei: the counter, the range and the record, „czytaj dalej” opens the next volume; on the shelf, in the strip and in the history', () => {
  const item = { length: 3, from: point(1), to: point(3), longest: 5, next: { ...point(4, 'Czwarty <x>'), owned: false, reading: false }, finished: false, collection: 'Gaunt', collectionId: 's1' };
  const line = streakLineMarkup(item, escapeHtml);
  assert.match(line, /Seria po kolei: <b>3<\/b> tomy/);
  assert.match(line, /t\. 1–3 · rekord: 5/);
  assert.match(line, /czytaj dalej: <button[^>]*data-read-open="v4" data-collection="s1">t\. 4 Czwarty &#60;x&#62;<\/button> <small>\(jeszcze go nie masz\)<\/small>/);
  assert.doesNotMatch(line, /style=|<x>/);
  assert.match(streakLineMarkup({ ...item, longest: 3, next: { ...item.next, owned: true, reading: true } }, escapeHtml), /to Twój rekord.*czytasz teraz: .*t\. 4/);
  assert.match(streakLineMarkup({ ...item, finished: true, next: null, from: point(2), to: point(2), length: 1 }, escapeHtml), /<b>1<\/b> tom<\/span> <small>t\. 2 · rekord: 5<\/small> <span class="collector-streak-next">dotarłeś do ostatniego tomu/);

  // Numbers with gaps are not a range.
  assert.match(streakLineMarkup({ ...item, length: 2, from: point(9), to: point(12) }, escapeHtml), /t\. 9 i 12/);
  assert.match(streakLineMarkup({ ...item, length: 3, from: point(1), to: point(12) }, escapeHtml), /t\. 1 … 12/);

  const reading = { read: 3, base: 4, current: [], next: [], streaks: [{ ...item, next: { ...item.next, owned: true } }] };
  const panel = readingPanelMarkup(reading, escapeHtml);
  assert.match(panel, /<h4>Seria po kolei<\/h4>.*Gaunt/);
  assert.equal(readingPanelMarkup({ ...reading, streaks: [] }, escapeHtml), '');

  const streak = { longest: { length: 3, from: point(1), to: point(3) }, current: { length: 3, from: point(1), to: point(3), lastFinished: '2026-05-01' }, next: item.next, finished: false };
  const strip = readingStripMarkup({ read: 3, base: 6, percent: 50, allRead: false, reading: [], next: null, average: null, streak }, escapeHtml);
  assert.match(strip, /collector-streak-badge/);
  assert.match(strip, /to Twój rekord/);
  const single = { longest: { length: 1 }, current: { length: 1, from: point(1), to: point(1) }, next: null, finished: false };
  assert.doesNotMatch(readingStripMarkup({ read: 1, base: 6, percent: 17, allRead: false, reading: [], next: null, average: null, streak: single }, escapeHtml), /collector-streak/);

  const history = { read: 3, reading: 0, thisYear: 3, average: null, rated: 0, toRead: 1, months: [], ratings: [], recent: [], collections: [], streak: { longest: { ...streak.longest, collection: 'Gaunt <1>' }, current: { ...streak.current, collection: 'Gaunt <1>', next: item.next, finished: false } } };
  const months = Array.from({ length: 12 }, (_, index) => ({ month: `2026-${String(index + 1).padStart(2, '0')}`, read: 0 }));
  const html = readingHistoryMarkup({ ...history, months }, escapeHtml);
  assert.match(html, /<dt>Najdłuższa seria po kolei<\/dt><dd>3 <small>tomy · Gaunt &#60;1&#62;<\/small>/);
  assert.match(html, /<dt>Bieżąca seria<\/dt><dd>3 /);
  assert.match(html, /czytaj dalej/);
  assert.doesNotMatch(readingHistoryMarkup({ ...history, months, streak: { longest: null, current: null } }, escapeHtml), /collector-streak/);
});

test('plakat roku: a button in the year section only when something was read', () => {
  const data = { year: 2026, years: [2026], goal: null, read: 1, percent: null, pace: null, average: null, books: [], months: [], busiest: null, best: null, topCollection: null };
  assert.match(readingYearMarkup(data, escapeHtml), /<button type="button" class="button secondary compact" data-year-poster>Plakat roku \(PNG\)<\/button>/);
  assert.doesNotMatch(readingYearMarkup({ ...data, read: 0 }, escapeHtml), /data-year-poster/);
});
