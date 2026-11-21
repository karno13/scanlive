import assert from 'node:assert/strict';
import test from 'node:test';

import {
  booksWord,
  bookRowMarkup,
  candidateMarkup,
  collectionMarkup,
  collectionsMarkup,
  droppedOn,
  idsByVolume,
  moved,
} from './label-collections.js';

const escapeHtml = (value) => String(value).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

test('Polish plural of books', () => {
  assert.deepEqual([0, 1, 2, 5, 12, 22, 25].map(booksWord), ['książek', 'książka', 'książki', 'książek', 'książek', 'książki', 'książek']);
});

test('moving a book one place up or down; the ends stay', () => {
  assert.deepEqual(moved(['a', 'b', 'c'], 'b', -1), ['b', 'a', 'c']);
  assert.deepEqual(moved(['a', 'b', 'c'], 'b', 1), ['a', 'c', 'b']);
  const ids = ['a', 'b'];
  assert.equal(moved(ids, 'a', -1), ids);
  assert.equal(moved(ids, 'b', 1), ids);
  assert.equal(moved(ids, 'x', 1), ids);
});

test('dropping a book on another one takes its place', () => {
  assert.deepEqual(droppedOn(['a', 'b', 'c'], 'a', 'c'), ['b', 'c', 'a']);
  assert.deepEqual(droppedOn(['a', 'b', 'c'], 'c', 'a'), ['c', 'a', 'b']);
  const ids = ['a', 'b'];
  assert.equal(droppedOn(ids, 'a', 'a'), ids);
});

test('ordering by volume: numbered first, the rest keep their order', () => {
  assert.deepEqual(
    idsByVolume([
      { id: 'x', volume: null },
      { id: 'b', volume: 2 },
      { id: 'y', volume: null },
      { id: 'a', volume: 1 },
    ]),
    ['a', 'b', 'x', 'y'],
  );
});

test('the list of labels: names escaped, counts, „Nowa etykieta”, the empty state', () => {
  const markup = collectionsMarkup([{ label: '<Gaunt>', works: 2 }], escapeHtml);
  assert.match(markup, /data-label-new/);
  assert.match(markup, /data-label-open="&#60;Gaunt&#62;"/);
  assert.match(markup, /2 książki/);
  assert.doesNotMatch(markup, /<Gaunt>/);
  assert.match(collectionsMarkup([], escapeHtml), /Nie ma jeszcze etykiet/);
});

test('inside a label: numbered rows with keyboard-reachable move buttons, volume field, remove', () => {
  const data = {
    label: 'Cykl',
    works: [
      { id: 'a', title: 'Alfa', authors: ['Autor'], position: 1, volume: 1 },
      { id: 'b', title: 'Beta', authors: [], position: 2, volume: null },
    ],
  };
  const markup = collectionMarkup(data, escapeHtml);
  assert.match(markup, /data-label-rename/);
  assert.match(markup, /data-label-by-volume/);
  assert.match(markup, /data-label-move="-1" data-id="a"[^>]*disabled/, 'the first book cannot go up');
  assert.match(markup, /data-label-move="1" data-id="b"[^>]*disabled/, 'the last book cannot go down');
  assert.match(markup, /aria-label="Przesuń w dół: Alfa"/);
  assert.match(markup, /value="1" data-label-volume="a"/);
  assert.match(markup, /value="" data-label-volume="b"/);
  assert.match(markup, /data-label-remove="b"/);
  assert.match(collectionMarkup({ label: 'Pusta', works: [] }, escapeHtml), /Ta etykieta jest pusta/);
  assert.doesNotMatch(collectionMarkup({ label: 'Pusta', works: [] }, escapeHtml), /data-label-by-volume/);
  assert.match(bookRowMarkup({ id: '<x>', title: '<b>', volume: null }, 0, 1, escapeHtml), /&#60;b&#62;/);
});

test('a found book offers „Dodaj” unless it is already in the label', () => {
  assert.match(candidateMarkup({ id: 'w', title: 'Mort', authors: ['Pratchett'] }, false, escapeHtml), /data-label-add="w">Dodaj</);
  assert.match(candidateMarkup({ id: 'w', title: 'Mort' }, true, escapeHtml), /już w tej etykiecie/);
});

test('market panel: cheapest offer, no offers, gaps, escaped text, empty label', async () => {
  const { marketMarkup, marketRowMarkup, missingBooks, collectionMarkup: inside } = await import('./label-collections.js');
  const books = [
    { workId: 'a', title: 'Tom <1>', volume: 1, liveOffers: 2, target: 1200, cheapest: { price: 1500, source: 'Vinted', url: 'https://vinted.pl/x', worth: 3000, saving: 1500, confidenceLabel: 'średnia' } },
    { workId: 'b', title: 'Tom 2', volume: 2, liveOffers: 0, cheapest: null, target: null },
  ];
  const html = marketMarkup({ books, gaps: [3, 4], more: 2, withoutOffers: 1 }, escapeHtml);
  assert.match(html, /brak ofert/);
  assert.match(html, /brakuje tomów: 3, 4 i 2 kolejnych/);
  assert.match(html, /Skanuj brakujące \(1\)/);
  assert.match(html, /cel ≤/);
  assert.match(html, /taniej o/);
  assert.doesNotMatch(html, /<1>/);
  assert.match(marketRowMarkup(books[0], escapeHtml), /href="https:\/\/vinted\.pl\/x"/);
  assert.doesNotMatch(marketMarkup({ books, gaps: [], withoutOffers: 0 }, escapeHtml), /data-label-gaps|data-label-scan-missing/);
  assert.match(marketMarkup({ books: [], gaps: [] }, escapeHtml), /nie ma czego szukać/);
  assert.match(marketMarkup({ error: 'X' }, escapeHtml), /Nie udało się wczytać rynku: X/);
  assert.deepEqual(missingBooks([{ id: 'a' }, { id: 'b' }], books).map((work) => work.id), ['b']);
  const data = { label: 'L', works: [{ id: 'a', title: 'A', authors: [], position: 1, volume: 1 }] };
  assert.doesNotMatch(inside(data, escapeHtml), /label-market"/);
  assert.match(inside(data, escapeHtml, { books }), /Ukryj rynek/);
  assert.match(inside(data, escapeHtml), />Rynek</);
});
