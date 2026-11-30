import assert from 'node:assert/strict';
import test from 'node:test';

import { createProductionCatalog } from '../src/catalog-production.mjs';
import { addCopy, collectionDetail, createCollection, updateVolume } from '../src/collector.mjs';
import { collectorCsvName, collectorRows } from '../src/collector-export.mjs';
import { setReading } from '../src/collector-reading.mjs';
import { createLocalAppServer } from '../src/local-app.mjs';

const LIST = `### Duchy Gaunta
1. Pierwszy i jedyny z Tanith (First and Only)
2. Komisarz Gaunt
3. =SUMA(A1)`;

function setUp(repository) {
  repository.createWork({ id: 'w1', title: 'Pierwszy i jedyny z Tanith', authors: ['Abnett'] });
  repository.createEdition({ id: 'e1', workId: 'w1', title: 'Pierwszy i jedyny z Tanith' });
  const { id } = createCollection(repository, { name: 'Wąż Ślepy', text: LIST });
  const [first, second] = collectionDetail(repository, id).volumes;
  addCopy(repository, first.id, {
    condition: 'very_good',
    pricePaid: 2500,
    acquiredOn: '2026-11-01',
    source: 'Vinted',
    editionId: 'e1',
  });
  addCopy(repository, first.id, {
    condition: 'good',
    pricePaid: 1000,
    acquiredOn: '2026-11-20',
    source: 'kiermasz',
  });
  setReading(repository, first.id, {
    status: 'read',
    rating: 4,
    finishedOn: '2026-11-25',
    note: 'Świetny; "Gaunt"',
  });
  updateVolume(repository, second.id, { priority: true, maxPrice: 3000 });
  return id;
}

test('the collection export: a row per volume with copies, reading and books; a CSV that is safe in a spreadsheet', async () => {
  const catalog = createProductionCatalog({ databasePath: ':memory:' });
  const id = setUp(catalog.repository);
  const rows = collectorRows(catalog.repository);
  assert.deepEqual(
    rows.map((row) => [
      row.number,
      row.section,
      row.state,
      row.copies,
      row.condition,
      row.pricePaid,
      row.source,
      row.reading,
      row.rating,
      row.books,
    ]),
    [
      [
        1,
        'Duchy Gaunta',
        'mam',
        2,
        'bardzo dobry | dobry',
        3500,
        'Vinted | kiermasz',
        'przeczytany',
        4,
        'Pierwszy i jedyny z Tanith',
      ],
      [2, 'Duchy Gaunta', 'brakuje', 0, '', null, '', '', null, ''],
      [3, 'Duchy Gaunta', 'brakuje', 0, '', null, '', '', null, ''],
    ],
  );
  assert.equal(rows[1].priority, true);
  assert.equal(collectorCsvName('Wąż Ślepy: Tom #1'), 'bookflip-kolekcja-waz-slepy-tom-1.csv');
  assert.equal(collectorCsvName(null), 'bookflip-kolekcje.csv');
  const server = createLocalAppServer({ catalogProvider: () => catalog });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const one = await fetch(`${base}/api/export/collector.csv?collection=${id}`);
    assert.equal(one.status, 200);
    assert.match(
      one.headers.get('content-disposition'),
      /filename="bookflip-kolekcja-waz-slepy\.csv"/,
    );
    const text = await one.text();
    const lines = text.replace(/^﻿/, '').trim().split('\r\n');
    assert.equal(lines.length, 4);
    assert.match(lines[0], /^Kolekcja;Podseria;Tom;Tytuł;Tytuł oryginalny;Stan kolekcji;/);
    assert.match(
      lines[1],
      /^Wąż Ślepy;Duchy Gaunta;1;Pierwszy i jedyny z Tanith;First and Only;mam;nie;;2;bardzo dobry \| dobry;35,00;/,
    );
    assert.match(lines[1], /;przeczytany;4;2026-11-25;"Świetny; ""Gaunt""";/);
    assert.match(lines[2], /;brakuje;tak;30,00;0;/);
    // A title that a spreadsheet would run as a formula stays text.
    assert.match(lines[3], /;'=SUMA;A1;brakuje;/);
    const all = await fetch(`${base}/api/export/collector.csv`);
    assert.match(all.headers.get('content-disposition'), /bookflip-kolekcje\.csv/);
    assert.equal((await fetch(`${base}/api/export/collector.csv?collection=nope`)).status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    catalog.close?.();
  }
});
