import assert from 'node:assert/strict';
import test from 'node:test';

import {
  valueChangeMarkup,
  valueChartMarkup,
  digestMarkup,
  digestSinceText,
  isRare,
  rareShort,
  sellersMarkup,
  pulseText,
  collectionMarkup,
  drawerMarkup,
  photoSize,
  upgradeWishMarkup,
  upgradesMarkup,
  groupsOf,
  gapsSwitchMarkup,
  readingNowMarkup,
  readingTabMarkup,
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
  spineHeight,
  spineOf,
  collectionCaseMarkup,
  wallSwitchMarkup,
  nextStepsMarkup,
  neighboursOf,
  drawerNavMarkup,
  finishLineMarkup,
  priceHint,
  priceHintMarkup,
  budgetMarkup,
  confettiMarkup,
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

test('the shelf: totals, a bookcase shelf per collection with its next missing volume, and „Nowa kolekcja”', () => {
  const spines = [
    { id: 'v1', number: 1, title: 'Pierwszy', section: null, state: 'owned', cover: '/api/image?u=1', read: 'read', priority: false, price: null, deal: false },
    { id: 'v2', number: 2, title: 'Drugi', section: null, state: 'missing', cover: null, read: null, priority: true, price: 2500, deal: true },
    { id: 'v3', number: 3, title: 'Trzeci', section: null, state: 'ordered', cover: null, read: 'reading', priority: false, price: null, deal: false },
  ];
  const html = shelfMarkup(
    {
      collections: [
        { id: 'a', name: 'Duchy <Gaunta>', totals: totals(), covers: ['/api/image?u=1'], spines, next: { number: 3, title: 'Nekropolia', price: 2500, saving: 1500 } },
        { id: 'b', name: 'Komplet', totals: totals({ complete: true, percent: 100, owned: 4, ordered: 0, missing: 0 }), covers: [], spines: [], next: null },
      ],
      presets: [],
    },
    escapeHtml,
  );
  assert.match(html, /<h2><span class="collector-hero-number">5<\/span> tomów na półce<\/h2>/);
  assert.match(html, /2 kolekcje · 8 tomów na listach · \d+% zebrane · <b>1 skompletowana<\/b>/);
  assert.match(html, /<svg class="collector-library-bar"[^>]*>.*<title>Duchy &#60;Gaunta&#62;: /);
  assert.match(html, /data-collector-open="a">Duchy &#60;Gaunta&#62; <span aria-hidden="true">→<\/span>/);
  assert.match(html, /Najbliższy brak: <b>t\. 3 Nekropolia<\/b> od 25,00\s?zł <span class="collector-saving">taniej o 15,00\s?zł/);
  assert.match(html, /<section class="collector-case is-complete">/);
  assert.match(html, /Pusta półka/);
  assert.match(html, /data-collector-new/);
  assert.doesNotMatch(html, /style=/);
  // Spines: the cover strip for an owned volume, an empty slot with a pulsing dot for a deal.
  assert.match(html, /<li class="collector-spine is-owned has-cover" data-h="\d" data-read="read"><button type="button" class="collector-spine-button" data-read-open="v1" data-collection="a"[^>]*><img class="collector-spine-img" src="\/api\/image\?u=1"/);
  assert.match(html, /aria-label="t\. 2 Drugi, Brakuje, od 25,00\s?zł, okazja"/);
  assert.match(html, /collector-spine-dot is-deal/);
  assert.match(html, /collector-spine-star/);
  assert.match(html, /<li class="collector-spine is-ordered" data-h="\d" data-hue="\d+" data-read="reading">.*collector-spine-ribbon/);
  // The „Wydane” tile is left out at 0, and the tiles stay balanced either way.
  const stats = (markup) => markup.slice(markup.indexOf('<dl class="collector-stats">'), markup.indexOf('</dl>'));
  assert.match(stats(html), /<dt>Wydane<\/dt>/);
  const free = shelfMarkup({ collections: [{ id: 'a', name: 'A', totals: totals({ spent: 0 }), covers: [], next: null }], presets: [] }, escapeHtml);
  assert.doesNotMatch(free, /<dt>Wydane<\/dt>/);
  for (const markup of [stats(html), stats(free)]) assert.equal(markup.split('<div>').length, markup.split('</div>').length);
});

test('a spine keeps its height between visits', () => {
  const spine = { number: 7, title: 'Legion' };
  assert.equal(spineHeight(spine), spineHeight({ ...spine }));
  assert.ok([0, 1, 2, 3].includes(spineHeight(spine)));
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
  // The head has two actions; the rest is in „Więcej”; „Usuń kolekcję” is in the builder only.
  const head = html.slice(html.indexOf('<div class="collector-head-actions">'), html.indexOf('</header>'));
  assert.match(head, /data-collector-edit>Edytuj kolekcję<\/button><button[^>]*data-collector-copy>Kopiuj listę braków<\/button><details class="collector-more"><summary>Więcej<\/summary>/);
  assert.match(head, /<details.*data-collector-poster>Plakat \(PNG\).*Eksport CSV.*data-collector-match>Dopasuj do katalogu/);
  assert.doesNotMatch(html, /data-collector-delete|Usuń kolekcję/);
  const edit = collectionMarkup(detail, 'all', escapeHtml, { edit: true });
  assert.match(edit, /data-collector-edit>Gotowe<\/button>/);
  assert.doesNotMatch(edit.slice(0, edit.indexOf('</header>')), /Więcej|data-collector-copy/);
  assert.match(edit, /<section class="collector-danger"><button type="button" class="button ghost compact" data-collector-delete>Usuń kolekcję<\/button>/);
  // Rename and delete sit at the top of the builder, before the wall of volumes (not under it).
  assert.ok(edit.indexOf('data-collection-rename') < edit.indexOf('data-collector-delete'));
  assert.ok(edit.indexOf('data-collector-delete') < edit.indexOf('collector-walls is-edit'));
});

test('the drawer: quick actions, the offer to buy, copies, catalogue books, the form of a copy', () => {
  const html = drawerMarkup(
    volume({ copies: [{ id: 'c1', status: 'ordered', condition: 'very_good', pricePaid: 2000, acquiredOn: '2026-11-20', source: 'Vinted', note: null }] }),
    escapeHtml,
  );
  assert.match(html, /<p class="collector-kicker">Tom 3 · Duchy Gaunta<\/p><h3>Nekropolia<\/h3><p class="collector-sub">Necropolis<\/p>/);
  // The state is a segmented control; the minor choices are quiet links, details fold away.
  assert.match(html, /<div class="collector-segment" role="group" aria-label="Stan tomu"><button type="button" class="collector-segment-button is-owned" data-quick="owned" aria-pressed="false">Mam<\/button>/);
  assert.match(html, /data-quick="missing" aria-pressed="true">Brak/);
  assert.match(html, /class="link-button" data-volume-toggle="priority" aria-pressed="false">★ Najbardziej chcę/);
  assert.match(html, /<details class="collector-fold"><summary>Kupuję do … zł<\/summary><form class="collector-inline" data-volume-max>/);
  assert.match(drawerMarkup(volume({ state: 'owned', maxPrice: 3000 }), escapeHtml), /data-quick="owned" aria-pressed="true">Mam.*<details class="collector-fold" open><summary>Kupuję do … zł <small>30,00\s?zł<\/small>/s);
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
  assert.match(plain, /Otwórz ogłoszenie, by sprawdzić tom/);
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

test('tabs: Półka, Braki with the count in the line, Czytanie, Historia; no CSV link posing as a tab', () => {
  const tabs = tabsMarkup('gaps', 5);
  assert.match(tabs, /data-collector-tab="gaps" aria-pressed="true">Braki <span class="collector-tab-count">5<\/span>/);
  assert.deepEqual([...tabs.matchAll(/data-collector-tab="(\w+)"/g)].map((match) => match[1]), ['shelf', 'gaps', 'reading', 'history']);
  assert.doesNotMatch(tabs, /<a |Eksport|collector-tab-link/);
  assert.doesNotMatch(tabsMarkup('shelf', 0), /collector-tab-count/);
  assert.match(gapsSwitchMarkup('fair'), /data-gaps-mode="now" aria-pressed="false">Oferty teraz<\/button>.*data-gaps-mode="fair" aria-pressed="true">Na kiermasz \(do druku\)/);
});

test('the hunt: sections by price, a limit with „Pokaż więcej”, badges, the offer to buy, quiet actions, the alert switch, an empty hunt', () => {
  const hunt = {
    summary: { missing: 10, withOffer: 1, belowWorth: 1, inBudget: 1, cost: 2500 },
    items: [{ collectionId: 's', collection: 'Herezja <Horusa>', volumeId: 'v8', number: 8, title: 'Bitwa o Otchłań', section: null, cover: null, priority: true, maxPrice: 3000, inBudget: true, cheapest: { price: 2500, saving: 1500, worth: 4000, source: 'Vinted', url: 'https://www.vinted.pl/items/8' }, liveOffers: 3 }],
  };
  const html = huntMarkup(hunt, true, escapeHtml);
  assert.match(html, /<h2>1 brak ma teraz ofertę<\/h2><p class="collector-sub">z 10 brakujących tomów · <b>1 poniżej wyceny<\/b> · <b>1 w Twojej cenie<\/b>/);
  assert.match(html, /data-collector-alerts checked/);
  assert.match(html, /<small>Herezja &#60;Horusa&#62;<\/small><b>t\. 8 Bitwa o Otchłań<\/b>/);
  assert.match(html, /★ najbardziej chcesz.*w Twojej cenie \(do 30,00\s?zł\).*taniej o 15,00\s?zł/);
  assert.match(html, /href="https:\/\/www\.vinted\.pl\/items\/8"[^>]*>Kup od 25,00\s?zł<\/a><button type="button" class="button ghost compact" data-hunt-ordered="v8">Kupiłem<\/button>/);
  assert.match(html, /data-hunt-open="s" data-volume="v8">W kolekcji/);
  assert.match(html, /<li class="collector-hunt-row is-card is-deal"><a class="collector-hunt-cover"[^>]*tabindex="-1" aria-hidden="true">.*<span class="collector-hunt-price">25,00\s?zł<\/span>/);
  assert.doesNotMatch(html, /Blisko mety/);
  assert.match(html, /<details class="collector-hunt-section" open><summary><h3 class="collector-section">W Twojej cenie, poniżej wyceny albo rzadkie <small>1<\/small>/);
  assert.doesNotMatch(html, /Pozostałe/);

  const row = (n, extra = {}) => ({ collectionId: 's', collection: 'WH', volumeId: `v${n}`, number: n, title: `Tom ${n}`, section: null, cover: null, priority: false, maxPrice: null, inBudget: false, cheapest: { price: 2500, saving: 0, worth: null, source: 'Vinted', url: 'https://www.vinted.pl/items/1' }, liveOffers: 1, ...extra });
  const many = { summary: hunt.summary, items: [hunt.items[0], ...Array.from({ length: 25 }, (_, index) => row(index + 20))] };
  const paged = huntMarkup(many, false, escapeHtml);
  assert.match(paged, /<details class="collector-hunt-section"><summary><h3 class="collector-section">Pozostałe <small>25<\/small>/, 'the rest is folded');
  assert.equal((paged.match(/class="collector-hunt-row is-card/g) ?? []).length, 1 + 20, 'a section shows 20 rows at first');
  assert.match(paged, /data-hunt-more>Pokaż więcej \(jeszcze 5\)/);
  assert.equal((huntMarkup(many, false, escapeHtml, { limit: 40 }).match(/class="collector-hunt-row is-card/g) ?? []).length, 26);
  assert.doesNotMatch(huntMarkup(many, false, escapeHtml, { limit: 40 }), /data-hunt-more/);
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
  // A cover thumbnail per row; the price and the source only when there are some; no „Wydane” tile at 0.
  assert.match(html, /<li class="collector-timeline-row has-thumb is-ordered"><span class="collector-timeline-thumb"><span class="collector-cover-blank" aria-hidden="true">13<\/span><\/span>/);
  assert.match(historyMarkup({ totals: { copies: 1, owned: 1, ordered: 0, spent: 0, average: null, shelfValue: 0 }, months, complete: [], recent: [{ id: 'c', status: 'owned', pricePaid: null, acquiredOn: null, source: null, number: 1, title: 'Jeden', section: null, collection: 'X', cover: '/api/image?u=9' }] }, escapeHtml), /collector-timeline-thumb"><img class="collector-cover-img" src="\/api\/image\?u=9".*<span class="collector-timeline-meta"><\/span>/);
  assert.doesNotMatch(historyMarkup({ totals: { copies: 1, owned: 1, ordered: 0, spent: 0, average: null, shelfValue: 0 }, months, complete: [], recent: [] }, escapeHtml), /<dt>Wydane<\/dt>/);
  assert.match(html, /<dt>Wydane<\/dt>/);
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
  // A pair with no price at all says so; the price column is the same width in every row.
  assert.match(html, /Pierwszy heretyk<\/b><\/span><span class="collector-fair-price"><small class="collector-fair-none">brak ofert<\/small><\/span>/);
  assert.equal((html.match(/collector-fair-none/g) ?? []).length, 1);
  assert.doesNotMatch(fairText(fair), /brak ofert/);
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
  assert.match(all, /Wszystko przeczytane \(z tych, które masz\) — 3 z 3!/);
  // What is being read and the next book are folded; the bar and the badges stay in sight.
  assert.match(html, /<details class="collector-reading-fold"><summary>Czytam teraz i następny tom<\/summary>/);
  assert.doesNotMatch(all, /collector-reading-fold/);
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
  // The shelf has one line only: the book being read with „Skończyłem” and a way to the tab.
  assert.doesNotMatch(shelf, /collector-reading-panel/);
  assert.match(shelf, /<section class="collector-reading-now is-reading">.*Czytam teraz · Herezja &#60;Horusa&#62;<\/small>.*data-read-finish="a">Skończyłem<\/button><button type="button" class="link-button collector-read-all" data-collector-tab="reading">Czytanie →/);
  assert.equal((shelf.match(/data-read-finish/g) ?? []).length, 1);
  assert.match(shelf, /2 z 4 · 1 w drodze · 2 przeczytane/);
  const next = readingNowMarkup({ ...reading, current: [] }, escapeHtml);
  assert.match(next, /is-next.*Czytaj dalej · Gaunt · Saga.*data-read-start="b">Zacznij czytać/);
  assert.match(readingNowMarkup({ ...reading, current: [...reading.current, ...reading.current] }, escapeHtml), /\+1 inna · Czytanie →/);
  assert.equal(readingNowMarkup({ read: 0, base: 0, current: [], next: [] }, escapeHtml), '');
  assert.equal(readingNowMarkup(undefined, escapeHtml), '');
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
  // The year lives in the „Czytanie” tab, after what is being read; the history has no reading at all.
  const tab = readingTabMarkup({ shelfReading: { read: 1, base: 3, current: [], next: [{ volumeId: 'b', number: 5, title: 'Pięć', section: null, cover: null, startedOn: null, collectionId: 's', collection: 'G' }] }, history: undefined, year: data }, escapeHtml);
  assert.match(tab, /Czytam teraz|Następny do przeczytania/);
  assert.match(tab, /Rok w książkach/);
  assert.equal((tab.match(/aria-label="Przeczytane tomy w/g) ?? []).length, 1, 'one chart of the months');
  assert.doesNotMatch(historyMarkup({ totals: { copies: 0, owned: 0, ordered: 0, spent: 0, average: null, shelfValue: 0 }, months: [], complete: [], recent: [], reading: null }, escapeHtml), /Rok w książkach/);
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
  assert.match(html, /<dt>Przeczytane razem<\/dt><dd>5<\/dd>/);
  assert.doesNotMatch(html, /Przeczytane w tym roku/, 'the year has its own section');
  assert.match(html, /<dt>Średnia ocena<\/dt><dd>4,2 ★<\/dd>/);
  assert.match(html, /<dt>Do przeczytania<\/dt><dd>7<\/dd>/);
  assert.match(html, /teraz czytasz: 1/);
  assert.doesNotMatch(html, /12 miesiącach|<title>/, 'the months are drawn once, in the year');
  assert.match(html, /aria-label="Rozkład ocen"/);
  assert.match(html, /Gaunt &#60;1&#62; <small>5 z 8<\/small>/);
  assert.doesNotMatch(html, /Pusta/);
  assert.match(html, /<span class="collector-timeline-date">2026-11-20<\/span>.*Mocne &#60;i&#62;zakończenie&#60;\/i&#62;.*aria-label="ocena 5 z 5"/);
  assert.doesNotMatch(html, /style=|<i>/);
  // Every read of this year: the year's tiles say it, only „Do przeczytania” stays.
  const same = readingHistoryMarkup(reading, escapeHtml, { sameAsYear: true });
  assert.doesNotMatch(same, /Przeczytane razem|<dt>Średnia ocena/);
  assert.match(same, /<dt>Do przeczytania<\/dt><dd>7<\/dd>/);
  assert.match(readingHistoryMarkup({ ...reading, read: 0, reading: 0 }, escapeHtml), /Nie oznaczyłeś jeszcze żadnego tomu/);
  assert.equal(readingHistoryMarkup(undefined, escapeHtml), '');
  const full = historyMarkup({ totals: { copies: 0, owned: 0, ordered: 0, spent: 0, average: null, shelfValue: 0 }, months: months.map((m) => ({ ...m, copies: 0, spent: 0 })), complete: [], recent: [], reading }, escapeHtml);
  assert.doesNotMatch(full, /collector-reading-history/);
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

test('a better copy: the wish in the drawer of an owned volume, the list in Braki', () => {
  assert.equal(upgradeWishMarkup(volume({ state: 'missing' }), null, escapeHtml), '');
  const wish = upgradeWishMarkup(volume({ state: 'owned' }), 'very_good', escapeHtml);
  assert.match(wish, /<select data-upgrade-wish="v1"><option value="">nie szukam<\/option><option value="good">co najmniej dobry<\/option><option value="very_good" selected>co najmniej bardzo dobry<\/option>/);
  assert.match(upgradesMarkup({ items: [], summary: { wanted: 0, withOffer: 0 } }, escapeHtml), /Nie szukasz lepszego egzemplarza/);
  const html = upgradesMarkup(
    {
      summary: { wanted: 2, withOffer: 1 },
      items: [
        { collectionId: 's', collection: 'WH', volumeId: 'v1', number: 1, title: 'Nekropolia', cover: null, wanted: 'very_good', own: 'satisfactory', offers: 2, best: { price: 2500, condition: 'very_good', source: 'Vinted', url: 'https://www.vinted.pl/items/2', offerId: 'Vinted:2' } },
        { collectionId: 's', collection: 'WH', volumeId: 'v2', number: 2, title: 'Zdrajca', cover: null, wanted: 'new', own: null, offers: 0, best: null },
      ],
    },
    escapeHtml,
  );
  assert.match(html, /2 tomy do wymiany · 1 z ofertą w lepszym stanie/);
  assert.match(html, /<small>masz: dostateczny · szukasz: co najmniej bardzo dobry<\/small>/);
  assert.match(html, /href="https:\/\/www\.vinted\.pl\/items\/2"[^>]*>Kup od 25,00\s?zł<\/a><small>bardzo dobry · Vinted · 2 oferty<\/small>/);
  assert.match(html, /stan Twojego egzemplarza nieznany · szukasz: tylko nowy[\s\S]*teraz brak ofert w tym stanie/);
  assert.match(gapsSwitchMarkup('upgrade'), /data-gaps-mode="upgrade" aria-pressed="true">Lepszy egzemplarz/);
});

test('rarity in words: rare, never seen, uncommon, common; nothing before the app has seen enough', () => {
  assert.equal(pulseText(null), '');
  assert.equal(pulseText({ level: null, listings: 1, windowDays: 10 }), '');
  assert.equal(pulseText({ level: 'unseen', listings: 0, windowDays: 120, everyDays: null, lastDays: null, median: null }), 'Rzadki: ani jednego ogłoszenia w 120 dni');
  assert.match(pulseText({ level: 'rare', listings: 2, windowDays: 120, everyDays: 60, lastDays: 1, median: 3000 }), /^Rzadki: ogłoszenie raz na ~60 dni · ostatnie nowe ogłoszenie 1 dzień temu$/);
  assert.match(pulseText({ level: 'common', listings: 9, windowDays: 90, everyDays: 10, lastDays: 0, median: 2500 }), /^Częsty: 9 ogłoszeń w 90 dni · ostatnie nowe ogłoszenie dziś · zwykle 25,00\s?zł$/);
  assert.equal(pulseText({ level: 'uncommon', listings: 3, windowDays: 90, everyDays: 30, lastDays: 5, median: null }), 'Pojawia się raz na ~30 dni · ostatnie nowe ogłoszenie 5 dni temu');
  assert.equal(rareShort({ listings: 3, windowDays: 200, everyDays: 67 }), 'rzadki · raz na ~67 dni');
  assert.equal(isRare({ level: 'unseen' }), true);
  assert.equal(isRare({ level: 'uncommon' }), false);
});

test('a rare volume: marked on the wall for the „Rzadkie” filter, a badge in the hunt, a line in the drawer, a mark on the fair list', () => {
  const pulse = { level: 'rare', listings: 1, windowDays: 90, everyDays: 90, lastDays: 3, median: 4000, buyable: 1 };
  const volume = { id: 'v', number: 4, title: 'Bitwa', state: 'missing', priority: false, copies: [], works: [], cover: null, cheapest: null, reading: null, pulse };
  assert.match(tileMarkup(volume, escapeHtml), /data-state="missing" data-rare/);
  assert.doesNotMatch(tileMarkup({ ...volume, pulse: { ...pulse, level: 'common' } }, escapeHtml), /data-rare/);
  const drawer = drawerMarkup({ ...volume, aliases: [], section: null, maxPrice: null, skipped: false, note: null }, escapeHtml);
  assert.match(drawer, /<p class="collector-pulse is-rare">Rzadki: jedno ogłoszenie w 90 dni · ostatnie nowe ogłoszenie 3 dni temu<small> \(z ofert, które widziała aplikacja\)<\/small><\/p>/);
  const item = { collectionId: 's', collection: 'WH', volumeId: 'v', number: 4, title: 'Bitwa', section: null, cover: null, priority: false, maxPrice: null, inBudget: false, rare: true, pulse, cheapest: { price: 5000, saving: 0, worth: null, source: 'Vinted', url: 'https://www.vinted.pl/items/4' }, liveOffers: 1 };
  const hunt = huntMarkup({ summary: { missing: 2, withOffer: 1, belowWorth: 0, inBudget: 0, rare: 1, cost: 5000 }, items: [item] }, false, escapeHtml);
  assert.match(hunt, /<b>1 rzadki<\/b>/);
  assert.match(hunt, /class="collector-hunt-badge is-rare"[^>]*>rzadki · 1 ogłoszenie w 90 dni<\/span>/);
  assert.match(hunt, /W Twojej cenie, poniżej wyceny albo rzadkie <small>1<\/small>/, 'a rare volume is in the open section even without a saving');
  const fair = { summary: { missing: 1, priority: 0, withPrice: 0 }, collections: [{ id: 's', name: 'WH', total: 5, volumes: [{ id: 'v', number: 4, title: 'Bitwa', originalTitle: null, section: null, priority: false, payUpTo: null, cheapest: null, rare: true }] }] };
  assert.match(fairMarkup(fair, escapeHtml), /<small class="collector-fair-rare">rzadki — bierz, gdy go zobaczysz<\/small>/);
  assert.match(fairText(fair), /\[ \] t\. 4 Bitwa — rzadki$/);
});

test('one seller, several missing volumes: a section above the hunt with the volumes, the total and the shipping saved', () => {
  const volume = (number, title, collection = 'WH', priority = false) => ({ volumeId: `v${number}`, collectionId: 's', collection, number, title, priority });
  const sellers = [{ source: 'Vinted', sellerId: 'a', sellerName: 'Książki <Ani>', sellerUrl: null, priority: 1, total: 6500, shipping: 1099, books: [{ offerId: 'o1', price: 2500, url: 'https://www.vinted.pl/items/2', volumes: [volume(7, 'Tom 1', 'Bibliografia'), volume(1, 'Tom 1')] }, { offerId: 'o2', price: 4000, url: 'https://www.vinted.pl/items/3', volumes: [volume(2, 'Tom 2', 'WH', true)] }] }];
  const html = sellersMarkup(sellers, escapeHtml);
  assert.match(html, /Od jednego sprzedawcy <small>1<\/small>/);
  assert.match(html, /<b>Książki &#60;Ani&#62;<\/b> <small>Vinted<\/small>/);
  assert.match(html, /2 brakujące książki w jednej paczce · razem 65,00\s?zł · wysyłka od 10,99\s?zł raz, nie 2 razy<\/p>/);
  assert.match(html, /href="https:\/\/www\.vinted\.pl\/items\/2"[^>]*>Tom 1<\/a> <small>Bibliografia t\. 7 · WH t\. 1<\/small>/);
  assert.match(html, /href="https:\/\/www\.vinted\.pl\/items\/3"[^>]*>★ Tom 2<\/a>/);
  assert.doesNotMatch(sellersMarkup([{ ...sellers[0], shipping: null }], escapeHtml), /wysyłka/);
  assert.equal(sellersMarkup([], escapeHtml), '');
  const nameless = sellersMarkup([{ ...sellers[0], sellerName: null, sellerId: '123', sellerUrl: 'https://www.vinted.pl/member/123' }], escapeHtml);
  assert.match(nameless, /<b><a href="https:\/\/www\.vinted\.pl\/member\/123"[^>]*>profil sprzedawcy \(nr 123\)<\/a><\/b>/);
  const many = sellersMarkup([{ ...sellers[0], books: Array.from({ length: 9 }, (_, index) => ({ offerId: `o${index}`, price: 1000, url: 'https://www.vinted.pl/items/9', volumes: [volume(index + 1, `Tom ${index + 1}`)] })) }], escapeHtml);
  assert.match(many, /<details class="collector-seller-more"><summary>i jeszcze 3<\/summary>/);
  const hunt = { summary: { missing: 2, withOffer: 2, belowWorth: 0, inBudget: 0, rare: 0, cost: 6500 }, items: [], sellers };
  hunt.items = sellers[0].books.map((book) => ({ ...book.volumes[0], section: null, cover: null, maxPrice: null, inBudget: false, rare: false, cheapest: { price: book.price, saving: 0, worth: null, source: 'Vinted', url: book.url }, liveOffers: 1 }));
  const page = huntMarkup(hunt, false, escapeHtml);
  assert.ok(page.indexOf('collector-sellers-section') > 0 && page.indexOf('collector-sellers-section') < page.indexOf('Oferty na braki'), 'nothing good: the sellers come first');
  hunt.items[0].inBudget = true;
  const order = huntMarkup(hunt, false, escapeHtml);
  assert.ok(order.indexOf('W Twojej cenie') < order.indexOf('collector-sellers-section') && order.indexOf('collector-sellers-section') < order.indexOf('Pozostałe'), 'between the good offers and the rest');
});

test('„Od ostatniej wizyty”: nothing when nothing happened; counts, a price drop, the budget badge and links otherwise', () => {
  const at = Date.parse('2026-11-29T12:00:00Z');
  const esc = (value) => String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const empty = { seenAt: null, since: '2026-11-22T12:00:00.000Z', newOffers: [], priceDrops: [], linked: [], copies: { owned: 0, ordered: 0 }, counts: { newOffers: 0, priceDrops: 0, linked: 0, inBudget: 0 } };
  assert.equal(digestMarkup(empty, esc, at), '');
  assert.equal(digestMarkup(null, esc, at), '');
  assert.equal(digestSinceText(empty, at), 'z ostatnich 7 dni');
  assert.equal(digestSinceText({ seenAt: 'x', since: '2026-11-28T10:00:00.000Z' }, at), 'od wczoraj');
  assert.equal(digestSinceText({ seenAt: 'x', since: '2026-11-26T10:00:00.000Z' }, at), 'od 3 dni');
  const item = { volumeId: 'v<1', collectionId: 'c1', collection: 'Herezja', number: 13, title: 'Nemezis', priority: true, price: 2200, before: 2900, inBudget: true, url: 'https://www.vinted.pl/items/1' };
  const html = digestMarkup({ ...empty, seenAt: 'x', since: '2026-11-27T12:00:00.000Z', priceDrops: [item], linked: [{ volumeId: 'v2', collectionId: 'c1', collection: 'Herezja', number: 2, title: 'Fałszywi bogowie', work: 'Fałszywi bogowie' }], copies: { owned: 1, ordered: 1 }, counts: { newOffers: 0, priceDrops: 1, linked: 1, inBudget: 1 } }, esc, at);
  assert.match(html, /Od ostatniej wizyty · od 2 dni/);
  assert.ok(html.includes('<b>1</b> tańsza oferta · <b>1</b> w Twojej cenie · katalog przypiął <b>1</b> książkę · <b>2</b> nowe egzemplarze (1 w drodze)'), html);
  assert.match(html, /<s>29,00\szł<\/s> 22,00\szł/);
  assert.ok(html.includes('data-read-open="v&#60;1" data-collection="c1">★ t. 13 Nemezis'), html);
  assert.ok(html.includes('w Twojej cenie</span>'), html);
  assert.match(html, /data-digest-seen/);
  assert.match(html, /<details class="collector-fold" open>/);
});

test('shelf value over time: the change in words, the line from two days, nothing before', () => {
  const points = [
    { day: '2026-10-29', value: 10000, owned: 2, spent: 0, finish: 0 },
    { day: '2026-11-29', value: 15600, owned: 3, spent: 0, finish: 0 },
  ];
  assert.equal(valueChangeMarkup(null), '');
  assert.equal(valueChangeMarkup({ points, change: 0, since: '2026-10-29' }), '');
  assert.match(valueChangeMarkup({ points, change: 5600, since: '2026-10-29' }), /is-up">\+56,00\szł w 31 dni</);
  assert.match(valueChangeMarkup({ points, change: -100, since: '2026-11-28' }), /is-down">−1,00\szł w 1 dzień</);
  assert.equal(valueChartMarkup({ points: points.slice(1) }), '');
  const chart = valueChartMarkup({ points });
  assert.match(chart, /<polyline class="collector-value-line" points="0,\d+ 600,4">/);
  assert.match(chart, /2026-10-29: 100,00\szł \(2 tomy\) → 2026-11-29: <b>156,00\szł<\/b> \(3 tomy\)/);
  assert.doesNotMatch(chart, /style=/);
});

test('long lists fold after the first rows; one row over the limit is shown, not folded', async () => {
  const { foldedRowsMarkup } = await import('./collector.js');
  const rows = (n) => Array.from({ length: n }, (_, i) => `<li>${i}</li>`);
  assert.equal(foldedRowsMarkup(rows(6), 5, 'x'), `<ol class="x">${rows(6).join('')}</ol>`);
  const html = foldedRowsMarkup(rows(9), 5, 'x');
  assert.match(html, /^<ol class="x">(<li>\d<\/li>){5}<\/ol><details class="collector-rows-fold"><summary>Pokaż pozostałe 4<\/summary><ol class="x">(<li>\d<\/li>){4}<\/ol><\/details>$/);
});

test('„Szukaj tomu”: titles without Polish marks, other translations and sub-series; a number is the volume number', async () => {
  const { volumeSearchText, volumeMatches, foldSearch } = await import('./collector.js');
  assert.equal(foldSearch('Łowca  Czarownic: Tom I'), 'lowca czarownic tom i');
  const search = volumeSearchText({ title: 'Fałszywi bogowie', originalTitle: 'False Gods', aliases: ['Fałszywi Bogowie (wyd. 2)'], section: 'Herezja' });
  const tile = { search, number: '2' };
  assert.equal(volumeMatches(tile, ''), true);
  assert.equal(volumeMatches(tile, 'falszyw'), true);
  assert.equal(volumeMatches(tile, 'false gods'), true);
  assert.equal(volumeMatches(tile, 'FAŁSZYWI 2'), true);
  assert.equal(volumeMatches(tile, 't. 2'), true);
  assert.equal(volumeMatches(tile, '12'), false);
  assert.equal(volumeMatches(tile, 'nemezis'), false);
  assert.equal(volumeMatches(tile, 'herezja'), true);
});

test('„Teraz w tej kolekcji”: the best buy with its offer, books on their way with „Doszła”, the volumes searched for', () => {
  const offer = (price, saving, extra = {}) => ({ price, saving, url: 'https://www.vinted.pl/items/1', source: 'Vinted', ...extra });
  const detail = {
    id: 's',
    name: 'WH',
    volumes: [
      volume({ id: 'a', number: 1, title: 'Tani', cheapest: offer(2000, 100), priority: false }),
      volume({ id: 'b', number: 2, title: 'Chciany', cheapest: offer(5000, -500), priority: true, maxPrice: 5000 }),
      volume({ id: 'c', number: 3, title: 'Jedzie', state: 'ordered', cheapest: null, copies: [{ id: 'k1', status: 'ordered' }] }),
      volume({ id: 'd', number: 4, title: 'Nieznany', cheapest: null, works: [] }),
    ],
  };
  const html = nextStepsMarkup(detail, escapeHtml);
  assert.match(html, /★ Najbardziej chcesz.*data-volume-open="b">t\. 2 Chciany/);
  assert.match(html, /w Twojej cenie do 50,00\s?zł/);
  assert.match(html, /href="https:\/\/www\.vinted\.pl\/items\/1" target="_blank" rel="noopener noreferrer">Otwórz ogłoszenie/);
  assert.match(html, /1 inny brak z ofertą/);
  assert.match(html, /data-step-arrived="k1" data-number="3">Doszła/);
  assert.match(html, /<b>1<\/b> tom nie ma jeszcze książki/);
  assert.doesNotMatch(html, /style=/);
  assert.equal(nextStepsMarkup({ id: 's', name: 'X', volumes: [volume({ state: 'owned', cheapest: null })] }, escapeHtml), '');
});

test('„Regał” in a collection: a plank per sub-series, spines from the volumes, the switch remembers nothing by itself', () => {
  const detail = {
    id: 's',
    name: 'WH',
    sections: ['Gaunt'],
    volumes: [
      volume({ id: 'a', number: 1, title: 'Pierwszy', state: 'owned', cover: '/api/image?u=1', cheapest: null, section: null }),
      volume({ id: 'b', number: 2, title: 'Drugi', section: 'Gaunt', cheapest: { price: 2000, saving: 300 } }),
      volume({ id: 'c', number: 3, title: 'Pominięty', section: 'Gaunt', state: 'skipped' }),
    ],
  };
  const { search, ...spine } = spineOf(detail.volumes[1]);
  assert.deepEqual(spine, { id: 'b', number: 2, title: 'Drugi', section: 'Gaunt', state: 'missing', cover: null, read: null, priority: false, price: 2000, deal: true, rare: false });
  assert.match(search, /drugi/);
  const html = collectionCaseMarkup(detail, escapeHtml);
  assert.equal((html.match(/<ol class="collector-case-row"/g) ?? []).length, 2);
  assert.match(html, /<h3 class="collector-section">Gaunt <small>0 z 1<\/small><\/h3>/);
  assert.doesNotMatch(html, /Pominięty/);
  assert.match(html, /data-read-open="a" data-collection="s"/);
  assert.match(wallSwitchMarkup('case'), /data-wall-mode="case" aria-pressed="true">Regał/);
  const full = collectionMarkup({ ...detail, totals: totals(), reading: null, unassigned: [] }, 'all', escapeHtml, { wall: 'case' });
  assert.match(full, /collector-walls is-case" data-filter="all"/);
  // The filters and „Szukaj tomu” stay on the bookcase; the spines carry what they read.
  assert.match(full, /data-volume-search/);
  assert.match(full, /<li class="collector-spine is-missing"[^>]* data-state="missing" data-reading="none" data-number="2" data-search="[^"]*drugi/);
});

test('the drawer browses the collection: the volumes before and after in the wall order, a head over the cover', () => {
  const detail = {
    sections: ['B'],
    volumes: [volume({ id: 'b1', number: 1, section: 'B' }), volume({ id: 'x2', number: 2, section: null }), volume({ id: 'x1', number: 1, section: null })],
  };
  assert.deepEqual(
    ['x1', 'x2', 'b1'].map((id) => {
      const { prev, next } = neighboursOf(detail, id);
      return [prev?.id ?? null, next?.id ?? null];
    }),
    [
      [null, 'x2'],
      ['x1', 'b1'],
      ['x2', null],
    ],
  );
  assert.deepEqual(neighboursOf(detail, 'nope'), { prev: null, next: null });
  const nav = drawerNavMarkup(neighboursOf(detail, 'x2'), escapeHtml);
  assert.match(nav, /data-volume-open="x1" data-step-dir="prev"[^>]*>← t\. 1 <span>Nekropolia<\/span>/);
  assert.match(nav, /data-volume-open="b1" data-step-dir="next"/);
  assert.equal(drawerNavMarkup({}, escapeHtml), '');
  const html = drawerMarkup(volume({ cover: '/api/image?u=9' }), escapeHtml, neighboursOf(detail, 'x2'));
  assert.match(html, /collector-drawer-head has-backdrop"><img class="collector-head-backdrop" src="\/api\/image\?u=9"/);
  assert.match(html, /collector-drawer-nav/);
});

test('„Blisko mety”: the covers of the last volumes with their offers, the cost of finishing, one „Kupiłem” for all', () => {
  const html = finishLineMarkup(
    [{ collectionId: 's', collection: 'WH', section: 'Gotrek <i Felix>', whole: false, have: 5, total: 7, cost: 6000, missing: [{ volumeId: 'a', number: 6, title: 'Szósty', cover: null, price: 2500, url: 'https://www.vinted.pl/items/6', source: 'Vinted' }, { volumeId: 'b', number: 7, title: 'Siódmy', cover: null, price: 3500, url: 'https://www.vinted.pl/items/7', source: 'Vinted' }] }],
    escapeHtml,
  );
  assert.match(html, /Brakuje 2 tomów<\/p><h4>WH · Gotrek &#60;i Felix&#62;<\/h4>/);
  assert.match(html, /5 z 7 → 7 z 7 za <b>60,00\s?zł<\/b>/);
  assert.match(html, /href="https:\/\/www\.vinted\.pl\/items\/7"/);
  assert.match(html, /data-hunt-ordered="a,b">Kupiłem wszystkie/);
  assert.doesNotMatch(html, /style=/);
  assert.equal(finishLineMarkup([], escapeHtml), '');
});

test('„Podpowiedź ceny”: the median and the lower quarter of the offers seen, each once; a suggestion in whole złoty; nothing from few', () => {
  const item = (offerId, price, buyable = false) => ({ offerId, price, buyable });
  const hint = priceHint([item('a', 3000), item('b', 4590), item('c', 5000), item('d', 6000), item('e', 9000), item('e', 9000), item('f', null), item('g', 4400, true)]);
  assert.deepEqual(hint, { count: 6, median: 4590, low: 4400, suggest: 4400, cheapestNow: 4400 });
  assert.equal(priceHint([item('a', 3000), item('b', 4000), item('c', 5000), item('d', 6000)]), null);
  const html = priceHintMarkup(hint, escapeHtml);
  assert.match(html, /Zwykle <b>45,90\s?zł<\/b>; co czwarta oferta za <b>44,00\s?zł<\/b> lub mniej <small>\(z 6 ofert/);
  assert.match(html, /Teraz jest oferta w tej cenie/);
  assert.match(html, /data-price-set="4400">Kupuję do 44,00\s?zł/);
  assert.equal(priceHintMarkup(null, escapeHtml), '');
  assert.equal(priceHint([item('a', 1250), item('b', 1250), item('c', 1300), item('d', 1400), item('e', 1500)]).suggest, 1200);
});

test('„Budżet miesiąca”: a quiet form without a budget; the month, what is left and the plan with a budget; over budget', () => {
  assert.match(budgetMarkup(null, escapeHtml), /<details class="collector-budget is-empty"><summary>Ustaw budżet miesiąca/);
  const budget = { monthly: 20000, month: '2026-11', spent: 5000, copies: 2, left: 15000, total: 7000, plan: [{ volumeId: 'v', collectionId: 's', collection: 'WH <1>', number: 6, title: 'Ogród', price: 4000, url: 'https://www.vinted.pl/items/6', deal: true }, { volumeId: 'w', collectionId: 's', collection: 'WH', number: 7, title: 'Siódmy', price: 3000, url: 'https://www.vinted.pl/items/7', deal: false }] };
  const html = budgetMarkup(budget, escapeHtml);
  assert.match(html, /Budżet: listopad<\/span><b>50,00\s?zł<\/b> z 200,00\s?zł · zostało <b>150,00\s?zł<\/b>/);
  assert.match(html, /W reszcie zmieścisz \(70,00\s?zł\)/);
  assert.match(html, /href="https:\/\/www\.vinted\.pl\/items\/6"[^>]*><b>40,00\s?zł<\/b> t\. 6 Ogród<small>WH &#60;1&#62;<\/small>/);
  assert.match(html, /name="monthly"[^>]*value="200"/);
  assert.doesNotMatch(html, /style=/);
  assert.match(budgetMarkup({ ...budget, spent: 25000, left: 0, plan: [], total: 0 }, escapeHtml), /is-over.*ponad o 50,00\s?zł.*Budżet tego miesiąca jest wykorzystany/);
});

test('confetti: SVG attributes only, the same every time; a complete collection shows it', () => {
  const svg = confettiMarkup();
  assert.equal(svg, confettiMarkup());
  assert.equal((svg.match(/<rect /g) ?? []).length, 36);
  assert.doesNotMatch(svg, /style=/);
  const detail = { id: 's', name: 'WH', sections: [], volumes: [volume({ id: 'a', number: 1, state: 'owned', cheapest: null })], totals: totals({ complete: true, percent: 100 }), reading: null, unassigned: [] };
  assert.match(collectionMarkup(detail, 'all', escapeHtml), /<p class="collector-complete" role="status"><svg class="collector-confetti"/);
  assert.match(collectionCaseMarkup(detail, escapeHtml), /<section class="collector-case is-complete">/);
});

test('„Od ostatniej wizyty”: books the catalogue linked alone keep the details folded', () => {
  const digest = { since: '2026-11-22T00:00:00Z', seenAt: null, counts: { newOffers: 0, priceDrops: 0, inBudget: 0, linked: 88 }, copies: { owned: 0, ordered: 0 }, newOffers: [], priceDrops: [], linked: [{ volumeId: 'v', collectionId: 's', number: 1, title: 'T', collection: 'WH', work: 'W' }] };
  const html = digestMarkup(digest, escapeHtml, Date.parse('2026-11-29T00:00:00Z'));
  assert.match(html, /katalog przypiął <b>88<\/b> książek/);
  assert.match(html, /<details class="collector-fold"><summary>Szczegóły/);
});
