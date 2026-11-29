import assert from 'node:assert/strict';
import test from 'node:test';

import { alertMarkup, inflowGridMarkup, inflowState, isbnLabel, sniperStatusLabel, streamLabel, trialsLabel } from './sniper.js';

test('the stream line says what the newest listings gave the batch', () => {
  assert.equal(streamLabel(null), '');
  assert.equal(streamLabel({ listings: 87, pages: 1, phrases: ['Mort Pratchett', 'Legion'], error: null }), ' · strumień (co 5 min): 87 nowych ogłoszeń książek, 2 z katalogu (Mort Pratchett, Legion)');
  assert.equal(streamLabel({ listings: 5, pages: 1, phrases: ['A', 'B', 'C', 'D'], error: null }), ' · strumień (co 5 min): 5 nowych ogłoszeń książek, 4 z katalogu (A, B, C…)');
  assert.equal(streamLabel({ listings: 0, pages: 0, phrases: [], error: 'SOURCE_HTTP_429' }), ' · strumień nowych ogłoszeń nie odpowiedział');
  assert.equal(streamLabel({ listings: 9, pages: 1, phrases: ['A'], error: null, pending: ['A', 'B'] }), ' · strumień (co 5 min): 9 nowych ogłoszeń książek, 1 z katalogu (A), 2 czeka na skan');
  assert.equal(streamLabel({ listings: 0, pages: 0, phrases: [], error: 'X', pending: ['A'] }), ' · strumień nowych ogłoszeń nie odpowiedział, 1 czeka na skan');
});
import { marketRowMarkup, marketSummary } from './market.js';
import { liquidityLabel } from './deals.js';

const escapeHtml = (value) => String(value).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const money = (grosze) => `${(grosze / 100).toFixed(2).replace('.', ',')} zł`;
const now = new Date('2026-11-20T12:00:00Z');

test('the sniper status says whether it runs, what it watches and when it runs next', () => {
  assert.equal(sniperStatusLabel({ enabled: false, targets: 40 }), 'Wyłączony. Obserwowałby 40 książek z najlepszym obrotem.');
  assert.match(sniperStatusLabel({ enabled: true, schedulerOff: true, targets: 40 }), /automatyczne skany są wyłączone/);
  assert.match(sniperStatusLabel({ enabled: true, targets: 0 }), /nie ma jeszcze książek/);
  const running = sniperStatusLabel(
    { enabled: true, targets: 40, batch: 10, everyMinutes: 20, lastRunAt: '2026-11-20T11:50:00Z', lastResult: 'ok', lastPhrases: Array(10).fill('x'), nextRunAt: Date.parse('2026-11-20T12:10:00Z') },
    now,
  );
  assert.match(running, /^Obserwuje 40 książek, po 10 na przebieg, co 20 min · ostatnio \d\d:50 \(10 fraz\) · następnie \d\d:10$/);
});

test('an alert shows the saving, price, worth and sale chance; a gone offer says so', () => {
  const item = { offerId: 'o1', title: 'Mort <Pratchett>', source: 'Vinted', url: 'https://example.test/o1', price: 2500, worth: 8400, saving: 5900, chance: 0.32, alertedAt: '2026-11-20T11:00:00Z', seen: false, gone: false, currentPrice: 2500 };
  const html = alertMarkup(item, { escapeHtml, money, now });
  assert.match(html, /is-new/);
  assert.match(html, /<strong>−59 zł<\/strong> za 25,00 zł · warta ~84 zł · 32% w 30 dni/);
  assert.match(html, /data-alert-open="o1"/);
  assert.doesNotMatch(html, /<Pratchett>/);
  const gone = alertMarkup({ ...item, seen: true, gone: true }, { escapeHtml, money, now });
  assert.match(gone, /już niedostępna/);
  assert.doesNotMatch(gone, /Nowa/);
  assert.match(alertMarkup({ ...item, currentPrice: 3000 }, { escapeHtml, money, now }), /teraz 30,00 zł/);
});

test('a price alarm of a collection volume shows the volume and the owner’s price instead of the valuation', () => {
  const item = { offerId: 'o2', title: 'Nemezis', source: 'Vinted', url: 'https://example.test/o2', price: 2200, worth: 2500, saving: 300, chance: 0.3, alertedAt: '2026-11-20T11:00:00Z', seen: false, gone: false, currentPrice: 2200, alarm: { maxPrice: 2500, label: 't. 13 Nemezis <Horus>' } };
  const html = alertMarkup(item, { escapeHtml, money, now });
  assert.match(html, /<strong>★ t\. 13 Nemezis &#60;Horus&#62;<\/strong> za 22,00 zł · Twoja cena do 25,00 zł/);
  assert.doesNotMatch(html, /warta/);
});

test('liquidity reads as words, a share and the usual time to a sale', () => {
  assert.equal(liquidityLabel({ level: 'fast', chance: 0.312, medianDays: 57 }), 'schodzi szybko · 31% szans na sprzedaż w 30 dni · zwykle ~57 dni');
  assert.equal(liquidityLabel({ level: 'slow', chance: 0.05, medianDays: 365 }), 'schodzi wolno · 5% szans na sprzedaż w 30 dni · zwykle ponad rok');
  assert.equal(liquidityLabel(null), '');
});

test('a market row shows value, range, liquidity, record and turnover', () => {
  const item = {
    editionId: 'e', workId: 'w', title: 'Mort', authors: ['Pratchett, Terry (1948-2015)'], publisher: 'Prószyński', year: 1996,
    value: 27000, low: 23000, high: 31000, confidence: 'medium', confidenceLabel: 'średnia', turnover: 8300, cover: null,
    liquidity: { level: 'fast', chance: 0.31, medianDays: 57, sales: 1, listings: 2, live: 1 },
  };
  const html = marketRowMarkup(item, { escapeHtml });
  for (const text of ['~270 zł', '230–310 zł', 'średnia', 'obrót ~83 zł', 'Terry Pratchett · Prószyński · 1996', 'sprzedane 1 z 2 na Vinted · 1 egzemplarz w sprzedaży', 'data-market-work="w"'])
    assert.ok(html.includes(text), text);
  assert.match(marketRowMarkup({ ...item, liquidity: { ...item.liquidity, listings: 0, sales: 0, live: 0 } }, { escapeHtml }), /bez ofert na Vinted/);
  assert.equal(
    marketSummary({ total: 134, market: { listings: 2364, sales: 151, chance: 0.176 } }),
    '134 wydań z wyceną. Na Vinted 2364 ofert tych wydań, 151 sprzedanych — przeciętny egzemplarz ma 18% szans na sprzedaż w 30 dni.',
  );
});

test('the adaptive switch needs a profile that differs between hours; otherwise it says there is too little data', () => {
  assert.equal(inflowState({ adaptive: false }).kind, 'off');
  assert.equal(inflowState({ adaptive: true, profile: null }).kind, 'flat');
  const flat = { enough: false, offers: 10, spanDays: 2, intervals: Array(168).fill(20) };
  assert.match(inflowState({ adaptive: true, profile: flat }).text, /Za mało danych — odstęp jak zwykle/);
  assert.equal(inflowState({ adaptive: true, profile: { ...flat, enough: true } }).kind, 'flat');
  const scanned = inflowState({ adaptive: true, profile: { ...flat, enough: false, reason: 'coverage' } });
  assert.equal(scanned.kind, 'flat');
  assert.match(scanned.text, /Za mało skanów w różnych porach — snajper działa jak zwykle/);
  const intervals = Array.from({ length: 168 }, (_, slot) => (slot % 24 >= 8 ? 15 : 60));
  const ready = inflowState({ adaptive: true, profile: { enough: true, offers: 900, spanDays: 27.6, intervals } });
  assert.equal(ready.kind, 'ready');
  assert.match(ready.text, /900 ofert z 28 dni/);
});

test('the inflow grid has 7 rows of 24 hours, Monday first, with the interval as text', () => {
  const intervals = Array.from({ length: 168 }, (_, slot) => (slot === 24 + 9 ? 15 : slot === 0 ? 60 : 20));
  const html = inflowGridMarkup(intervals, 20);
  assert.equal((html.match(/<tr>/g) || []).length, 8);
  assert.equal((html.match(/<td class="inflow-/g) || []).length, 168);
  assert.match(html, /<th scope="row">Pn<\/th>/);
  assert.ok(html.includes('<td class="inflow-fast" title="poniedziałek 9:00 — co 15 min">15</td>'));
  assert.ok(html.includes('<td class="inflow-slow" title="niedziela 0:00 — co 60 min">60</td>'));
});

test('the status says how many editions are searched by ISBN and how many wait', () => {
  assert.equal(isbnLabel(null), '');
  assert.equal(isbnLabel({ inRotation: 0, waiting: 0 }), '');
  assert.equal(isbnLabel({ inRotation: 612, waiting: 0 }), ' · wydań wyszukiwanych po ISBN: 612');
  assert.equal(isbnLabel({ inRotation: 612, waiting: 120 }), ' · wydań wyszukiwanych po ISBN: 612, 120 czeka na ponowienie');
});

test('the trial phrases of the discoverer show candidates, assigned and dropped, and nothing without candidates', () => {
  assert.equal(trialsLabel(null), '');
  assert.equal(trialsLabel({ candidates: 0, tried: 0, assigned: 0, dropped: 0 }), '');
  assert.equal(trialsLabel({ candidates: 4, tried: 3, assigned: 2, dropped: 0 }), ' · próbne frazy z odkrywcy: 4 kandydatów, 2 z przypisaniem');
  assert.equal(trialsLabel({ candidates: 4, tried: 3, assigned: 2, dropped: 1 }), ' · próbne frazy z odkrywcy: 4 kandydatów, 2 z przypisaniem, 1 odpuszczone');
});
