// "Okazje": offers that can be bought now for clearly less than their edition is worth
// (deals.mjs on the server). The list is read on every visit; filter and order are applied here.
// Each deal can be rated ("was it real?"); rated deals are hidden unless asked for, so the list
// shows what is still to check, and the summary says how often the list was right.
import { coverMarkup, tidyOfferTitle } from '../core/bibliography.js';
import { dateMarkup, safeOfferHref } from '../core/formatters.js';
import { plural, zl } from '../core/valuation.js';
import { targetBadgeMarkup } from './price-targets.js';
import { installDealReview } from './deal-review.js';
import { swipeIgnored, swipeIntent, swipeOffset, swipeRelease, swipeSide } from './deals-swipe.js';
import { DEAL_KEY_LABELS, confirmPurchase, dealKeyAction, dealKeysIgnored, enterOwnedByControl, indexAfterRemoval, nextKeyMode, stepIndex } from './deals-keys.js';
import { recordPurchase } from './stock.js';

const CONDITION_LABELS = { new: 'nowa', very_good: 'bardzo dobra', good: 'dobra', satisfactory: 'zadowalająca', unknown: 'stan nieznany' };
const SORTS = {
  expected: (a, b) => (b.rank ?? b.expected ?? 0) - (a.rank ?? a.expected ?? 0) || b.saving - a.saving,
  saving: (a, b) => b.saving - a.saving,
  discount: (a, b) => b.discount - a.discount || b.saving - a.saving,
  newest: (a, b) => String(b.firstSeenAt || '').localeCompare(String(a.firstSeenAt || '')),
  price: (a, b) => a.price - b.price,
  demand: (a, b) => (b.demand?.median ?? -1) - (a.demand?.median ?? -1) || b.saving - a.saving,
};
const DEMAND_LABELS = { high: 'wysoki', medium: 'średni', low: 'niski' };
const LIQUIDITY_LABELS = { fast: 'schodzi szybko', normal: 'schodzi przeciętnie', slow: 'schodzi wolno' };

/** "schodzi szybko · 31% szans na sprzedaż w 30 dni · zwykle ~57 dni"; empty without data. */
export function liquidityLabel(liquidity) {
  if (!liquidity) return '';
  const days = liquidity.medianDays == null ? '' : liquidity.medianDays >= 365 ? ' · zwykle ponad rok' : ` · zwykle ~${liquidity.medianDays} dni`;
  return `${LIQUIDITY_LABELS[liquidity.level] || ''} · ${Math.round(liquidity.chance * 100)}% szans na sprzedaż w 30 dni${days}`;
}

/** "♥ 12 · popyt wysoki (mediana 9 polubień w 5 ofertach Vinted)"; empty without data. */
export function demandLabel(item) {
  const own = item.favourites == null ? '' : `♥ ${item.favourites}`;
  const demand = item.demand
    ? `popyt ${DEMAND_LABELS[item.demand.level] || item.demand.level} (mediana ${item.demand.median} ${plural(item.demand.median, 'polubienie', 'polubienia', 'polubień')} w ${item.demand.offers} ${plural(item.demand.offers, 'ofercie', 'ofertach', 'ofertach')} Vinted)`
    : '';
  return [own, demand].filter(Boolean).join(' · ');
}
export const VERDICT_LABELS = { good: 'Trafna', wrong_match: 'Złe przypisanie', condition: 'Inny stan / zestaw', overvalued: 'Wycena zawyżona' };
const VERDICT_HINTS = {
  good: 'Naprawdę wyraźnie tańsza, niż jest warta — nadaje się do odsprzedaży',
  wrong_match: 'Oferta przypisana do innej książki albo innego wydania',
  condition: 'Egzemplarz w gorszym stanie niż przyjęty, zestaw, brak tomu itp.',
  overvalued: 'Przypisanie dobre, ale książka nie jest tyle warta',
};
const LEVELS = { high: 'wysokiej', medium: 'średniej', low: 'niskiej' };

/**
 * The deals to show: without low-confidence valuations and without rated ones unless asked,
 * in the chosen order. `keep`: offers rated during this visit stay visible, with their undo.
 */
export function visibleDeals(items, { includeLow = false, showRated = false, showHidden = false, onlyWatched = false, hideHabit = false, onlyCheapest = false, sort = 'expected', keep = new Set() } = {}) {
  return items
    .filter((item) => keep.has(item.offerId) || ((includeLow || item.confidence !== 'low') && (showRated || !item.verdict) && (showHidden || !item.hidden) && (!onlyWatched || item.watched) && (!hideHabit || !item.habit) && (!onlyCheapest || item.cheapestLive)))
    .sort(SORTS[sort] || SORTS.expected);
}

/**
 * „Mój”: one card per book — the first deal of each catalogue book in the list order, carrying how
 * many more deals the same book has (moreOfBook); a book the owner opened shows all. Pure (tested).
 */
export function oneBestPerBook(items, open = new Set()) {
  const counts = new Map();
  for (const item of items) if (item.workId) counts.set(item.workId, (counts.get(item.workId) || 0) + 1);
  const seen = new Set();
  const out = [];
  for (const item of items) {
    if (!item.workId || open.has(item.workId)) {
      out.push(item);
      continue;
    }
    if (seen.has(item.workId)) continue;
    seen.add(item.workId);
    const more = counts.get(item.workId) - 1;
    out.push(more ? { ...item, moreOfBook: more } : item);
  }
  return out;
}

/** "jeszcze 2 oferty tej książki" under the best deal of a book in „Mój”. Pure. */
function bookMoreMarkup(item, escapeHtml) {
  if (!item.moreOfBook) return '';
  return `<small><button type="button" class="link-button deal-book-more" data-deal-book-more="${escapeHtml(item.workId)}">+ jeszcze ${item.moreOfBook} ${plural(item.moreOfBook, 'oferta', 'oferty', 'ofert')} tej książki</button></small>`;
}

/** "12 okazji · 94 ukryte (niska wiarygodność wyceny) · 5 ocenionych ukrytych". */
export function dealsCountLabel(items, shown, { onlyCheapest = false } = {}) {
  const visible = new Set(shown.map((item) => item.offerId));
  const allHidden = items.filter((item) => !visible.has(item.offerId));
  // Items cut by „Tylko najtańsze w wydaniu” are counted on their own, not as low-confidence or rated.
  const notCheapest = onlyCheapest ? allHidden.filter((item) => !item.cheapestLive) : [];
  const hiddenItems = onlyCheapest ? allHidden.filter((item) => item.cheapestLive) : allHidden;
  const boxed = hiddenItems.filter((item) => item.hidden).length;
  const hidden = hiddenItems.filter((item) => !item.hidden);
  const rated = hidden.filter((item) => item.verdict).length;
  const low = hidden.length - rated;
  const pricier = notCheapest.length;
  return `${shown.length} ${plural(shown.length, 'okazja', 'okazje', 'okazji')}${pricier ? ` · ${pricier} ${plural(pricier, 'ukryta', 'ukryte', 'ukrytych')} przez „Tylko najtańsze w wydaniu”` : ''}${boxed ? ` · ${boxed} ${plural(boxed, 'odłożona lub odrzucona', 'odłożone lub odrzucone', 'odłożonych lub odrzuconych')}` : ''}${low ? ` · ${low} ${plural(low, 'ukryta', 'ukryte', 'ukrytych')} (niska wiarygodność wyceny)` : ''}${rated ? ` · ${rated} ${plural(rated, 'oceniona ukryta', 'ocenione ukryte', 'ocenionych ukrytych')}` : ''}`;
}

/** "Ocenione: 12 — trafna 7 (58%) · złe przypisanie 3 … Przy wiarygodności średniej trafne 4 z 6." */
export function verdictSummaryLabel(summary) {
  if (!summary?.total) return 'Ocenione: 0. Oceń kilka okazji przyciskami przy ofercie — wtedy będzie widać, jak często lista ma rację.';
  const { total, counts = {}, byConfidence = {} } = summary;
  const parts = Object.keys(VERDICT_LABELS)
    .filter((key) => counts[key])
    .map((key) => `${VERDICT_LABELS[key].toLowerCase()} ${counts[key]}${key === 'good' ? ` (${Math.round((100 * counts[key]) / total)}%)` : ''}`);
  const perLevel = Object.entries(LEVELS)
    .filter(([key]) => byConfidence[key]?.total)
    .map(([key, label]) => `przy wiarygodności ${label} trafne ${byConfidence[key].good} z ${byConfidence[key].total}`);
  const levels = perLevel.join('; ');
  return `Ocenione: ${total} — ${parts.join(' · ')}${levels ? `. ${levels[0].toUpperCase()}${levels.slice(1)}` : ''}.`;
}

const TRIAGE_ACTIONS = [
  ['seen', 'Obejrzane', 'Obejrzałem — chowa okazję z listy'],
  ['snoozed', 'Odłóż do jutra', 'Wróci za dobę albo wcześniej, gdy sprzedawca obniży cenę'],
  ['dismissed', 'Nie dla mnie', 'Chowa okazję; wróci tylko, gdy cena spadnie'],
];
const TRIAGE_STATE_LABELS = { seen: 'Obejrzana', snoozed: 'Odłożona do jutra', dismissed: 'Odrzucona' };
const RETURNED_LABELS = { price_drop: 'wróciła: obniżka po odrzuceniu', snooze_over: 'wróciła: koniec odłożenia' };

/** "3 nowe, 2 odłożone"; the other states only when there are some. Empty without counts. */
export function triageCountsLabel(triage) {
  const counts = triage?.counts;
  if (!counts) return '';
  return [
    `${counts.new || 0} nowe`,
    `${counts.snoozed || 0} ${plural(counts.snoozed || 0, 'odłożona', 'odłożone', 'odłożonych')}`,
    counts.seen ? `${counts.seen} ${plural(counts.seen, 'obejrzana', 'obejrzane', 'obejrzanych')}` : '',
    counts.dismissed ? `${counts.dismissed} ${plural(counts.dismissed, 'odrzucona', 'odrzucone', 'odrzuconych')}` : '',
  ]
    .filter(Boolean)
    .join(', ');
}

/** Three triage buttons of a visible deal, or its state with "Cofnij" when it is set aside. */
export function triageMarkup(item, escapeHtml) {
  const id = escapeHtml(item.offerId);
  const returned = item.triage?.returned && RETURNED_LABELS[item.triage.returned];
  const badge = returned ? `<span class="deal-returned">${escapeHtml(returned)}</span>` : '';
  if (item.hidden && item.triage)
    return `<div class="deal-triage is-set"><small>${escapeHtml(TRIAGE_STATE_LABELS[item.triage.state] || item.triage.state)}</small><button type="button" class="link-button" data-deal-untriage="${id}">Cofnij</button></div>`;
  return `${badge ? `<div class="deal-triage-flag">${badge}</div>` : ''}<div class="deal-triage" role="group" aria-label="Skrzynka okazji">${TRIAGE_ACTIONS.map(
    ([state, label, hint]) => `<button type="button" class="deal-triage-button" data-deal-triage="${id}" data-state="${state}" title="${escapeHtml(hint)} (klawisz ${DEAL_KEY_LABELS[state]})" aria-keyshortcuts="${DEAL_KEY_LABELS[state]}">${escapeHtml(label)}</button>`,
  ).join('')}</div>`;
}

/** "Kupiłem": the copy goes to the stock register (Łowca → Zapas), no amounts. */
/** Tryb „Mój”: in which of the owner's series this book is missing. Pure (tested). */
export function mySeriesMarkup(item, escapeHtml) {
  if (!item.mySeries?.length) return '';
  return `<small class="deal-series">★ Brakuje w serii ${item.mySeries.map((name) => `„${escapeHtml(name)}”`).join(', ')}${item.myPriority ? ' · <b>najbardziej chcesz</b>' : ''}</small>`;
}

export function boughtMarkup(item, escapeHtml) {
  return `<div class="deal-triage deal-bought"><button type="button" class="deal-triage-button" data-deal-bought="${escapeHtml(item.offerId)}" title="Zapisuje w zapasie, że kupiłeś tę książkę (bez kwot) (klawisz B)" aria-keyshortcuts="B">Kupiłem</button></div>`;
}

/** The first action of a deal: open the listing at the source (the decision is taken there). Pure (tested). */
export function openListingMarkup(item, escapeHtml) {
  return `<a class="button primary deal-open-listing" href="${escapeHtml(safeOfferHref(item.url))}" target="_blank" rel="noopener noreferrer" title="Otwiera ogłoszenie w nowej karcie (${escapeHtml(item.source)}; klawisz O)" aria-keyshortcuts="O">Otwórz ogłoszenie ↗</a>`;
}

function verdictMarkup(item, escapeHtml) {
  if (item.verdict)
    return `<div class="deal-verdict is-rated"><small>Ocena: <b>${escapeHtml(VERDICT_LABELS[item.verdict] || item.verdict)}</b></small><button type="button" class="link-button" data-deal-unrate="${escapeHtml(item.offerId)}">Cofnij</button></div>`;
  // Rating is rare next to the buying decision: folded behind one "Oceń" button.
  return `<details class="deal-rate"><summary>Oceń</summary><div class="deal-verdict" role="group" aria-label="Oceń okazję">${Object.entries(VERDICT_LABELS)
    .map(([key, label]) => `<button type="button" class="deal-verdict-chip" data-deal-rate="${escapeHtml(item.offerId)}" data-verdict="${key}" title="${escapeHtml(VERDICT_HINTS[key])}">${escapeHtml(label)}</button>`)
    .join('')}</div></details>`;
}

const loose = (value) => String(value || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ł]+/g, ' ').trim();

/** The book link repeats nothing: the book's title when the listing names it otherwise, else a plain "strona książki". */
function workLinkMarkup(item, escapeHtml) {
  const same = loose(item.workTitle) && loose(item.title).includes(loose(item.workTitle));
  return `<small>↳ <button type="button" class="link-button" data-deal-work="${escapeHtml(item.workId)}" title="Strona książki: ${escapeHtml(item.workTitle)}">${same ? 'strona książki' : escapeHtml(item.workTitle)}</button></small>`;
}

/** "obniżka −12%" badge when the seller lowered the price (item.priceDrop = { from, percent }); else empty. */
export function priceDropMarkup(item, { escapeHtml, money }) {
  const drop = item.priceDrop;
  if (!drop || !(drop.percent > 0)) return '';
  const hint = `Sprzedawca obniżył cenę z ${money(drop.from)} do ${money(item.price)} (−${drop.percent}%)`;
  return `<span class="deal-price-drop" title="${escapeHtml(hint)}" aria-label="${escapeHtml(hint)}">obniżka −${escapeHtml(drop.percent)}%</span>`;
}

/** „Nowa nie drożej: Empik 39,90 zł”: a new copy of the edition costs no more than this used offer (item.newCheaper); only a mark. */
export function newCheaperMarkup(item, { escapeHtml, money }) {
  const found = item.newCheaper;
  if (!found) return '';
  return `<a class="deal-new-cheaper" href="${escapeHtml(safeOfferHref(found.url))}" target="_blank" rel="noopener noreferrer" title="Nowy egzemplarz tego wydania w sklepie kosztuje tyle samo lub mniej niż ta oferta (ceny bez wysyłki)">Nowa nie drożej: ${escapeHtml(found.source)} ${escapeHtml(money(found.price))} ↗</a>`;
}

/** Watch or stop watching a seller (watched-sellers.mjs). */
export const setWatched = (json, source, sellerId, on) =>
  on
    ? json('/api/watched-sellers', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ source, sellerId }) })
    : json(`/api/watched-sellers/${encodeURIComponent(source)}/${encodeURIComponent(sellerId)}`, { method: 'DELETE', headers: { 'content-type': 'application/json' } });

/** „Zwykle odrzucasz: wydawca X (12 z 14)”: only a mark, nothing is hidden by it. */
export function habitMarkup(item, { escapeHtml }) {
  if (!item.habit) return '';
  const text = `zwykle odrzucasz: ${item.habit.label} (${item.habit.dismissed} z ${item.habit.total})`;
  return `<span class="deal-habit" title="Z Twoich decyzji z ostatnich 90 dni; tylko znacznik">${escapeHtml(text)}</span>`;
}

/** „Alarm ceny tomu”: the offer is at or under „Kupuję do” of a missing collection volume (collector-alarm.mjs). */
export function alarmMarkup(item, { escapeHtml, money }) {
  if (!item.alarm?.label) return '';
  return `<span class="value-confidence is-high deal-alarm" title="Cena z „Kupuję do” tomu w Kolekcji — niezależnie od wyceny">★ ${escapeHtml(item.alarm.label)} · w Twojej cenie (do ${escapeHtml(money(item.alarm.maxPrice))})</span>`;
}

/** „Prawie okazje”: a hint of the price after a usual cut; not a target. */
export function nearMarkup(item, { escapeHtml, money }) {
  if (!item.near) return '';
  const drops = item.near.drops ? `obniżona ${item.near.drops.count} ${item.near.drops.count === 1 ? 'raz' : 'razy'}, ostatnio −${item.near.drops.lastPercent}%; ` : '';
  return `<span class="deal-near" title="Podpowiedź z historii obniżek sprzedawców, nie cena docelowa">${escapeHtml(drops)}po zwykłej obniżce (ok. ${escapeHtml(money(item.near.suggested))}) byłaby okazją</span>`;
}

/** „Obserwuj sprzedawcę” / „Obserwowany”: only for an offer whose source gave a seller id. */
export function watchMarkup(item, { escapeHtml }) {
  if (!item.sellerId) return '';
  const attrs = `data-deal-watch data-source="${escapeHtml(item.source)}" data-seller="${escapeHtml(item.sellerId)}" data-on="${item.watched ? '1' : ''}"`;
  return item.watched
    ? `<span class="deal-watched">obserwowany</span> <button type="button" class="link-button" ${attrs}>Przestań obserwować</button>`
    : `<button type="button" class="link-button" ${attrs} title="Nowe oferty tego sprzedawcy trafią do okazji, gdy są choć trochę poniżej wyceny">Obserwuj sprzedawcę</button>`;
}

/** The page allows no inline style (CSP): the positions travel in data-left / data-width and are set here. */
export function applyGauges(root) {
  root.querySelectorAll('[data-left]').forEach((element) => {
    element.style.left = `${element.dataset.left}%`;
    if (element.dataset.width) element.style.width = `${element.dataset.width}%`;
  });
}

/** Price against the valuation range on one scale: the band is worthLow–worthHigh, the tick the worth, the dot the price. Pure (tested). */
export function gaugeMarkup(item, { escapeHtml, money }) {
  const high = Number(item.worthHigh) || Number(item.worth) || 0;
  const low = Number(item.worthLow) || Number(item.worth) || 0;
  const price = Number(item.price) || 0;
  const max = Math.max(high, price, Number(item.worth) || 0) * 1.1;
  if (!(max > 0)) return '';
  const at = (value) => Math.max(0, Math.min(100, (value / max) * 100)).toFixed(1);
  const label = `Cena ${money(price)}, wycena ${money(item.worth)} (${money(low)}–${money(high)})`;
  return `<div class="deal-gauge" role="img" aria-label="${escapeHtml(label)}"><span class="deal-gauge-band" data-left="${at(low)}" data-width="${(at(high) - at(low)).toFixed(1)}"></span><span class="deal-gauge-worth" data-left="${at(item.worth)}"></span><span class="deal-gauge-price" data-left="${at(price)}"></span></div>`;
}

/**
 * Medium/high: one worth with its range. Low confidence: no single number as fact, the valuation
 * range (the deal carries no min–max of live offers) and a „Kupuję do…” shortcut to the edition page.
 */
export function worthMarkup(item, { escapeHtml }) {
  const range = `${Math.round(item.worthLow / 100)}–${zl(item.worthHigh)}`;
  if (item.confidence !== 'low') return `<span>warta ~${zl(item.worth)} <small>(${range})</small></span>`;
  const target = item.editionId ? `<button type="button" class="button secondary compact deal-target-open" data-deal-target="${escapeHtml(item.editionId)}" title="Otwiera wydanie, gdzie ustawisz cenę „Kupuję do”">Kupuję do…</button>` : '';
  return `<span class="deal-check" title="Wycena ma niską wiarygodność (mało obserwacji) — to nie jest pewna wartość">do sprawdzenia</span><span>wycena orientacyjnie <small>${range}</small></span>${target}`;
}

export function dealMarkup(item, { escapeHtml, money, now = new Date() }) {
  const demand = demandLabel(item);
  const basis = [item.sold ? `${item.sold} ${plural(item.sold, 'sprzedaż', 'sprzedaże', 'sprzedaży')}` : '', item.live ? `${item.live} ${plural(item.live, 'oferta', 'oferty', 'ofert')}` : ''].filter(Boolean).join(', ');
  return `<article class="deal-row${item.suspicious ? ' is-suspicious' : ''}" data-deal-offer="${escapeHtml(item.offerId)}" tabindex="-1" aria-label="${escapeHtml(`${tidyOfferTitle(item.title)}, za ${money(item.price)}, oszczędność ${zl(item.saving)}`)}">${coverMarkup(item.image, item.title, { size: 'sm', escapeHtml })}<div class="deal-copy"><button type="button" class="link-button deal-title" data-deal-open="${escapeHtml(item.offerId)}" aria-keyshortcuts="D" title="${escapeHtml(item.title)}">${escapeHtml(tidyOfferTitle(item.title))}</button><small>${escapeHtml(item.source)}${item.copies > 1 ? ` · <span title="Sklep ma tyle egzemplarzy tego wydania w tej cenie i stanie: jedna okazja, w wycenie jedna cena">${Number(item.copies)} egz. w tej cenie</span>` : ''} · ${escapeHtml(CONDITION_LABELS[item.condition] || item.condition)} · wykryta ${dateMarkup(item.firstSeenAt, now)}${item.lastSeenAt ? ` · widziana ${dateMarkup(item.lastSeenAt, now)}` : ''}${item.maybeGone ? ' · <span class="deal-warning" title="Źródło było czytane, a ta oferta nie była odświeżana od ponad 48 godzin — sprawdź, czy jeszcze jest">może nieaktualna</span>' : ''}${demand ? ` · <span class="deal-demand${item.demand ? ` is-${escapeHtml(item.demand.level)}` : ''}" title="Polubienia tej oferty i mediana polubień pozostałych ofert tego wydania na Vinted — im więcej, tym częściej oferty schodzą">${escapeHtml(demand)}</span>` : ''}</small>${workLinkMarkup(item, escapeHtml)}${bookMoreMarkup(item, escapeHtml)}${mySeriesMarkup(item, escapeHtml)}${item.suspicious ? '<small class="deal-warning">Bardzo daleko od wyceny — sprawdź, czy oferta jest przypisana do właściwej książki i czy to jeden egzemplarz.</small>' : ''}${gaugeMarkup(item, { escapeHtml, money })}${item.liquidity ? `<small class="deal-liquidity is-${escapeHtml(item.liquidity.level)}" title="Z czasu wystawienia i sprzedaży ofert tego wydania na Vinted">${escapeHtml(liquidityLabel(item.liquidity))}</small>` : ''}</div><div class="deal-numbers" title="${escapeHtml((item.reasons || []).join(' '))}"><strong class="deal-saving">−${zl(item.saving)}</strong>${item.expected != null ? `<span class="deal-expected" title="Oszczędność × szansa sprzedaży w 30 dni: liczba do porównywania okazji (kolejność listy), nie zysk — bez kosztów i opłat">wartość okazji ~${zl(item.expected)}</span>` : ''}<span class="deal-price">−${item.discount}% · za <b>${money(item.price)}</b></span>${priceDropMarkup(item, { escapeHtml, money })}${item.cheapestLive ? '<span class="deal-cheapest" title="Cena niższa niż każda inna żywa oferta tego wydania">najtańsza</span>' : ''}${newCheaperMarkup(item, { escapeHtml, money })}${watchMarkup(item, { escapeHtml })}${habitMarkup(item, { escapeHtml })}${nearMarkup(item, { escapeHtml, money })}${targetBadgeMarkup(item, { escapeHtml, money })}${alarmMarkup(item, { escapeHtml, money })}${worthMarkup(item, { escapeHtml })}<small><span class="value-confidence is-${escapeHtml(item.confidence)}">wiarygodność ${escapeHtml(item.confidenceLabel)}</span> ${escapeHtml(basis)}</small></div><div class="deal-actions">${openListingMarkup(item, escapeHtml)}${triageMarkup(item, escapeHtml)}${boughtMarkup(item, escapeHtml)}${verdictMarkup(item, escapeHtml)}</div></article>`;
}

export function installDeals({ $, json, escapeHtml, money, openOfferDrawer, openWork, toast = () => {}, scope = () => '' }) {
  const list = $('#dealsList');
  if (!list) return { refresh: async () => {} };
  let items = [];
  let nearItems = [];
  let hadShown = false;
  let summary = null;
  let triage = null;
  const keep = new Set();
  let abortSwipe = () => {}; // set by installSwipe: a render drops a gesture in progress
  const pendingTriage = new Set(); // deals with a triage call in flight: gesture, keys and buttons skip them
  /**
   * „Mój” is a collector's mode: the chance to sell and the „deal value” built on it mean nothing
   * there, so that order is not offered and the biggest saving in złoty comes first.
   */
  function mineSort() {
    const select = $('#dealsSort');
    if (!select) return;
    const mine = document.body.dataset.mode === 'mine';
    for (const option of select.options) if (option.value === 'expected' || option.value === 'demand') option.hidden = mine;
    if (mine && (select.value === 'expected' || select.value === 'demand')) {
      select.dataset.sandboxSort = select.value;
      select.value = 'saving';
    } else if (!mine && select.dataset.sandboxSort) {
      // Back in the sandbox: its own order again, unless the owner picked another one in „Mój”.
      if (select.value === 'saving') select.value = select.dataset.sandboxSort;
      delete select.dataset.sandboxSort;
    }
  }
  let restoreKeyFocus = () => {};
  /** Books whose every deal the owner opened in „Mój”. */
  const openBooks = new Set(); // set by installKeys: after every render the keyboard cursor comes back
  function render() {
    abortSwipe();
    mineSort();
    const nearOn = Boolean($('#dealsShowNear')?.checked);
    const shown = visibleDeals(nearOn ? nearItems : items, { includeLow: $('#dealsIncludeLow').checked, showRated: $('#dealsShowRated').checked, showHidden: $('#dealsShowHidden').checked, onlyWatched: $('#dealsOnlyWatched')?.checked, hideHabit: $('#dealsHideHabit')?.checked, onlyCheapest: $('#dealsOnlyCheapest')?.checked, sort: $('#dealsSort').value, keep });
    const folded = ['#dealsShowRated', '#dealsOnlyWatched', '#dealsOnlyCheapest', '#dealsHideHabit', '#dealsShowHidden'].filter((id) => $(id)?.checked).length;
    $('#dealsMoreSummary').textContent = folded ? `Więcej filtrów (włączone: ${folded})` : 'Więcej filtrów';
    // Once, when the list turns empty because a folded filter hides the deals: the hint below names it.
    if (!shown.length && hadShown && !nearOn && folded > 0 && items.length) $('#dealsMoreFilters').open = true;
    hadShown = shown.length > 0;
    $('#dealsCount').textContent = nearOn ? `${shown.length} prawie okazji (podpowiedź z historii obniżek)` : dealsCountLabel(items, shown, { onlyCheapest: Boolean($('#dealsOnlyCheapest')?.checked) });
    $('#dealsVerdicts').textContent = verdictSummaryLabel(summary);
    $('#dealsVerdicts').hidden = !summary?.total;
    $('#dealsTriage').textContent = triageCountsLabel(triage);
    const nav = $('#dealsNavCount');
    if (nav) nav.textContent = dealsCountLabel(items, visibleDeals(items)).split(' · ')[0];
    // „Mój”: the best deal of each book, the rest behind „jeszcze N ofert tej książki”.
    const listed = document.body.dataset.mode === 'mine' ? oneBestPerBook(shown, openBooks) : shown;
    if (!nearOn && listed.length < shown.length) $('#dealsCount').textContent += ` · ${listed.length} ${plural(listed.length, 'książka', 'książki', 'książek')}`;
    list.innerHTML = shown.length
      ? listed.map((item) => dealMarkup(item, { escapeHtml, money })).join('')
      : `<p class="inline-note">${nearOn ? 'Brak „prawie okazji”: potrzeba co najmniej 30 zaobserwowanych obniżek cen i ofert wiszących 14 dni lub już obniżanych.' : items.length && $('#dealsOnlyCheapest')?.checked && items.some((item) => !item.cheapestLive) ? 'Pozostałe okazje są ukryte przez „Tylko najtańsze w wydaniu” (inna oferta tego wydania jest tańsza lub tej samej ceny) — wyłącz przełącznik, aby je zobaczyć.' : items.length ? 'Pozostałe okazje są ukryte (niska wiarygodność wyceny, już ocenione albo odłożone) — zaznacz pole powyżej, aby je zobaczyć.' : 'Brak okazji: żadna dostępna oferta nie jest wyraźnie poniżej wyceny swojego wydania. Wycena potrzebuje co najmniej dwóch innych cen tego samego wydania.'}</p>`;
    applyGauges(list);
    list.querySelectorAll('[data-deal-open]').forEach((button) => button.addEventListener('click', () => openOfferDrawer(button.dataset.dealOpen)));
    list.querySelectorAll('[data-deal-target]').forEach((button) => button.addEventListener('click', () => document.dispatchEvent(new CustomEvent('bookflip-open-edition', { detail: { editionId: button.dataset.dealTarget } }))));
    list.querySelectorAll('[data-deal-book-more]').forEach((button) =>
      button.addEventListener('click', () => {
        openBooks.add(button.dataset.dealBookMore);
        render();
      }),
    );
    list.querySelectorAll('[data-deal-work]').forEach((button) => button.addEventListener('click', () => openWork(button.dataset.dealWork)));
    list.querySelectorAll('[data-deal-rate]').forEach((button) => button.addEventListener('click', () => rate(button.dataset.dealRate, button.dataset.verdict)));
    list.querySelectorAll('[data-deal-triage]').forEach((button) => button.addEventListener('click', () => setTriage(button.dataset.dealTriage, button.dataset.state)));
    list.querySelectorAll('[data-deal-untriage]').forEach((button) => button.addEventListener('click', () => setTriage(button.dataset.dealUntriage, null)));
    list.querySelectorAll('[data-deal-bought]').forEach((button) => button.addEventListener('click', () => void recordPurchase({ json, toast, body: { offerId: button.dataset.dealBought } })));
    list.querySelectorAll('[data-deal-watch]').forEach((button) => button.addEventListener('click', () => toggleWatch(button.dataset.source, button.dataset.seller, !button.dataset.on)));
    list.querySelectorAll('[data-deal-unrate]').forEach((button) => button.addEventListener('click', () => rate(button.dataset.dealUnrate, null)));
    restoreKeyFocus();
  }
  async function toggleWatch(source, sellerId, on) {
    try {
      await setWatched(json, source, sellerId, on);
    } catch {
      toast('Nie udało się zmienić obserwacji sprzedawcy.');
      return;
    }
    document.dispatchEvent(new CustomEvent('bookflip-watch-changed'));
  }
  async function rate(offerId, verdict) {
    const url = `/api/deals/${encodeURIComponent(offerId)}/verdict`;
    // Every write, DELETE too, must be JSON: the server refuses other writes (tailscale-access.mjs).
    const headers = { 'content-type': 'application/json' };
    try {
      const result = verdict
        ? await json(url, { method: 'PUT', headers, body: JSON.stringify({ verdict }) })
        : await json(url, { method: 'DELETE', headers });
      serial += 1; // a reload that started before this verdict would bring the old state back
      summary = result.verdicts;
      const item = items.find((entry) => entry.offerId === offerId) || nearItems.find((entry) => entry.offerId === offerId);
      if (item) item.verdict = result.verdict;
      keep.add(offerId);
    } catch {
      // The verdict line is hidden while nothing is rated; an error must still show.
      $('#dealsVerdicts').hidden = false;
      $('#dealsVerdicts').textContent = 'Nie udało się zapisać oceny.';
      return;
    }
    render();
  }
  // Seen / snoozed / dismissed: the deal leaves the list and a toast offers the undo (DELETE).
  async function setTriage(offerId, state, { held = false } = {}) {
    if (pendingTriage.has(offerId) && !held) return; // already in flight: no double write, no double toast
    pendingTriage.add(offerId);
    try {
      await writeTriage(offerId, state);
    } finally {
      pendingTriage.delete(offerId);
    }
  }
  async function writeTriage(offerId, state) {
    const url = `/api/deals/${encodeURIComponent(offerId)}/triage`;
    const headers = { 'content-type': 'application/json' };
    try {
      if (state) await json(url, { method: 'PUT', headers, body: JSON.stringify({ state }) });
      else await json(url, { method: 'DELETE', headers });
    } catch {
      // The verdict line is hidden while nothing is rated; an error must still show.
      $('#dealsVerdicts').hidden = false;
      $('#dealsVerdicts').textContent = 'Nie udało się zapisać decyzji.';
      return;
    }
    await refresh();
    if (state)
      toast(`${TRIAGE_STATE_LABELS[state]}.`, { label: 'Cofnij', onClick: () => setTriage(offerId, null), onError: () => toast('Nie udało się cofnąć.') });
  }
  // „Przegląd”: the deals of the current filters one by one (deal-review.js); the list waits hidden.
  const review = installDealReview({
    $,
    json,
    escapeHtml,
    money,
    toast,
    getDeals: () => visibleDeals(items, { includeLow: $('#dealsIncludeLow').checked, showRated: false, showHidden: false, sort: $('#dealsSort').value }),
    onClose: () => {
      list.hidden = false;
      void refresh();
      $('#dealsReviewStart').focus();
    },
  });
  $('#dealsReviewStart').addEventListener('click', () => {
    list.hidden = true;
    review.open();
  });
  $('#dealsShowHidden').addEventListener('change', render);
  $('#dealsIncludeLow').addEventListener('change', render);
  $('#dealsShowRated').addEventListener('change', render);
  $('#dealsOnlyWatched')?.addEventListener('change', render);
  $('#dealsHideHabit')?.addEventListener('change', render);
  $('#dealsOnlyCheapest')?.addEventListener('change', render);
  $('#dealsShowNear')?.addEventListener('change', render);
  document.addEventListener('bookflip-watch-changed', () => void refresh());
  $('#dealsSort').addEventListener('change', render);
  // An older reply must not overwrite a newer state (a verdict saved while the list reloads).
  let serial = 0;
  async function refresh() {
    const request = ++serial;
    try {
      // Tryb „Mój”: only the deals of my series (?scope=mine, my-series.mjs).
      const data = await json(scope() ? '/api/deals?scope=' + encodeURIComponent(scope()) : '/api/deals');
      if (request !== serial) return;
      ({ items, verdicts: summary = null, triage = null } = data);
      nearItems = data.near || [];
      keep.clear();
    } catch {
      if (request !== serial) return;
      list.innerHTML = '<p class="inline-note">Nie udało się odczytać okazji.</p>';
      return;
    }
    render();
    showPendingDeal();
  }
  // A notification opened the app at one deal (?view=deals&deal=<id>): at the first render of the
  // visible list scroll to its card and mark it, or say why it is not there. Then the parameter is gone.
  let pendingDeal = dealFromSearch(location.search);
  function showPendingDeal() {
    if (!pendingDeal || !list.offsetParent) return;
    const findCard = () => [...list.querySelectorAll('[data-deal-offer]')].find((element) => element.dataset.dealOffer === pendingDeal);
    let card = findCard();
    // „Mój” folds the other deals of a book under its best one: open that book and look again.
    const folded = !card && items.find((item) => item.offerId === pendingDeal && item.workId && !openBooks.has(item.workId));
    if (folded && document.body.dataset.mode === 'mine') {
      openBooks.add(folded.workId);
      render();
      card = findCard();
    }
    if (card) {
      card.classList.add('is-targeted');
      card.scrollIntoView({ block: 'center' });
    } else if ([...items, ...nearItems].some((item) => item.offerId === pendingDeal)) {
      toast('Ta okazja jest ukryta przez filtry listy (oceniona, odłożona albo niska wiarygodność).');
    } else {
      toast('Ta okazja nie jest już na liście (sprzedana, oceniona albo wygasła).');
    }
    pendingDeal = null;
    const url = new URL(location.href);
    if (url.searchParams.has('deal')) {
      url.searchParams.delete('deal');
      history.replaceState(history.state, '', url.pathname + url.search + url.hash);
    }
  }
  installKeys();
  installSwipe();
  return { refresh };

  // Phone: drag a card sideways — left „Nie dla mnie”, right „Obejrzane” (deals-swipe.js has the rules).
  // Same triage call and „Cofnij” toast as the buttons; „Kupiłem” has no gesture. The list still
  // scrolls: touch-action: pan-y in CSS, and a movement that is mostly vertical is never ours.
  function installSwipe() {
    const reduced = () => Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    let drag = null; // { card, under, id, pointerId, x0, y0, t0, width, intent, dx }
    const reset = (card) => {
      card.style.translate = '';
      card.style.transition = '';
      card.classList.remove('is-swiping');
    };
    // The list rendered again, the pointer was lost or the finger left: nothing is left on the card.
    const clear = () => {
      if (!drag) return;
      drag.under.remove();
      reset(drag.card);
      drag = null;
    };
    abortSwipe = clear;
    const place = (card, dx, animate) => {
      card.style.transition = animate && !reduced() ? 'translate 0.18s ease-out' : 'none';
      card.style.translate = dx ? `${dx}px 0` : '';
    };
    list.addEventListener('pointerdown', (event) => {
      const card = event.target.closest?.('.deal-row');
      if (!card || !list.contains(card)) return;
      if (drag) clear(); // a second finger or a lost release: start from nothing
      const id = card.dataset.dealOffer;
      const ignored = swipeIgnored({
        pointerType: event.pointerType,
        isPrimary: event.isPrimary,
        onControl: Boolean(event.target.closest('button, a, summary, details, input, select, textarea')),
        hasTriage: Boolean(card.querySelector('[data-deal-triage]')) && !pendingTriage.has(id),
        clientX: event.clientX,
        viewportWidth: document.documentElement.clientWidth,
      });
      if (ignored) return;
      const under = document.createElement('div');
      under.className = 'deal-swipe-under';
      under.setAttribute('aria-hidden', 'true');
      under.style.cssText = `left:${card.offsetLeft}px;top:${card.offsetTop}px;width:${card.offsetWidth}px;height:${card.offsetHeight}px`;
      drag = { card, under, id, pointerId: event.pointerId, x0: event.clientX, y0: event.clientY, t0: Date.now(), width: card.offsetWidth, intent: 'pending', dx: 0 };
    });
    list.addEventListener('pointermove', (event) => {
      if (!drag || event.pointerId !== drag.pointerId) return;
      const dx = event.clientX - drag.x0;
      if (drag.intent === 'pending') {
        drag.intent = swipeIntent(dx, event.clientY - drag.y0);
        if (drag.intent === 'vertical') return clear();
        if (drag.intent === 'horizontal') {
          list.append(drag.under);
          drag.card.classList.add('is-swiping');
          try {
            drag.card.setPointerCapture(event.pointerId);
          } catch {
            // No capture: the events still reach the list while the finger is over it.
          }
        }
      }
      if (drag.intent !== 'horizontal') return;
      drag.dx = swipeOffset(dx, drag.width);
      const side = swipeSide(drag.dx);
      const { progress } = swipeRelease({ dx: drag.dx, width: drag.width, elapsedMs: 1 });
      drag.under.dataset.side = side === 'dismissed' ? 'left' : 'right';
      drag.under.dataset.label = side === 'dismissed' ? 'Nie dla mnie' : 'Obejrzane';
      drag.under.style.setProperty('--swipe-progress', progress.toFixed(2));
      drag.under.classList.toggle('is-ready', progress >= 1);
      place(drag.card, drag.dx, false);
    });
    const finish = (event) => {
      if (!drag || event.pointerId !== drag.pointerId) return;
      const { card, id, dx, width, t0, intent } = drag;
      if (intent !== 'horizontal') return clear();
      const { action } = event.type === 'pointerup' && !pendingTriage.has(id) ? swipeRelease({ dx, width, elapsedMs: Date.now() - t0 }) : { action: null };
      const under = drag.under;
      drag = null;
      if (!action) {
        // Short or cancelled: the card springs back.
        place(card, 0, true);
        setTimeout(() => {
          under.remove();
          reset(card);
        }, reduced() ? 0 : 200);
        return;
      }
      pendingTriage.add(id); // held until the answer: keys and buttons skip this deal meanwhile
      place(card, dx < 0 ? -width : width, true);
      // The list renders again after the call and the card disappears; the toast offers „Cofnij”.
      setTimeout(async () => {
        await setTriage(id, action, { held: true });
        // A failed write leaves the card in the list: bring it back.
        under.remove();
        reset(card);
      }, reduced() ? 0 : 180);
    };
    list.addEventListener('pointerup', finish);
    list.addEventListener('pointercancel', finish);
    // A touch has implicit capture on the element under the finger; handing it to the card fires a lost event on that element, not on the card.
    list.addEventListener('lostpointercapture', (event) => {
      if (drag && event.target === drag.card) finish(event);
    });
  }

  // Keyboard review on a computer (deals-keys.js): J/K move the focus over the cards, W/L/N/B/O/D act on
  // the focused one. The focus is announced once through the card's aria-label; results through the toast.
  function installKeys() {
    const cards = () => [...list.querySelectorAll('.deal-row')];
    let keyMode = false; // armed by J/K, disarmed by any pointer press in the list
    let lastId = null;
    let lastIndex = -1;
    let pendingBuy = null;
    const bought = new Set(); // deals bought by key in this session (the server also refuses a second copy: ALREADY_IN_STOCK)
    const focusCard = (index) => {
      const card = cards()[index];
      if (!card) return;
      lastId = card.dataset.dealOffer;
      lastIndex = index;
      card.focus({ preventScroll: true });
      card.scrollIntoView({ block: 'nearest' });
    };
    list.addEventListener('pointerdown', () => {
      keyMode = nextKeyMode(keyMode, 'pointer');
    });
    restoreKeyFocus = () => {
      const active = document.activeElement;
      if (!list.offsetParent) keyMode = false; // the list is not on screen: the keys start again from J
      if (!keyMode || lastId == null || (active !== document.body && !list.contains(active))) return;
      const all = cards();
      const same = all.findIndex((card) => card.dataset.dealOffer === lastId);
      focusCard(same >= 0 ? same : indexAfterRemoval(all.length, lastIndex));
    };
    const help = $('#dealsKeysHelp');
    const setHelp = (open) => {
      if (help) help.hidden = !open;
      $('#dealsKeysHint')?.setAttribute('aria-expanded', String(open));
    };
    $('#dealsKeysHint')?.addEventListener('click', () => setHelp(Boolean(help?.hidden)));
    document.addEventListener('keydown', (event) => {
      const target = event.target;
      const ignored = dealKeysIgnored({
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        altKey: event.altKey,
        repeat: event.repeat,
        inField: Boolean(target.closest?.('input, textarea, select, [contenteditable]')),
        drawerOpen: $('#offerDrawer')?.hidden === false,
        dialogOpen: Boolean(document.querySelector('dialog[open]')),
        touch: Boolean(globalThis.matchMedia?.('(hover: none) and (pointer: coarse)').matches),
        listVisible: Boolean(list.offsetParent) && !list.hidden && !$('#dealReview')?.offsetParent,
      });
      const action = dealKeyAction(event.key);
      if (ignored || !action) return;
      if (action === 'closeHelp') {
        if (help?.hidden !== false) return;
        setHelp(false);
        return event.preventDefault();
      }
      if (action === 'help') {
        event.preventDefault();
        return setHelp(Boolean(help?.hidden));
      }
      keyMode = nextKeyMode(keyMode, action);
      const onControl = Boolean(target.closest?.('button, a, summary, details'));
      if (enterOwnedByControl(action, event.key, onControl)) return;
      const all = cards();
      const index = all.findIndex((card) => card.contains(document.activeElement));
      if (action === 'next' || action === 'prev') {
        event.preventDefault();
        return focusCard(stepIndex(all.length, index, action));
      }
      const card = all[index];
      if (!keyMode || !card) return; // the card keys act only on a card chosen with J/K, never on a mouse-focused one
      const offerId = card.dataset.dealOffer;
      event.preventDefault();
      if (action === 'open') return void card.querySelector('.deal-open-listing')?.click();
      if (action === 'details') return openOfferDrawer(offerId);
      if (action === 'bought') {
        if (bought.has(offerId)) return toast('Ta książka jest już w zapasie.');
        const step = confirmPurchase(pendingBuy, offerId, Date.now());
        pendingBuy = step.pending;
        if (!step.confirmed) return toast('Naciśnij B jeszcze raz, by zapisać zakup.');
        return void recordPurchase({ json, toast, body: { offerId } }).then((created) => {
          if (created) bought.add(offerId);
        });
      }
      if (!card.querySelector('[data-deal-triage]')) return; // already set aside (shows "Cofnij")
      // The deal leaves the list; render() brings the cursor to the card that took its place.
      void setTriage(offerId, action);
    });
  }
}

/** The deal a notification points at (?deal=<offer id>), or null. Pure (tested). */
export function dealFromSearch(search) {
  const id = new URLSearchParams(search || '').get('deal');
  return id && id.length <= 200 ? id : null;
}
