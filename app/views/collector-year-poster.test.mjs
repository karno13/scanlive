import assert from 'node:assert/strict';
import test from 'node:test';

import { posterSlug } from './poster-canvas.js';
import { yearPosterColumns, yearPosterFileName, yearPosterLayout, yearPosterStats } from './collector-year-poster.js';

const book = (number, rating, cover = null) => ({ number, rating, cover, title: `Tom ${number}` });
const data = {
  year: 2026,
  goal: 24,
  read: 3,
  percent: 13,
  average: 4.5,
  books: [book(1, 5, '/api/image?u=a'), book(2, null), book(3, 4)],
  busiest: { month: '2026-03', read: 2 },
  topCollection: { name: 'Herezja Horusa', read: 3 },
  best: { number: 1, title: 'Fałszywi bogowie', rating: 5, collection: 'Herezja Horusa' },
};

test('plakat roku: the columns, the five numbers of the year and the layout of the mosaic', () => {
  assert.deepEqual([1, 3, 4, 12, 30, 100, 900].map(yearPosterColumns), [1, 3, 4, 4, 6, 10, 10]);
  assert.deepEqual(
    yearPosterStats(data).map((stat) => [stat.label, stat.value, stat.sub]),
    [
      ['Przeczytane', '3', 'z celu 24'],
      ['Średnia ocena', '4,5 ★', ''],
      ['Najlepszy miesiąc', 'marzec', '2 z 3'],
      ['Kolekcja roku', 'Herezja Horusa', '3 z 3'],
      ['Najwyżej oceniony', 't. 1 Fałszywi bogowie', '★★★★★ · Herezja Horusa'],
    ],
  );
  const empty = yearPosterStats({ ...data, read: 0, goal: null, average: null, busiest: null, topCollection: null, best: null });
  assert.deepEqual(empty.slice(1).map((stat) => stat.value), ['—', '—', '—', '—']);

  const layout = yearPosterLayout(data, { width: 1600 });
  assert.equal(layout.title, 'Rok w książkach 2026');
  assert.equal(layout.subtitle, '3 z 24 tomów · 13%');
  assert.equal(layout.percent, 13);
  assert.equal(layout.tiles.length, 3);
  // 3 columns: (1600 - 96 - 24) / 3 = 493 px wide, 740 high, one row under the head and the numbers.
  assert.deepEqual(layout.tiles[1], { x: 48 + 505, y: 150 + 118, w: 493, h: 740, number: 2, rating: null, cover: null });
  assert.equal(layout.height, 150 + 118 + 740 + 56);
  assert.equal(layout.tiles[0].rating, 5);
  const noGoal = yearPosterLayout({ ...data, goal: null, percent: null, read: 1, books: [book(1, 3)] });
  assert.equal(noGoal.subtitle, '1 przeczytany tom');
  assert.equal(noGoal.percent, null);
  assert.match(yearPosterLayout({ ...data, read: 24, percent: 100 }).subtitle, /Cel osiągnięty!/);
});

test('plakat roku: a file name; the shared slug keeps the collection poster names', () => {
  assert.equal(yearPosterFileName(2026, new Date('2026-11-28T10:00:00Z')), 'rok-w-ksiazkach-2026-2026-11-28.png');
  assert.equal(posterSlug('Świat Dysku: Łotrzyki', 'kolekcja', new Date('2026-11-28T10:00:00Z')), 'swiat-dysku-lotrzyki-2026-11-28.png');
  assert.equal(posterSlug('???', 'kolekcja', new Date('2026-11-28T10:00:00Z')), 'kolekcja-2026-11-28.png');
});
