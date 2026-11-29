import assert from 'node:assert/strict';
import test from 'node:test';

import { posterColumns, posterFileName, posterLayout } from './collector-poster.js';

const volume = (number, state, cover = null) => ({ number, state, cover });

test('the poster: a grid of the volumes without the skipped ones, the progress and a file name', () => {
  assert.deepEqual([1, 4, 5, 14, 47, 93, 400].map(posterColumns), [1, 4, 4, 4, 8, 11, 12]);
  const detail = {
    name: 'Herezja Horusa',
    volumes: [volume(1, 'owned', '/api/image?u=a'), volume(2, 'ordered'), volume(3, 'missing'), volume(4, 'skipped'), volume(5, 'missing')],
  };
  const layout = posterLayout(detail, { width: 1600 });
  assert.equal(layout.tiles.length, 4);
  assert.deepEqual(layout.tiles.map((tile) => [tile.number, tile.state]), [
    [1, 'owned'],
    [2, 'ordered'],
    [3, 'missing'],
    [5, 'missing'],
  ]);
  // 4 columns: (1600 - 96 - 30) / 4 = 368 px wide, 552 high, one row.
  assert.deepEqual(layout.tiles[1], { x: 48 + 378, y: 150, w: 368, h: 552, number: 2, state: 'ordered', cover: null });
  assert.equal(layout.height, 150 + 552 + 56);
  assert.equal(layout.subtitle, '2 z 4 tomów · 50% · 1 w drodze');
  assert.equal(posterLayout({ name: 'X', volumes: [volume(1, 'owned')] }).subtitle, '1 z 1 tomów · 100% · Komplet!');
  assert.equal(posterFileName('Warhammer 40,000 – polskie wydania', new Date('2026-11-28T10:00:00Z')), 'warhammer-40-000-polskie-wydania-2026-11-28.png');
  assert.equal(posterFileName('Świat Dysku: Łotrzyki'), `swiat-dysku-lotrzyki-${new Date().toISOString().slice(0, 10)}.png`);
  assert.match(posterFileName('???'), /^kolekcja-/);
});
