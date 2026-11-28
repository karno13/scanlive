import assert from 'node:assert/strict';
import test from 'node:test';

import {
  agoText,
  bookRowMarkup,
  canonEditorMarkup,
  canonRowsMarkup,
  candidatesMarkup,
  otherMarkup,
  chooserMarkup,
  collectionCsv,
  filterMarkup,
  missingListText,
  progressMarkup,
  proposalMarkup,
  recentMarkup,
  sellersMarkup,
  seriesMarkup,
  summaryMarkup,
  volumeRowMarkup,
  watchMarkup,
} from './my-series.js';

const escapeHtml = (value) => String(value).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

test('the chooser lists every label with its books and marks the chosen ones', () => {
  const html = chooserMarkup([{ label: 'Duchy <Gaunta>', works: 2, chosen: true }, { label: 'Inne', works: 1, chosen: false }], escapeHtml);
  assert.match(html, /value="Duchy &#60;Gaunta&#62;" checked/);
  assert.match(html, /value="Inne">/);
  assert.match(html, /2 książki/);
  assert.match(chooserMarkup([], escapeHtml), /Piaskownica/);
});

test('summary and one series: books, offers and the gaps in the volume numbers', () => {
  assert.match(
    summaryMarkup({ series: 1, books: 5, belowWorth: 1, owned: 2, ordered: 1, missing: 2, percent: 60, finishCost: 2500 }),
    /<b>1<\/b> seria.*<b>3 z 5<\/b> w kolekcji \(60%\).*<b>1<\/b> w drodze.*<b>2<\/b> brakuje.*25,00\s?zł<\/b> dokończenie.*<b>1<\/b> brakujących poniżej wyceny/,
  );
  const html = seriesMarkup({
    label: 'Seria',
    gaps: [3],
    more: 0,
    books: [
      { workId: 'w1', title: 'Tom 1', volume: 1, liveOffers: 1, cheapest: { price: 1500, source: 'Vinted', url: 'https://www.vinted.pl/items/1', worth: null } },
      { workId: 'w2', title: 'Tom 2', volume: 2, liveOffers: 0, cheapest: null },
    ],
  }, escapeHtml);
  assert.match(html, /<h3>Seria<\/h3><small>2 książki<\/small>/);
  assert.match(html, /W numeracji brakuje tomów: 3 /);
  assert.match(html, /brak ofert/);
  assert.match(seriesMarkup({ label: 'Pusta', books: [] }, escapeHtml), /nie ma jeszcze książek/);
});

test('watch: what the sniper follows and the alert switch, nothing before a choice', () => {
  assert.equal(watchMarkup({ phrases: 5, slots: 2, sniper: true }, false, 0), '');
  const on = watchMarkup({ phrases: 22, slots: 2, sniper: true }, true, 2);
  assert.match(on, /Snajper pilnuje 22 brakujących tytułów z Twoich serii, po 2 w każdym przebiegu/);
  assert.match(on, /data-my-series-alerts checked/);
  assert.match(watchMarkup({ phrases: 1, slots: 2, sniper: false }, false, 1), /Po włączeniu snajpera .* 1 brakującego tytułu/);
  assert.match(watchMarkup({ phrases: 0, slots: 2, sniper: true }, false, 1), /nie ma brakujących tytułów/);
});

test('recent: price, source and age of each new offer; a note when there is none', () => {
  const now = Date.parse('2026-11-28T12:00:00Z');
  assert.equal(agoText('2026-11-28T11:40:00Z', now), 'przed chwilą');
  assert.equal(agoText('2026-11-28T09:00:00Z', now), '3 godz. temu');
  assert.equal(agoText('2026-11-27T10:00:00Z', now), 'wczoraj');
  assert.equal(agoText('2026-11-24T10:00:00Z', now), '4 dni temu');
  const html = recentMarkup([{ title: 'Mort', label: 'Świat Dysku', url: 'https://www.vinted.pl/items/1', price: 1500, source: 'Vinted', firstSeenAt: '2026-11-28T09:00:00Z' }], escapeHtml, { now });
  assert.match(html, /Nowe w moich seriach <small>1 z 7 dni/);
  assert.match(html, /href="https:\/\/www\.vinted\.pl\/items\/1"/);
  assert.match(html, /15,00\s?zł<\/strong><\/a> <small>Vinted, 3 godz\. temu/);
  assert.match(recentMarkup([], escapeHtml), /nie pojawiła się żadna oferta/);
});

test('a book row: status buttons, the offer only while missing, the note', () => {
  const missing = bookRowMarkup({ workId: 'w1', title: 'Mort', volume: 4, liveOffers: 1, cheapest: { price: 1500, source: 'Vinted', url: 'https://www.vinted.pl/items/1', worth: null } }, escapeHtml);
  assert.match(missing, /data-status="missing"/);
  assert.match(missing, /t\. 4<\/span> Mort/);
  assert.match(missing, /15,00\s?zł/);
  assert.match(missing, /data-collection="owned" data-work-id="w1" aria-pressed="false">Mam/);
  const owned = bookRowMarkup({ workId: 'w1', title: 'Mort', status: 'owned', note: 'twarda', cheapest: { price: 1500, source: 'Vinted', url: 'x' } }, escapeHtml);
  assert.match(owned, /data-status="owned"/);
  assert.match(owned, /Mort <small class="my-series-note">twarda<\/small>/);
  assert.match(owned, /data-state="owned">Masz/);
  assert.doesNotMatch(owned, /15,00/);
  assert.match(owned, /data-collection="owned" data-work-id="w1" aria-pressed="true"/);
});

test('progress, filter and the missing list', () => {
  const progress = { total: 4, owned: 1, ordered: 1, skipped: 1, missing: 2, percent: 50, finishCost: 1500, missingWithOffer: 1, missingWithoutOffer: 1 };
  const html = progressMarkup(progress, 'Seria', escapeHtml);
  assert.match(html, /<progress max="100" value="50" aria-label="Seria: 50% w kolekcji">/);
  assert.match(html, /<b>2 z 4<\/b> \(50%\), w tym 1 w drodze; 1 pomijasz\. Dokończenie: 15,00\s?zł za 1 książkę z ofertą, 1 bez oferty\./);
  assert.match(progressMarkup({ ...progress, missing: 0 }, 'Seria', escapeHtml), /Komplet!/);
  assert.equal(progressMarkup({ total: 0 }, 'Seria', escapeHtml), '');
  assert.match(filterMarkup('missing'), /data-my-series-filter="missing" aria-pressed="true">Brakuje/);
  const series = {
    label: 'Świat Dysku',
    progress,
    books: [
      { title: 'Kolor magii', volume: 1, status: 'owned' },
      { title: 'Blask fantastyczny', volume: 2, cheapest: { price: 500, source: 'Vinted' } },
      { title: 'Mort', volume: null, cheapest: null },
    ],
  };
  assert.match(missingListText(series), /^Świat Dysku — brakuje 2 z 4:\n- t\. 2 Blask fantastyczny — od 5,00\s?zł \(Vinted\)\n- Mort — brak ofert$/);
  assert.equal(missingListText({ label: 'X', books: [{ title: 'A', status: 'owned' }] }), 'X: komplet.');
});

test('CSV of the collection: one row per book, Polish decimals, quoted cells', () => {
  const csv = collectionCsv([
    {
      label: 'Świat; Dysku',
      books: [
        { title: 'Mort', volume: 4, status: 'owned', note: 'twarda "1"' },
        { title: 'Blask', volume: null, status: null, cheapest: { price: 1550, source: 'Vinted', url: 'https://www.vinted.pl/items/1' } },
      ],
    },
  ]);
  assert.equal(
    csv,
    'Seria;Tom;Tytuł;Stan;Notatka;Najtańsza oferta (zł);Źródło;Link\r\n' +
      '"Świat; Dysku";4;Mort;mam;"twarda ""1""";;;\r\n' +
      '"Świat; Dysku";;Blask;brakuje;;15,50;Vinted;https://www.vinted.pl/items/1',
  );
});

test('a row shows the owner target while missing and a note button once it has a status', () => {
  const missing = bookRowMarkup({ workId: 'w1', title: 'Mort', target: 1200, cheapest: null }, escapeHtml);
  assert.match(missing, /Mort <small>cel ≤ 12,00\s?zł<\/small>/);
  assert.doesNotMatch(missing, /data-collection-note/);
  const owned = bookRowMarkup({ workId: 'w1', title: 'Mort', status: 'owned', note: 'twarda' }, escapeHtml);
  assert.match(owned, /data-collection-note="w1">Zmień notatkę/);
  assert.match(bookRowMarkup({ workId: 'w1', title: 'Mort', status: 'ordered' }, escapeHtml), /data-collection-note="w1">Notatka/);
  assert.match(seriesMarkup({ label: 'S', books: [{ workId: 'w1', title: 'Mort' }], progress: { total: 1, owned: 0, ordered: 0, skipped: 0, missing: 1, percent: 0, finishCost: 0, missingWithOffer: 0, missingWithoutOffer: 1 } }, escapeHtml), /data-my-series-target="S"/);
});

import { mySeriesMarkup } from './deals.js';

test('a deal of my series says where the book is missing; other deals say nothing', () => {
  assert.equal(mySeriesMarkup({}, escapeHtml), '');
  assert.equal(
    mySeriesMarkup({ mySeries: ['Świat <Dysku>', 'Pratchett'] }, escapeHtml),
    '<small class="deal-series">★ Brakuje w serii „Świat &#60;Dysku&#62;”, „Pratchett”</small>',
  );
});

test('suggestions from the catalogue: volume, title, one button each and all at once', () => {
  assert.equal(candidatesMarkup({ label: 'S', candidates: [] }, escapeHtml), '');
  const html = candidatesMarkup({ label: 'Świat Dysku', candidates: [{ workId: 'w4', title: 'Mort', volume: 4 }, { workId: 'w5', title: 'Eryk', volume: null }] }, escapeHtml);
  assert.match(html, /W katalogu jest jeszcze 2 książki z tej serii/);
  assert.match(html, /t\. 4<\/span> Mort<\/span><button type="button" class="link-button" data-candidate-add="w4" data-candidate-series="Świat Dysku">Dodaj do serii/);
  assert.match(html, /data-candidate-all="Świat Dysku">Dodaj wszystkie \(2\)/);
});

test('sellers with several missing books: name or id, count, total, a link per book', () => {
  assert.equal(sellersMarkup([], escapeHtml), '');
  const html = sellersMarkup([{ source: 'Vinted', sellerId: '123', sellerName: null, total: 2000, books: [{ title: 'Mort', price: 900, url: 'https://www.vinted.pl/items/1' }, { title: 'Eryk', price: 1100, url: 'https://www.vinted.pl/items/2' }] }], escapeHtml);
  assert.match(html, /<b>Vinted · sprzedawca 123<\/b> — 2 brakujące, razem 20,00\s?zł/);
  assert.match(html, /href="https:\/\/www\.vinted\.pl\/items\/1"/);
});

test('the star of a missing book, none once collected; the deal says „najbardziej chcesz”', () => {
  const missing = bookRowMarkup({ workId: 'w1', title: 'Mort', priority: true, cheapest: null }, escapeHtml);
  assert.match(missing, /data-priority-book/);
  assert.match(missing, /data-priority="w1" aria-pressed="true" aria-label="Najbardziej chcę: Mort" title="Najbardziej chcę">★/);
  assert.match(bookRowMarkup({ workId: 'w1', title: 'Mort', cheapest: null }, escapeHtml), /aria-pressed="false"[^>]*>☆/);
  const owned = bookRowMarkup({ workId: 'w1', title: 'Mort', priority: true, status: 'owned' }, escapeHtml);
  assert.doesNotMatch(owned, /data-priority/);
  assert.match(filterMarkup('priority'), /data-my-series-filter="priority" aria-pressed="true">★ Najbardziej chcę/);
  assert.match(mySeriesMarkup({ mySeries: ['S'], myPriority: true }, escapeHtml), /· <b>najbardziej chcesz<\/b>/);
});

test('a canon volume: number, titles, its catalogue books or none, status buttons by volume', () => {
  const missing = volumeRowMarkup({ volume: 7, title: 'Legion', originalTitle: 'Legion', works: [], status: null, cheapest: null, liveOffers: 0 }, 'Herezja Horusa', escapeHtml);
  assert.match(missing, /<span class="label-market-volume">t\. 7<\/span> Legion <small>\(Legion\)<\/small>/);
  assert.match(missing, /nie ma w katalogu — snajper szuka tego tytułu/);
  assert.match(missing, /data-volume-status="owned" data-volume="7" data-volume-label="Herezja Horusa" aria-pressed="false">Mam/);
  assert.doesNotMatch(missing, /data-volume-priority/);
  const two = volumeRowMarkup({ volume: 1, title: 'Wywyższenie Horusa', originalTitle: null, works: [{ workId: 'a', title: 'Czas Horusa' }, { workId: 'b', title: 'Wywyższenie Horusa' }], status: null, cheapest: { price: 2000, source: 'Vinted', url: 'https://www.vinted.pl/items/1', worth: null }, liveOffers: 3, priority: true }, 'H', escapeHtml);
  assert.match(two, /w katalogu: Czas Horusa <button type="button" class="link-button my-series-unassign" data-canon-unassign="a" data-volume-label="H"[^>]*>nie ten tom<\/button> · Wywyższenie Horusa/);
  assert.match(two, /20,00\s?zł/);
  assert.match(two, /data-priority-book/);
  const owned = volumeRowMarkup({ volume: 1, title: 'W', works: [{ workId: 'a', title: 'W' }], status: 'owned', note: 'twarda' }, 'H', escapeHtml);
  assert.match(owned, /data-state="owned">Masz/);
  assert.match(owned, /data-volume-note="1" data-volume-label="H">Zmień notatkę/);
});

test('the matching proposal and the editor with a ready list', () => {
  const proposal = {
    label: 'H',
    changes: 2,
    volumes: [
      { volume: 1, title: 'Wywyższenie Horusa', works: [{ workId: 'a', title: 'Czas Horusa', by: 'original', inLabel: true, currentVolume: null }] },
      { volume: 7, title: 'Legion', works: [] },
    ],
    unmatched: [{ workId: 'z', title: 'z cyklu Herezja Horusa', volume: null }],
  };
  const html = proposalMarkup(proposal, escapeHtml);
  assert.match(html, /Dopasowanie: 1 z 2 tomów ma książkę w katalogu/);
  assert.match(html, /data-canon-apply="H">Zastosuj dopasowanie \(2 zmiany\)/);
  assert.match(html, /<b>t\. 1<\/b> Wywyższenie Horusa ← Czas Horusa <small>\(tytuł oryginalny, było t\. —\)<\/small>/);
  assert.match(html, /Bez książki w katalogu \(1\): t\. 7 Legion/);
  assert.match(html, /Książki etykiety bez tomu na liście \(1\): z cyklu Herezja Horusa/);
  const editor = canonEditorMarkup({ label: 'Herezja Horusa', text: '', volumes: 0, presets: [{ id: 'hh', name: 'Herezja Horusa (47 powieści)', source: 'lista od właściciela', volumes: 47, suggested: true }, { id: 'wh', name: 'Warhammer', source: 'x', volumes: 93, suggested: false }], proposal: null }, escapeHtml);
  assert.match(editor, /gotowa lista tej serii: <b>Herezja Horusa \(47 powieści\)<\/b>/);
  assert.match(editor, /<option value="hh" selected>Herezja Horusa \(47 powieści\) — dla tej etykiety<\/option><option value="wh">Warhammer<\/option>/);
  assert.match(editor, /data-canon-preset="Herezja Horusa">Wstaw wybraną do pola/);
  const outside = proposalMarkup({ label: 'H', changes: 1, volumes: [{ volume: 17, title: 'Imperium', works: [{ workId: 'imp', title: 'Imperium : księga druga', by: 'original', inLabel: false, currentVolume: null }] }], unmatched: [] }, escapeHtml);
  assert.match(outside, /1 książka spoza etykiety pasuje/);
  assert.match(outside, /<input type="checkbox" data-canon-take="imp" checked> <span>Imperium : księga druga <small>\(tytuł oryginalny, dojdzie do etykiety\)/);
  assert.match(outside, /<details open>/);
  const rows = canonRowsMarkup([{ volume: 1, section: 'Gotrek i Felix', title: 'A', works: [] }, { volume: 2, section: 'Gotrek i Felix', title: 'B', works: [] }, { volume: 3, section: 'Trylogia Sigmara', title: 'C', works: [] }], 'W', escapeHtml);
  assert.equal(rows.match(/my-series-section/g).length, 2);
  assert.match(rows, /<h4>Trylogia Sigmara<\/h4><\/li><li class="label-market-row my-series-book my-series-volume"/);
  assert.match(editor, /<textarea name="text" rows="10" spellcheck="false"><\/textarea>/);
  assert.match(missingListText({ label: 'H', progress: { total: 2 }, canon: [{ volume: 7, title: 'Legion', works: [], status: null, cheapest: null }, { volume: 1, title: 'W', works: [{}], status: 'owned' }] }), /- t\. 7 Legion — nie ma w katalogu/);
});

test('progress of a series with a canon counts volumes', () => {
  const html = progressMarkup({ total: 47, owned: 2, ordered: 0, skipped: 0, missing: 45, percent: 4, finishCost: 156740, missingWithOffer: 37, missingWithoutOffer: 8 }, 'H', escapeHtml, { volumes: true });
  assert.match(html, /za 37 tomów z ofertą, 8 bez oferty/);
});

test('„Inne”: each book with a choice of volume, „Inne” by default', () => {
  const html = otherMarkup([{ workId: 'klam', title: 'Kłamliwi Bogowie', cheapest: null }], [{ volume: 1, title: 'Wywyższenie' }, { volume: 2, title: 'Fałszywi <Bogowie>' }], 'H', escapeHtml);
  assert.match(html, /<h4>Inne \(1\)/);
  assert.match(html, /<select data-canon-assign="klam" data-volume-label="H"><option value="">— zostaw w „Inne” —<\/option><option value="1">t\. 1 Wywyższenie<\/option><option value="2">t\. 2 Fałszywi &#60;Bogowie&#62;<\/option><\/select><\/label><\/li>/);
});
