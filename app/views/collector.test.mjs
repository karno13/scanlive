import assert from 'node:assert/strict';
import test from 'node:test';

import {
  collectionMarkup,
  drawerMarkup,
  photoSize,
  groupsOf,
  fairMarkup,
  fairText,
  historyMarkup,
  monthsChart,
  huntMarkup,
  missingText,
  newCollectionMarkup,
  offersMarkup,
  progressBar,
  readingHistoryMarkup,
  readingPanelMarkup,
  readingSectionMarkup,
  readingStripMarkup,
  readingYearMarkup,
  yearPaceText,
  ringMarkup,
  starsMarkup,
  streakLineMarkup,
  shelfMarkup,
  tabsMarkup,
  tileMarkup,
  unassignedMarkup,
  volumeFormMarkup,
} from './collector.js';

const escapeHtml = (value) => String(value).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const totals = (extra = {}) => ({ volumes: 4, owned: 1, ordered: 1, missing: 2, skipped: 0, percent: 50, complete: false, finishCost: 4000, missingWithOffer: 1, missingNotInCatalogue: 1, shelfValue: 3000, spent: 2500, copies: 2, ...extra });
const volume = (extra = {}) => ({ id: 'v1', number: 3, title: 'Nekropolia', originalTitle: 'Necropolis', aliases: [], section: 'Duchy Gaunta', state: 'missing', priority: false, skipped: false, maxPrice: null, note: null, works: [{ workId: 'w', title: 'Nekropolia', by: 'title' }], cover: null, copies: [], cheapest: { price: 2500, source: 'Vinted', url: 'https://www.vinted.pl/items/1', worth: 4000, saving: 1500 }, liveOffers: 3, worth: 4000, ...extra });

test('the ring is SVG with the percent and no inline style', () => {
  const html = ringMarkup(75);
  assert.match(html, /<svg class="collector-ring"[^>]*role="img" aria-label="75% kolekcji">/);
  assert.match(html, /stroke-dasharray="122\.5 163\.4"/);
  assert.match(html, /<text[^>]*>75%<\/text>/);
  assert.doesNotMatch(html, /style=/);
  assert.match(ringMarkup(100), /is-complete/);
});

test('the shelf: totals, a card per collection with its next missing volume, and „Nowa kolekcja”', () => {
  const html = shelfMarkup(
    {
      collections: [
        { id: 'a', name: 'Duchy <Gaunta>', totals: totals(), covers: ['/api/image?u=1'], next: { number: 3, title: 'Nekropolia', price: 2500, saving: 1500 } },
        { id: 'b', name: 'Komplet', totals: totals({ complete: true, percent: 100, owned: 4, ordered: 0, missing: 0 }), covers: [], next: null },
      ],
      presets: [],
    },
    escapeHtml,
  );
  assert.match(html, /<h2>5 tomów na półce<\/h2>/);
  assert.match(html, /2 kolekcje · 8 tomów na listach · <b>1 skompletowana<\/b>/);
  assert.match(html, /data-collector-open="a"><span class="collector-mosaic"><span class="collector-mosaic-cell"><img class="collector-cover-img" src="\/api\/image\?u=1"/);
  assert.match(html, /Duchy &#60;Gaunta&#62;/);
  assert.match(html, /Najbliższy brak: <b>t\. 3 Nekropolia<\/b> od 25,00\s?zł <span class="collector-saving">taniej o 15,00\s?zł/);
  assert.match(html, /collector-card is-complete" data-collector-open="b"/);
  assert.match(html, /data-collector-new/);
});

test('a tile: missing greyed with its price, owned with a tick, on its way, wanted most', () => {
  const missing = tileMarkup(volume({ priority: true }), escapeHtml);
  assert.match(missing, /class="collector-tile is-missing" data-state="missing" data-priority/);
  assert.match(missing, /<span class="collector-cover-blank" aria-hidden="true">3<\/span>/);
  assert.match(missing, /collector-tile-price is-deal">25,00\s?zł/);
  assert.match(missing, /aria-label="t\. 3 Nekropolia, Brakuje, od 25,00\s?zł"/);
  const owned = tileMarkup(volume({ state: 'owned', cover: '/api/image?u=2', copies: [{}, {}] }), escapeHtml);
  assert.match(owned, /is-owned" aria-hidden="true">✓/);
  assert.match(owned, /is-copies">×2/);
  assert.doesNotMatch(owned, /collector-tile-price/);
  assert.match(tileMarkup(volume({ state: 'ordered' }), escapeHtml), /is-ordered">w drodze/);
  assert.match(tileMarkup(volume({ works: [], cheapest: null }), escapeHtml), /is-none">szukam/);
});

test('a collection: ring, numbers, filter, sections with their own count, the complete moment', () => {
  const detail = { id: 's', name: 'Warhammer 40k', totals: totals(), volumes: [volume({ id: 'a', number: 1, state: 'owned' }), volume({ id: 'b', number: 2 }), volume({ id: 'c', number: 3, section: 'Mroczne Imperium' })] };
  const html = collectionMarkup(detail, 'missing', escapeHtml);
  assert.match(html, /<h2>Warhammer 40k<\/h2><p class="collector-sub">2 z 4 tomów/);
  assert.match(html, /dokończenie <b>40,00\s?zł<\/b> \(1 z ofertą, 1 szukam\)/);
  assert.match(html, /<h3 class="collector-section">Duchy Gaunta <small>1 z 2<\/small><\/h3>/);
  assert.match(html, /<h3 class="collector-section">Mroczne Imperium <small>0 z 1<\/small><\/h3>/);
  assert.match(html, /data-collector-filter="missing" aria-pressed="true"/);
  assert.match(html, /class="collector-walls" data-filter="missing"/);
  assert.doesNotMatch(html, /collector-complete/);
  assert.match(collectionMarkup({ ...detail, totals: totals({ complete: true, volumes: 4 }) }, 'all', escapeHtml), /Seria skompletowana — 4 z 4!/);
});

test('the drawer: quick actions, the offer to buy, copies, catalogue books, the form of a copy', () => {
  const html = drawerMarkup(
    volume({ copies: [{ id: 'c1', status: 'ordered', condition: 'very_good', pricePaid: 2000, acquiredOn: '2026-11-20', source: 'Vinted', note: null }] }),
    escapeHtml,
  );
  assert.match(html, /<p class="collector-kicker">Tom 3 · Duchy Gaunta<\/p><h3>Nekropolia<\/h3><p class="collector-sub">Necropolis<\/p>/);
  assert.match(html, /data-quick="owned">Mam ten tom/);
  assert.match(html, /href="https:\/\/www\.vinted\.pl\/items\/1"[^>]*>Kup od 25,00\s?zł<\/a>/);
  assert.match(html, /taniej o 15,00\s?zł/);
  assert.match(html, /<b>W drodze<\/b> · bardzo dobry · 20,00\s?zł · 2026-11-20 · Vinted/);
  assert.match(html, /data-copy-arrived="c1">Dotarła/);
  assert.match(html, /Nekropolia <small>po tytule<\/small><\/span><button type="button" class="link-button" data-work-exclude="w">To nie ten tom/);
  assert.match(html, /<select name="condition"><option value="">—<\/option><option value="new">nowa<\/option>/);
  assert.match(drawerMarkup(volume({ works: [], cheapest: null }), escapeHtml), /Tego tomu nie ma jeszcze w katalogu/);
});

test('the new collection form and the missing list', () => {
  const form = newCollectionMarkup([{ id: 'hh', name: 'Herezja Horusa (47 powieści)', volumes: 47 }], escapeHtml, [{ label: 'Świat <Dysku>', works: 45 }]);
  assert.match(form, /data-collector-from-label="Świat &#60;Dysku&#62;">Świat &#60;Dysku&#62; <small>45<\/small><\/button>/);
  assert.doesNotMatch(newCollectionMarkup([], escapeHtml), /collector-from-label/);
  assert.match(form, /<option value="hh">Herezja Horusa \(47 powieści\) · 47 tomów<\/option>/);
  assert.match(form, /<textarea name="text"/);
  const detail = { name: 'WH', totals: totals(), volumes: [volume(), volume({ number: 4, title: 'X', originalTitle: null, cheapest: null }), volume({ number: 1, state: 'owned' })] };
  assert.equal(missingText(detail), 'WH — brakuje 2 z 4:\n- t. 3 Nekropolia (Necropolis) — od 25,00 zł (Vinted)\n- t. 4 X — brak ofert');
});

test('offers of a volume: photo, link, price, availability, edition; pick a cover or go back to the automatic one', () => {
  const html = offersMarkup(
    {
      coverOfferId: 'b',
      items: [
        { offerId: 'a', source: 'Vinted', title: 'Nekropolia Abnett', url: 'https://www.vinted.pl/items/1', price: 2500, availability: 'available', buyable: true, condition: 'good', image: '/api/image?u=x&thumb=1', edition: 'Nekropolia (Copernicus)', work: 'Nekropolia', cover: false },
        { offerId: 'b', source: 'Empik', title: 'Nekropolia', url: 'https://www.empik.com/x', price: null, availability: 'sold', buyable: false, condition: 'unknown', image: '/api/image?u=y&thumb=1', edition: 'Nekropolia', work: 'Nekropolia', cover: true },
      ],
    },
    escapeHtml,
  );
  assert.match(html, /2 oferty, 1 do kupienia/);
  assert.match(html, /data-cover-reset>Przywróć automatyczną/);
  assert.match(html, /<a href="https:\/\/www\.vinted\.pl\/items\/1"[^>]*>Nekropolia Abnett<\/a><small>Vinted · <b>25,00\s?zł<\/b> · dostępna · dobry<\/small><small>Nekropolia \(Copernicus\) · książka: Nekropolia<\/small>/);
  assert.match(html, /data-cover-offer="a">Ustaw jako okładkę/);
  assert.match(html, /collector-offer-row is-gone is-cover/);
  assert.match(html, /okładka ✓/);
  assert.match(offersMarkup({ items: [] }, escapeHtml), /Żadna oferta nie jest podpięta/);
});

test('label books without a volume: a choice of volume and „Nie należy”', () => {
  assert.equal(unassignedMarkup([], [], escapeHtml), '');
  const html = unassignedMarkup([{ workId: 'k', title: 'Kłamliwi Bogowie', label: 'Herezja Horusa', cover: null, liveOffers: 3, cheapest: { price: 2000, source: 'Vinted', url: 'https://www.vinted.pl/items/9' } }], [{ id: 'v2', number: 2, title: 'Fałszywi Bogowie' }], escapeHtml);
  assert.match(html, /<details class="collector-unassigned" open><summary><h3 class="collector-section">Z etykiety, bez tomu <small>1 — przypisz/);
  assert.match(html, /<b>Kłamliwi Bogowie<\/b><small>etykieta „Herezja Horusa” · <a href="https:\/\/www\.vinted\.pl\/items\/9"[^>]*>od 20,00\s?zł \(Vinted\)<\/a><\/small>/);
  assert.match(html, /data-work-offers="k" aria-expanded="false">Oferty \(3\)<\/button>/);
  assert.match(html, /<div class="collector-work-offers" data-work-offers-box="k" hidden><\/div>/);
  const offer = { offerId: 'a', source: 'Vinted', title: 'X', url: 'https://www.vinted.pl/items/1', price: 100, availability: 'available', buyable: true, condition: 'good', image: '/api/image?u=x', edition: 'X', work: 'X', cover: false };
  const plain = offersMarkup({ items: [offer] }, escapeHtml, { covers: false });
  assert.doesNotMatch(plain, /data-cover-offer/);
  assert.match(plain, /Otwórz ogłoszenie, żeby sprawdzić, który to tom/);
  assert.match(html, /<select data-assign-work="k"><option value="">Przypisz do tomu…<\/option><option value="v2">t\. 2 Fałszywi Bogowie<\/option><\/select>/);
  assert.match(html, /data-ignore-work="k">Nie należy/);
});

test('the builder: sub-series with their controls, an add tile per sub-series, tiles open the editor', () => {
  const detail = { id: 's', name: 'Gaunt', description: null, totals: totals(), sections: ['Duchy Gaunta', 'Pusta'], unassigned: [], volumes: [volume({ id: 'a', number: 1, section: 'Duchy Gaunta' }), volume({ id: 'b', number: 2, section: null })] };
  const html = collectionMarkup(detail, 'all', escapeHtml, { edit: true });
  assert.match(html, /data-collector-edit>Gotowe/);
  assert.match(html, /<h3 class="collector-section">Bez podserii <small>1<\/small><\/h3>/);
  assert.match(html, /data-section-rename="Duchy Gaunta"><label class="field"><span class="sr-only">Nazwa podserii<\/span><input name="to" value="Duchy Gaunta"/);
  assert.match(html, /data-section-move="Duchy Gaunta" data-direction="up" aria-label="Przesuń wyżej" disabled/);
  assert.match(html, /data-section-move="Pusta" data-direction="down" aria-label="Przesuń niżej" disabled/);
  // The empty sub-series is shown in the builder with its add tile.
  assert.match(html, /data-volume-add="Pusta"/);
  assert.match(html, /data-volume-edit="a" aria-label="Edytuj: t\. 1 Nekropolia"/);
  assert.match(html, /data-section-add/);
  assert.match(html, /data-collection-rename/);
  assert.doesNotMatch(collectionMarkup(detail, 'all', escapeHtml), /data-volume-add|Pusta/);
  assert.match(collectionMarkup({ ...detail, volumes: [] }, 'all', escapeHtml), /Ta kolekcja jest jeszcze pusta/);
  assert.deepEqual(groupsOf(detail).map((group) => [group.section, group.volumes.length]), [[null, 1], ['Duchy Gaunta', 1], ['Pusta', 0]]);
});

test('the volume form: new with the next number and the sub-series, existing with its data and delete', () => {
  const fresh = volumeFormMarkup(null, { sections: ['A', 'B'], section: 'B', number: 7 }, escapeHtml);
  assert.match(fresh, /data-volume-form=""/);
  assert.match(fresh, /name="number" type="number"[^>]*value="7"/);
  assert.match(fresh, /<option value="B" selected>B<\/option>/);
  assert.doesNotMatch(fresh, /data-volume-delete/);
  const old = volumeFormMarkup(volume({ isbns: ['9788373196032'], aliases: ['Nekropola'] }), { sections: ['Duchy Gaunta'] }, escapeHtml);
  assert.match(old, /data-volume-form="v1"/);
  assert.match(old, /name="title" maxlength="300" required value="Nekropolia"/);
  assert.match(old, /name="aliases"[^>]*value="Nekropola"/);
  assert.match(old, /name="isbns"[^>]*value="9788373196032"/);
  assert.match(old, /<option value="Duchy Gaunta" selected>/);
  assert.match(old, /data-volume-delete>Usuń tom/);
});

test('tabs and the hunt: badges, the offer to buy, „Kupiłem”, the alert switch, an empty hunt', () => {
  assert.match(tabsMarkup('hunt', 5), /data-collector-tab="hunt" aria-pressed="true">Polowanie <span class="collector-tab-count">5<\/span>/);
  assert.doesNotMatch(tabsMarkup('shelf', 0), /collector-tab-count/);
  const hunt = {
    summary: { missing: 10, withOffer: 1, belowWorth: 1, inBudget: 1, cost: 2500 },
    items: [{ collectionId: 's', collection: 'Herezja <Horusa>', volumeId: 'v8', number: 8, title: 'Bitwa o Otchłań', section: null, cover: null, priority: true, maxPrice: 3000, inBudget: true, cheapest: { price: 2500, saving: 1500, worth: 4000, source: 'Vinted', url: 'https://www.vinted.pl/items/8' }, liveOffers: 3 }],
  };
  const html = huntMarkup(hunt, true, escapeHtml);
  assert.match(html, /<h2>1 brak ma teraz ofertę<\/h2><p class="collector-sub">z 10 brakujących tomów we wszystkich kolekcjach · <b>1 poniżej wyceny<\/b> · <b>1 w Twojej cenie<\/b>/);
  assert.match(html, /data-collector-alerts checked/);
  assert.match(html, /<small>Herezja &#60;Horusa&#62;<\/small><b>t\. 8 Bitwa o Otchłań<\/b>/);
  assert.match(html, /★ najbardziej chcesz.*w Twojej cenie \(do 30,00\s?zł\).*taniej o 15,00\s?zł/);
  assert.match(html, /href="https:\/\/www\.vinted\.pl\/items\/8"[^>]*>Kup od 25,00\s?zł<\/a><button type="button" class="button secondary compact" data-hunt-ordered="v8">Kupiłem — w drodze/);
  assert.match(html, /data-hunt-open="s" data-volume="v8">Pokaż w kolekcji/);
  assert.match(huntMarkup({ summary: { missing: 3, withOffer: 0, belowWorth: 0, inBudget: 0, cost: 0 }, items: [] }, false, escapeHtml), /Teraz żaden brakujący tom nie ma oferty/);
});

test('the history: chart of 12 months, trophies, a timeline, an empty history', () => {
  const months = Array.from({ length: 12 }, (_, index) => ({ month: `2026-${String(index + 1).padStart(2, '0')}`, copies: index === 10 ? 3 : 0, spent: index === 10 ? 4500 : 0 }));
  const chart = monthsChart(months);
  assert.match(chart, /<svg class="collector-chart" viewBox="0 0 398 120" role="img"/);
  assert.match(chart, /<title>lis 2026: 3 egzemplarze, 45,00\s?zł<\/title><rect class="collector-bar" x="340" y="18" width="24" height="84"/);
  assert.doesNotMatch(chart, /style=/);
  const html = historyMarkup(
    {
      totals: { copies: 3, owned: 2, ordered: 1, spent: 4500, average: 1500, shelfValue: 9000 },
      months,
      complete: [{ collection: 'WH', section: 'Duchy Gaunta', volumes: 3 }],
      recent: [{ id: 'c', status: 'ordered', pricePaid: 1800, acquiredOn: '2026-11-27', source: 'Łowca', number: 13, title: 'Nemezis', section: null, collection: 'Herezja Horusa' }],
    },
    escapeHtml,
  );
  assert.match(html, /<h2>3 egzemplarze w kolekcjach<\/h2><p class="collector-sub">2 na półce · 1 w drodze/);
  assert.match(html, /Średnio za tom<\/dt><dd>15,00\s?zł/);
  assert.match(html, /<b>Duchy Gaunta<\/b><small>WH · 3 tomy<\/small>/);
  assert.match(html, /<span class="collector-timeline-date">2026-11-27<\/span><span class="collector-timeline-text"><b>t\. 13 Nemezis<\/b><small>Herezja Horusa<\/small>/);
  assert.match(html, /w drodze<\/span><b>18,00\s?zł<\/b><small>Łowca<\/small>/);
  assert.match(historyMarkup({ totals: { copies: 0, owned: 0, ordered: 0, spent: 0, average: null, shelfValue: 0 }, months, complete: [], recent: [] }, escapeHtml), /Nie ma jeszcze egzemplarzy/);
  assert.match(tabsMarkup('history', 0), /data-collector-tab="history" aria-pressed="true">Historia/);
});

test('the fair list: by collection and sub-series, a box to tick, the price to pay up to, only ★, as text', () => {
  const fair = {
    summary: { missing: 3, priority: 1, withPrice: 2 },
    collections: [
      {
        id: 's',
        name: 'Herezja <Horusa>',
        total: 47,
        volumes: [
          { id: 'a', number: 2, title: 'Fałszywi bogowie', originalTitle: 'False Gods', section: null, priority: true, payUpTo: 3000, payUpToFrom: 'own', cheapest: 3500, cover: null },
          { id: 'b', number: 13, title: 'Nemezis', originalTitle: null, section: 'Saga', priority: false, payUpTo: 2200, payUpToFrom: 'worth', cheapest: null, cover: null },
          { id: 'c', number: 14, title: 'Pierwszy heretyk', originalTitle: null, section: 'Saga', priority: false, payUpTo: null, payUpToFrom: null, cheapest: null, cover: null },
        ],
      },
    ],
  };
  const html = fairMarkup(fair, escapeHtml);
  assert.match(html, /<h2>3 brakujące tomy<\/h2>/);
  assert.match(html, /Herezja &#60;Horusa&#62; <small>brakuje 3 z 47<\/small>/);
  assert.match(html, /is-priority"><span class="collector-fair-box" aria-hidden="true"><\/span><span class="collector-fair-number">2<\/span><span class="collector-fair-title"><b>★ Fałszywi bogowie<\/b><small>False Gods<\/small>/);
  assert.match(html, /<b>płać do 30,00\s?zł<\/b><small>teraz od 35,00\s?zł<\/small>/);
  assert.match(html, /<h4 class="collector-fair-section">Saga<\/h4>/);
  assert.match(html, /płać do 22,00\s?zł \(wycena\)/);
  assert.doesNotMatch(html, /style=/);
  const only = fairMarkup(fair, escapeHtml, { onlyPriority: true });
  assert.match(only, /Fałszywi bogowie/);
  assert.doesNotMatch(only, /Nemezis/);
  assert.match(fairMarkup({ summary: { missing: 0, priority: 0, withPrice: 0 }, collections: [] }, escapeHtml), /Nie brakuje Ci żadnego tomu/);
  assert.equal(
    fairText(fair).replace(/ /g, ' '),
    ['Herezja <Horusa> (brakuje 3 z 47)', '  [ ] t. 2 ★ Fałszywi bogowie (False Gods) — płać do 30,00 zł', '  Saga', '  [ ] t. 13 Nemezis — płać do 22,00 zł (wycena)', '  [ ] t. 14 Pierwszy heretyk'].join('\n'),
  );
  assert.match(tabsMarkup('fair', 0), /data-collector-tab="fair" aria-pressed="true">Kiermasz/);
});

const read = (extra = {}) => ({ status: 'read', startedOn: '2026-11-01', finishedOn: '2026-11-20', rating: 4, note: 'Dobra <b>rzecz</b>', ...extra });
const summary = (extra = {}) => ({ read: 1, base: 3, percent: 33, allRead: false, reading: [], next: null, unread: 2, rated: 1, average: 4, ...extra });

test('stars and the progress bar are text and SVG attributes, no inline style', () => {
  assert.equal(starsMarkup(0), '');
  const html = starsMarkup(4);
  assert.match(html, /aria-label="ocena 4 z 5">★★★★<span class="collector-stars-off">★<\/span>/);
  const bar = progressBar(40, 'x');
  assert.match(bar, /<rect class="collector-progress-value" x="0" y="0" width="40" height="6"/);
  assert.match(progressBar(100), /is-complete/);
  assert.doesNotMatch(bar + html, /style=/);
});

test('the drawer: reading status, stars, the day and a note; an unread volume only offers the status', () => {
  const none = readingSectionMarkup(volume(), escapeHtml);
  assert.match(none, /data-read-status="unread" aria-pressed="true">Nieprzeczytany/);
  assert.match(none, /data-read-status="read" aria-pressed="false">Przeczytany/);
  assert.doesNotMatch(none, /data-rating|data-reading-form/);
  const done = readingSectionMarkup(volume({ reading: read() }), escapeHtml);
  assert.match(done, /data-read-status="read" aria-pressed="true"/);
  assert.match(done, /data-rating="4" aria-pressed="true"/);
  assert.match(done, /data-rating="5" aria-pressed="false"/);
  assert.match(done, /data-rating="0">Wyczyść ocenę/);
  assert.match(done, /<span>Przeczytano<\/span><input name="date" type="date" value="2026-11-20">/);
  assert.match(done, /Dobra &#60;b&#62;rzecz&#60;\/b&#62;<\/textarea>/);
  assert.doesNotMatch(done, /<b>rzecz/);
  const now = readingSectionMarkup(volume({ reading: { status: 'reading', startedOn: '2026-11-27', finishedOn: null, rating: null, note: null } }), escapeHtml);
  assert.match(now, /<span>Zacząłem czytać<\/span><input name="date" type="date" value="2026-11-27">/);
  assert.doesNotMatch(now, /data-rating/);
  assert.match(drawerMarkup(volume({ reading: read() }), escapeHtml), /data-reading-form/);
});

test('the wall: a discreet mark on read and being-read tiles, the reading state on the tile, the new filters', () => {
  const tile = tileMarkup(volume({ state: 'owned', reading: read() }), escapeHtml);
  assert.match(tile, /data-reading="read"/);
  assert.match(tile, /class="collector-badge is-read-read" title="Przeczytany"><svg class="collector-book-icon"/);
  assert.match(tile, /aria-label="t\. 3 Nekropolia, Masz, przeczytany"/);
  assert.match(tileMarkup(volume({ state: 'owned', reading: { status: 'reading' } }), escapeHtml), /is-read-reading" title="Czytam teraz"/);
  const plain = tileMarkup(volume({ state: 'owned' }), escapeHtml);
  assert.match(plain, /data-reading="none"/);
  assert.doesNotMatch(plain, /is-read-/);
  const html = collectionMarkup({ id: 's', name: 'WH', description: null, universes: [], sections: [], totals: totals(), reading: summary(), volumes: [volume({ state: 'owned' })], unassigned: [] }, 'all', escapeHtml);
  assert.match(html, /data-collector-filter="unread" aria-pressed="false">Do przeczytania/);
  assert.match(html, /data-collector-filter="read" aria-pressed="false">Przeczytane/);
  assert.match(html, /<span><b>1<\/b> z 3 przeczytane<\/span>/);
});

test('the reading strip of a collection: progress, being read with „Skończyłem”, the next with „Zacznij czytać”, the finished moment', () => {
  const item = (id, number, extra = {}) => ({ volumeId: id, number, title: `Tom <${number}>`, section: 'Saga', cover: null, startedOn: null, ...extra });
  const html = readingStripMarkup(summary({ reading: [item('a', 2, { startedOn: '2026-11-27' })], next: item('b', 3), average: 4.5 }), escapeHtml);
  assert.match(html, /1 z 3 przeczytane · średnia ocena 4,5/);
  assert.match(html, /<rect class="collector-progress-value" x="0" y="0" width="33"/);
  assert.match(html, /class="link-button collector-read-title" data-read-open="a">t\. 2 Tom &#60;2&#62;<\/button><small>od 2026-11-27<\/small>/);
  assert.match(html, /data-read-finish="a">Skończyłem/);
  assert.match(html, /data-read-start="b">Zacznij czytać/);
  assert.doesNotMatch(html, /<2>/);
  assert.doesNotMatch(html, /style=/);
  const all = readingStripMarkup(summary({ read: 3, percent: 100, allRead: true }), escapeHtml);
  assert.match(all, /Wszystko przeczytane — 3 z 3!/);
  assert.match(all, /collector-reading-strip is-complete/);
  assert.equal(readingStripMarkup(summary({ base: 0, read: 0 }), escapeHtml), '');
  assert.equal(readingStripMarkup(undefined, escapeHtml), '');
});

test('the shelf panel: what is being read and the next book of each collection, with the collection', () => {
  const reading = {
    read: 4,
    base: 10,
    current: [{ volumeId: 'a', number: 2, title: 'Dwa', section: null, cover: null, startedOn: '2026-11-27', collectionId: 's1', collection: 'Herezja <Horusa>' }],
    next: [{ volumeId: 'b', number: 5, title: 'Pięć', section: 'Saga', cover: 'https://x/c.jpg', startedOn: null, collectionId: 's2', collection: 'Gaunt' }],
  };
  const html = readingPanelMarkup(reading, escapeHtml);
  assert.match(html, /Przeczytane: <b>4 z 10<\/b> tomów na półce/);
  assert.match(html, /<h4>Czytam teraz<\/h4>/);
  assert.match(html, /<h4>Następny do przeczytania<\/h4>/);
  assert.match(html, /<small>Herezja &#60;Horusa&#62;<\/small>/);
  assert.match(html, /data-read-open="b" data-collection="s2">t\. 5 Pięć/);
  assert.match(html, /<small>Gaunt · Saga<\/small>/);
  assert.equal(readingPanelMarkup({ read: 0, base: 0, current: [], next: [] }, escapeHtml), '');
  assert.equal(readingPanelMarkup(undefined, escapeHtml), '');
  const shelf = shelfMarkup({ collections: [{ id: 's', name: 'WH', description: null, totals: totals(), covers: [], next: null, hunt: 0, reading: summary({ read: 2 }) }], reading }, escapeHtml);
  assert.match(shelf, /collector-reading-panel/);
  assert.match(shelf, /2 z 4 · 1 w drodze · 2 przeczytane/);
});

test('rok w książkach: the goal bar with the pace, the wall of covers with stars, the best book, the year picker; no goal and no books explain themselves', () => {
  const book = (extra = {}) => ({ volumeId: 'v1', number: 2, title: 'Komisarz <Gaunt>', collectionId: 's1', collection: 'Gaunt', finishedOn: '2026-03-20', rating: 5, note: null, cover: '/api/image?u=x', ...extra });
  const data = {
    year: 2026,
    years: [2026, 2025],
    goal: 24,
    read: 12,
    percent: 50,
    pace: { finished: false, day: 332, days: 365, forecast: 13, expected: 22, ahead: -10, left: 12, daysLeft: 33 },
    average: 4.5,
    books: [book(), book({ volumeId: 'v2', number: 3, rating: null, cover: null })],
    months: Array.from({ length: 12 }, (_, index) => ({ month: `2026-${String(index + 1).padStart(2, '0')}`, read: index === 2 ? 2 : 0 })),
    busiest: { month: '2026-03', read: 2 },
    best: book(),
    topCollection: { id: 's1', name: 'Gaunt <1>', read: 12 },
  };
  const html = readingYearMarkup(data, escapeHtml);
  assert.match(html, /<b>12<\/b> z 24 tomów <small>50%<\/small>/);
  assert.match(html, /aria-label="50% rocznego celu"/);
  assert.match(html, /Jesteś 10 tomów za planem\. W tym tempie: 13 tomów do końca roku\./);
  assert.match(html, /data-year-pick="2025" aria-pressed="false"/);
  assert.match(html, /data-year-pick="2026" aria-pressed="true"/);
  assert.match(html, /<dt>Najlepszy miesiąc<\/dt><dd>marzec <small>2<\/small>/);
  assert.match(html, /Gaunt &#60;1&#62; <small>12<\/small>/);
  assert.match(html, /Najwyżej oceniony/);
  assert.match(html, /data-read-open="v1" data-collection="s1"/);
  assert.match(html, /<span class="collector-year-rating">5 ★<\/span>/);
  assert.equal((html.match(/class="collector-year-rating"/g) ?? []).length, 1, 'an unrated book has no badge');
  assert.match(html, /aria-label="Przeczytane tomy w 2026 po miesiącach"/);
  assert.doesNotMatch(html, /style=|<Gaunt>/);

  assert.match(yearPaceText({ ...data, pace: { ...data.pace, ahead: 3 } }), /Jesteś 3 tomy przed planem/);
  assert.match(yearPaceText({ ...data, pace: { ...data.pace, ahead: 0 } }), /Dokładnie w planie/);
  assert.match(yearPaceText({ ...data, read: 26 }), /Cel osiągnięty — 2 tomy ponad plan!/);
  assert.match(yearPaceText({ ...data, pace: { ...data.pace, finished: true } }), /Zabrakło 12 tomów do celu\./);
  assert.equal(yearPaceText({ ...data, goal: null }), '');

  const empty = readingYearMarkup({ ...data, goal: null, percent: null, pace: null, read: 0, average: null, books: [], busiest: null, best: null, topCollection: null }, escapeHtml);
  assert.match(empty, /Ile tomów chcesz przeczytać w 2026\?/);
  assert.match(empty, /Ustaw cel/);
  assert.match(empty, /nie ma jeszcze przeczytanych tomów/);
  assert.doesNotMatch(empty, /collector-year-wall|class="collector-goal"/);
  assert.equal(readingYearMarkup(null, escapeHtml), '');
  assert.match(historyMarkup({ totals: { copies: 0, owned: 0, ordered: 0, spent: 0, average: null, shelfValue: 0 }, months: [], complete: [], recent: [], reading: null }, escapeHtml, data), /Rok w książkach/);
});

test('the history of reading: the numbers, 12 months, the stars, progress per collection, the latest reads; an empty one explains itself', () => {
  const months = Array.from({ length: 12 }, (_, index) => ({ month: `2026-${String(index + 1).padStart(2, '0')}`, read: index === 10 ? 3 : 0 }));
  const reading = {
    read: 5,
    reading: 1,
    thisYear: 4,
    average: 4.2,
    rated: 5,
    toRead: 7,
    months,
    ratings: [{ stars: 1, count: 0 }, { stars: 2, count: 0 }, { stars: 3, count: 1 }, { stars: 4, count: 2 }, { stars: 5, count: 2 }],
    collections: [{ id: 's', name: 'Gaunt <1>', read: 5, base: 8, percent: 63 }, { id: 'e', name: 'Pusta', read: 0, base: 0, percent: 0 }],
    recent: [{ volumeId: 'v', number: 3, title: 'Nekropolia', collectionId: 's', collection: 'Gaunt', finishedOn: '2026-11-20', rating: 5, note: 'Mocne <i>zakończenie</i>' }],
  };
  const html = readingHistoryMarkup(reading, escapeHtml);
  assert.match(html, /<dt>Przeczytane w tym roku<\/dt><dd>4<\/dd>/);
  assert.match(html, /<dt>Średnia ocena<\/dt><dd>4,2 ★<\/dd>/);
  assert.match(html, /<dt>Do przeczytania<\/dt><dd>7<\/dd>/);
  assert.match(html, /teraz czytasz: 1/);
  assert.match(html, /aria-label="Przeczytane tomy w ostatnich 12 miesiącach"/);
  assert.match(html, /lis 2026: 3 przeczytane tomy<\/title>/);
  assert.doesNotMatch(html, /zł<\/title>/);
  assert.match(html, /aria-label="Rozkład ocen"/);
  assert.match(html, /Gaunt &#60;1&#62; <small>5 z 8<\/small>/);
  assert.doesNotMatch(html, /Pusta/);
  assert.match(html, /<span class="collector-timeline-date">2026-11-20<\/span>.*Mocne &#60;i&#62;zakończenie&#60;\/i&#62;.*aria-label="ocena 5 z 5"/);
  assert.doesNotMatch(html, /style=|<i>/);
  assert.match(readingHistoryMarkup({ ...reading, read: 0, reading: 0 }, escapeHtml), /Nie oznaczyłeś jeszcze żadnego tomu/);
  assert.equal(readingHistoryMarkup(undefined, escapeHtml), '');
  const full = historyMarkup({ totals: { copies: 0, owned: 0, ordered: 0, spent: 0, average: null, shelfValue: 0 }, months: months.map((m) => ({ ...m, copies: 0, spent: 0 })), complete: [], recent: [], reading }, escapeHtml);
  assert.match(full, /collector-reading-history/);
});

test('a copy photo: shrunk to 1600 px at most; in the drawer a thumbnail and its buttons', () => {
  assert.deepEqual(photoSize(4000, 3000), { width: 1600, height: 1200 });
  assert.deepEqual(photoSize(800, 1200), { width: 800, height: 1200 });
  assert.deepEqual(photoSize(1000, 5000, 1600), { width: 320, height: 1600 });
  const copy = { id: 'c1', status: 'owned', condition: null, pricePaid: null, acquiredOn: null, source: null, note: null, photo: '/api/collector/copies/c1/photo?v=1' };
  const html = drawerMarkup(volume({ state: 'owned', copies: [copy] }), escapeHtml);
  assert.match(html, /<a class="collector-copy-photo" href="\/api\/collector\/copies\/c1\/photo\?v=1" target="_blank" rel="noopener"><img src="\/api\/collector\/copies\/c1\/photo\?v=1" alt="Twoje zdjęcie egzemplarza"/);
  assert.match(html, /Inne zdjęcie<input type="file" accept="image\/\*" data-copy-photo="c1" hidden><\/label><button type="button" class="link-button" data-copy-photo-delete="c1">Usuń zdjęcie/);
  assert.match(drawerMarkup(volume({ state: 'owned', copies: [{ ...copy, photo: null }] }), escapeHtml), /Dodaj zdjęcie<input type="file"/);
});
