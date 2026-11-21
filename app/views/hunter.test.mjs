import assert from 'node:assert/strict';
import test from 'node:test';

import { huntLiquidityLabel, hunterResultMarkup, hunterUrl, shelfPriceParam } from './hunter.js';

const escapeHtml = (value) => String(value).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const money = (grosze) => `${grosze / 100} zł`;
const render = (result) => hunterResultMarkup(result, { escapeHtml, money });
const found = (extra) => ({
  found: true,
  isbn: '9788373196032',
  edition: { id: 'e', title: 'Mort <1>', authors: ['Terry Pratchett'], publisher: 'Prószyński', year: 2001 },
  value: { estimate: 4000, low: 3500, high: 4500, confidence: 'medium', confidenceLabel: 'średnia' },
  liquidity: { chance: 0.28, medianDays: 57, level: 'fast', sales: 4, live: 3 },
  listed: { count: 3, cheapest: 2000 },
  price: 1500,
  verdict: { verdict: 'warto', label: 'Warto: wyraźnie poniżej wyceny', ratio: 0.38 },
  caution: null,
  ...extra,
});

test('shelf price and the request address', () => {
  assert.equal(shelfPriceParam('15.50'), '15,50');
  assert.equal(shelfPriceParam(' 15,00 '), '15,00');
  assert.equal(shelfPriceParam(''), null);
  assert.equal(shelfPriceParam('abc'), null);
  assert.equal(shelfPriceParam('0'), null);
  assert.equal(hunterUrl(' 978-83 ', '15,00'), '/api/hunter?isbn=978-83&price=15%2C00');
  assert.equal(hunterUrl('9788373196032', ''), '/api/hunter?isbn=9788373196032');
});

test('a found book shows the verdict in text and icon, the valuation, sales chance and listings', () => {
  const html = render(found());
  assert.match(html, /hunter-verdict is-good/);
  assert.match(html, /Warto brać/);
  assert.match(html, /cena to 38% wyceny/);
  assert.match(html, /aria-hidden="true">✔</);
  assert.match(html, /Mort &#60;1&#62;/);
  assert.match(html, /Terry Pratchett · Prószyński · 2001/);
  assert.match(html, /<b>40 zł<\/b>[\s\S]*35–45 zł[\s\S]*wiarygodność średnia/);
  assert.match(html, /28% szans na sprzedaż w 30 dni · schodzi szybko · zwykle ~57 dni/);
  assert.match(html, /3 oferty, najtańsza 20 zł/);
});

test('verdict tones: expensive is bad, borderline is a warning, no price asks for one', () => {
  const tone = (verdict) => render(found({ verdict: { verdict, label: 'x', ratio: 1.2 } }));
  assert.match(tone('drogo'), /is-bad/);
  assert.match(tone('drogo'), />Drogo</);
  assert.match(tone('granica'), /is-warn/);
  assert.match(tone('raczej_tak'), /is-good/);
  assert.match(render(found({ price: null, verdict: null })), /Wpisz cenę z półki/);
});

test('caution, empty valuation and no listings are said in Polish', () => {
  assert.match(render(found({ caution: 'low_confidence' })), /Wycena jest niepewna/);
  const none = render(found({ value: null, verdict: null, caution: 'no_valuation', listed: { count: 0, cheapest: null } }));
  assert.match(none, /Brak wiarygodnej wyceny/);
  assert.match(none, /<b>brak<\/b>/);
  assert.match(none, /brak ofert/);
});

test('unknown and invalid ISBN, and outside strings are escaped', () => {
  assert.match(render({ found: false, reason: 'not_in_catalogue', isbn: '9780306406157' }), /Tej książki nie ma w katalogu — dodaj ISBN w Weryfikacji\./);
  assert.match(render({ found: false, reason: 'invalid_isbn', isbn: null }), /To nie wygląda na ISBN\./);
  assert.doesNotMatch(render(found({ edition: { title: '<img onerror=x>', authors: ['<b>'], publisher: null, year: null } })), /<img|<b>(?!4)/);
  assert.equal(render(null), '');
  assert.equal(huntLiquidityLabel(null), '');
  assert.match(huntLiquidityLabel({ chance: 0.1, medianDays: 400, level: 'slow' }), /schodzi wolno · zwykle ponad rok/);
});
