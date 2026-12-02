// „Kolekcja”: the collector module (collector.mjs), the home of the „Mój” mode. Four tabs: Półka,
// Braki (offers now / the list for a book fair), Czytanie and Historia. A shelf of
// collections (cover mosaic, progress ring, the best offer on a missing volume), a collection as a
// wall of covers (owned in colour, missing greyed with the number and the cheapest offer), and a
// drawer per volume: the owner's copies (condition, price paid, date, where from), the offers of its
// catalogue books, „Kupuję do”, „Najbardziej chcę”, „Nie zbieram” and the books linked to it.
import { date, money, safeOfferHref, zlotyToGrosze } from '../core/formatters.js';
import { plural } from '../core/valuation.js';
import { confirmDialog } from '../core/dialogs.js';
import { savePoster } from './collector-poster.js';
import { readRangeText, saveReadPoster } from './collector-read-poster.js';
import { MONTH_NAMES, saveYearPoster } from './collector-year-poster.js';

const CONDITIONS = [
  ['new', 'nowa'],
  ['very_good', 'bardzo dobry'],
  ['good', 'dobry'],
  ['satisfactory', 'dostateczny'],
  ['poor', 'słaby'],
];
const CONDITION_TEXT = Object.fromEntries(CONDITIONS);
const STATE_TEXT = { owned: 'Masz', ordered: 'W drodze', missing: 'Brakuje', skipped: 'Nie zbierasz' };
const FILTERS = [
  ['all', 'Wszystkie'],
  ['missing', 'Brakuje'],
  ['priority', '★ Najbardziej chcę'],
  ['ordered', 'W drodze'],
  ['owned', 'Mam'],
  ['unread', 'Do przeczytania'],
  ['read', 'Przeczytane'],
  ['rare', 'Rzadkie'],
];
const READ_TEXT = { read: 'Przeczytany', reading: 'Czytam teraz', unread: 'Nieprzeczytany' };

/**
 * „Rzadkość tomu” (collector-rarity.mjs) in words: how often the volume shows up on the market in
 * the offers the app has seen. Empty when there is nothing to say yet. Pure (tested).
 */
export function pulseText(pulse) {
  if (!pulse?.level) return '';
  const window = `${pulse.windowDays} dni`;
  if (pulse.level === 'unseen') return `Rzadki: ani jednego ogłoszenia w ${window}`;
  const often = pulse.everyDays === 1 ? 'codziennie' : `raz na ~${pulse.everyDays} dni`;
  const head =
    pulse.level === 'rare'
      ? `Rzadki: ${pulse.listings === 1 ? `jedno ogłoszenie w ${window}` : `ogłoszenie ${often}`}`
      : pulse.level === 'uncommon'
        ? `Pojawia się ${often}`
        : `Częsty: ${pulse.listings} ${plural(pulse.listings, 'ogłoszenie', 'ogłoszenia', 'ogłoszeń')} w ${window}`;
  const last = pulse.lastDays == null ? '' : pulse.lastDays === 0 ? ' · ostatnie nowe ogłoszenie dziś' : ` · ostatnie nowe ogłoszenie ${pulse.lastDays} ${plural(pulse.lastDays, 'dzień', 'dni', 'dni')} temu`;
  const median = pulse.median != null && pulse.listings >= 3 ? ` · zwykle ${money(pulse.median)}` : '';
  return `${head}${last}${median}`;
}

/** The rare badge of the hunt: „1 ogłoszenie w 27 dni” or „raz na ~90 dni”. Pure (tested). */
export function rareShort(pulse) {
  if (!pulse?.listings) return 'rzadki';
  return `rzadki · ${pulse.listings === 1 ? `1 ogłoszenie w ${pulse.windowDays} dni` : `raz na ~${pulse.everyDays} dni`}`;
}

/** A volume no one listed for long or listed once in 60+ days. Pure. */
export function isRare(pulse) {
  return pulse?.level === 'rare' || pulse?.level === 'unseen';
}

/** Five stars for a rating (accessible text instead of the glyphs). Pure (tested). */
export function starsMarkup(rating) {
  const stars = Math.max(0, Math.min(5, Math.round(Number(rating) || 0)));
  if (!stars) return '';
  return `<span class="collector-stars" role="img" aria-label="ocena ${stars} z 5">${'★'.repeat(stars)}<span class="collector-stars-off">${'★'.repeat(5 - stars)}</span></span>`;
}

/** A small open-book icon (SVG, colour from the badge). */
const BOOK_ICON =
  '<svg class="collector-book-icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false"><path d="M1.5 3h4.7c.7 0 1.3.3 1.8.8.5-.5 1.1-.8 1.8-.8h4.7v9.5H9.8c-.7 0-1.3.3-1.8.8-.5-.5-1.1-.8-1.8-.8H1.5z"></path></svg>';

/** The decimal comma of a rating average: „4,5”. */
const decimal = (value) => String(value).replace('.', ',');

/** A thin progress bar (SVG, widths as attributes). Pure. */
export function progressBar(percent, label = '') {
  const done = Math.max(0, Math.min(100, Number(percent) || 0));
  return `<svg class="collector-progress" viewBox="0 0 100 6" preserveAspectRatio="none" role="img" aria-label="${label || `${done}%`}"><rect class="collector-progress-track" x="0" y="0" width="100" height="6" rx="3"></rect><rect class="collector-progress-value${done === 100 ? ' is-complete' : ''}" x="0" y="0" width="${done}" height="6" rx="3"></rect></svg>`;
}

/** The longer side of a copy photo after shrinking. */
export const PHOTO_MAX_SIDE = 1600;

/** The size a photo is shrunk to: the longer side at most max, never enlarged. Pure (tested). */
export function photoSize(width, height, max = PHOTO_MAX_SIDE) {
  const scale = Math.min(1, max / Math.max(width, height, 1));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** A picked photo as { dataUrl, width, height }: a JPEG at most PHOTO_MAX_SIDE px. Browser only. */
async function shrinkPhoto(file) {
  const bitmap = await createImageBitmap(file);
  const size = photoSize(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  canvas.getContext('2d').drawImage(bitmap, 0, 0, size.width, size.height);
  bitmap.close?.();
  return { dataUrl: canvas.toDataURL('image/jpeg', 0.85), ...size };
}

/** A progress ring (SVG, no inline style): percent of the collection on the shelf or on its way. Pure. */
export function ringMarkup(percent, { size = 64, label = '' } = {}) {
  const radius = 26;
  const length = 2 * Math.PI * radius;
  const done = Math.max(0, Math.min(100, Number(percent) || 0));
  return `<svg class="collector-ring" width="${size}" height="${size}" viewBox="0 0 64 64" role="img" aria-label="${label || `${done}% kolekcji`}"><circle class="collector-ring-track" cx="32" cy="32" r="${radius}"></circle><circle class="collector-ring-value${done === 100 ? ' is-complete' : ''}" cx="32" cy="32" r="${radius}" stroke-dasharray="${((done / 100) * length).toFixed(1)} ${length.toFixed(1)}" transform="rotate(-90 32 32)"></circle><text x="32" y="37" text-anchor="middle">${done}%</text></svg>`;
}

/** A cover image or a numbered placeholder. Pure. */
export function coverTile(cover, number, escapeHtml) {
  return cover
    ? `<img class="collector-cover-img" src="${escapeHtml(cover)}" alt="" loading="lazy" decoding="async">`
    : `<span class="collector-cover-blank" aria-hidden="true">${escapeHtml(String(number ?? ''))}</span>`;
}

/** „Od ostatniej wizyty” in words: „od 2 dni”, „od wczoraj”, „z ostatnich 7 dni”. Pure (tested). */
export function digestSinceText(digest, at = Date.now()) {
  if (!digest.seenAt) return 'z ostatnich 7 dni';
  const days = Math.floor((at - Date.parse(digest.since)) / 86400000);
  if (days <= 0) return 'od dziś';
  if (days === 1) return 'od wczoraj';
  return `od ${days} ${plural(days, 'dnia', 'dni', 'dni')}`;
}

function digestRowMarkup(item, escapeHtml) {
  const where = [item.collection, ...(item.also ?? [])].map(escapeHtml).join(' · ');
  const volume = `<button type="button" class="link-button" data-read-open="${escapeHtml(item.volumeId)}" data-collection="${escapeHtml(item.collectionId)}">${item.priority ? '★ ' : ''}t. ${item.number} ${escapeHtml(item.title)}</button>`;
  const price = item.before ? `<s>${escapeHtml(money(item.before))}</s> ${escapeHtml(money(item.price))}` : escapeHtml(money(item.price));
  const budget = item.inBudget ? ' <span class="collector-hunt-badge is-budget">w Twojej cenie</span>' : '';
  return `<li><span class="collector-digest-what">${volume}${budget}<small>${where}</small></span><a class="collector-digest-price" href="${escapeHtml(safeOfferHref(item.url))}" target="_blank" rel="noopener noreferrer">${price}</a></li>`;
}

/**
 * „Od ostatniej wizyty” (collector-digest.mjs): what the scanner, the sniper, the catalogue and Łowca
 * brought to the collections since „Przejrzane”. Nothing when nothing happened. Pure (tested).
 */
export function digestMarkup(digest, escapeHtml, at = Date.now()) {
  if (!digest) return '';
  const c = digest.counts;
  const copies = digest.copies.owned + digest.copies.ordered;
  if (!c.newOffers && !c.priceDrops && !c.linked && !copies) return '';
  const parts = [
    c.newOffers ? `<b>${c.newOffers}</b> ${plural(c.newOffers, 'brak ma nową ofertę', 'braki mają nowe oferty', 'braków ma nowe oferty')}` : '',
    c.priceDrops ? `<b>${c.priceDrops}</b> ${plural(c.priceDrops, 'tańsza oferta', 'tańsze oferty', 'tańszych ofert')}` : '',
    c.inBudget ? `<b>${c.inBudget}</b> w Twojej cenie` : '',
    c.linked ? `katalog przypiął <b>${c.linked}</b> ${plural(c.linked, 'książkę', 'książki', 'książek')}` : '',
    copies ? `<b>${copies}</b> ${plural(copies, 'nowy egzemplarz', 'nowe egzemplarze', 'nowych egzemplarzy')}${digest.copies.ordered ? ` (${digest.copies.ordered} w drodze)` : ''}` : '',
  ].filter(Boolean);
  const list = (title, items, total) =>
    items.length ? `<div class="collector-digest-group"><h4>${title}${total > items.length ? ` <small>${items.length} z ${total}</small>` : ''}</h4><ul>${items.map((item) => digestRowMarkup(item, escapeHtml)).join('')}</ul></div>` : '';
  const linked = digest.linked.length
    ? `<div class="collector-digest-group"><h4>Nowe w katalogu</h4><ul>${digest.linked.map((item) => `<li><span class="collector-digest-what"><button type="button" class="link-button" data-read-open="${escapeHtml(item.volumeId)}" data-collection="${escapeHtml(item.collectionId)}">t. ${item.number} ${escapeHtml(item.title)}</button><small>${escapeHtml(item.collection)} · ${escapeHtml(item.work)}</small></span></li>`).join('')}</ul></div>`
    : '';
  // Only offers open the details by themselves; books the catalogue linked wait folded (the line counts them).
  const body = list('Nowe oferty', digest.newOffers, c.newOffers) + list('Tańsze niż były', digest.priceDrops, c.priceDrops) + linked;
  return `<section class="collector-digest" aria-label="Od ostatniej wizyty"><header><div><p class="collector-kicker">Od ostatniej wizyty · ${escapeHtml(digestSinceText(digest, at))}</p><p class="collector-digest-line">${parts.join(' · ')}</p></div><button type="button" class="button ghost compact" data-digest-seen>Przejrzane</button></header>${body ? `<details class="collector-fold"${c.inBudget || (c.newOffers + c.priceDrops > 0 && c.newOffers + c.priceDrops <= 3) ? ' open' : ''}><summary>Szczegóły</summary><div class="collector-digest-body">${body}</div></details>` : ''}</section>`;
}

/** „+56 zł w 30 dni” under the shelf's value; nothing without a change. Pure (tested). */
export function valueChangeMarkup(trend) {
  if (!trend || trend.change == null || trend.change === 0) return '';
  const days = Math.max(1, Math.round((Date.parse(`${trend.points.at(-1).day}T00:00:00Z`) - Date.parse(`${trend.since}T00:00:00Z`)) / 86400000));
  return `<small class="collector-value-change ${trend.change > 0 ? 'is-up' : 'is-down'}">${trend.change > 0 ? '+' : '−'}${money(Math.abs(trend.change))} w ${days} ${plural(days, 'dzień', 'dni', 'dni')}</small>`;
}

/**
 * „Wartość półki w czasie” in „Historia”: the value of the shelf day by day as an SVG line (no
 * inline style), with the first and the last point in words. Nothing before two days. Pure (tested).
 */
export function valueChartMarkup(trend) {
  const points = trend?.points ?? [];
  if (points.length < 2) return '';
  const width = 600;
  const height = 120;
  const top = Math.max(...points.map((point) => point.value), 1);
  const first = Date.parse(`${points[0].day}T00:00:00Z`);
  const span = Math.max(1, Date.parse(`${points.at(-1).day}T00:00:00Z`) - first);
  const xy = points.map((point) => [Math.round(((Date.parse(`${point.day}T00:00:00Z`) - first) / span) * width), Math.round(height - (point.value / top) * (height - 8) - 4)]);
  const line = xy.map(([x, y]) => `${x},${y}`).join(' ');
  const area = `0,${height} ${line} ${width},${height}`;
  const last = points.at(-1);
  return `<section class="collector-panel collector-value"><h3 class="collector-section">Wartość półki w czasie</h3><svg class="collector-value-chart" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img" aria-label="${`Wartość półki od ${points[0].day} (${money(points[0].value)}) do ${last.day} (${money(last.value)})`}"><polygon class="collector-value-area" points="${area}"></polygon><polyline class="collector-value-line" points="${line}"></polyline></svg><p class="collector-sub">${points[0].day}: ${money(points[0].value)} (${points[0].owned} ${plural(points[0].owned, 'tom', 'tomy', 'tomów')}) → ${last.day}: <b>${money(last.value)}</b> (${last.owned} ${plural(last.owned, 'tom', 'tomy', 'tomów')}). Wycena idzie za rynkiem: to, ile półka jest warta według ofert, nie cena, którą byś dostał.</p></section>`;
}

/** A spine's height bucket (0–3), fixed per volume so the shelf does not jump between visits. Pure. */
export function spineHeight(spine) {
  const text = `${spine.number}:${spine.title ?? ''}`;
  let hash = 0;
  for (const char of text) hash = (hash * 31 + char.codePointAt(0)) % 9973;
  return hash % 4;
}

/** One spine of „Regał”: the cover's middle strip as the spine, a gap with its number when missing. Pure (tested). */
export function spineMarkup(spine, collectionId, escapeHtml) {
  const missing = spine.state === 'missing';
  const offer = missing && spine.price != null;
  const label = `t. ${spine.number} ${spine.title}, ${STATE_TEXT[spine.state] ?? ''}${offer ? `, od ${money(spine.price)}${spine.deal ? ', okazja' : ''}` : ''}${spine.read ? `, ${READ_TEXT[spine.read].toLowerCase()}` : ''}`;
  const image = !missing && spine.cover ? `<img class="collector-spine-img" src="${escapeHtml(spine.cover)}" alt="" loading="lazy" decoding="async">` : '';
  const dot = offer ? `<span class="collector-spine-dot${spine.deal ? ' is-deal' : ''}" aria-hidden="true"></span>` : '';
  const mark = spine.read === 'reading' ? '<span class="collector-spine-ribbon" aria-hidden="true"></span>' : spine.priority && missing ? '<span class="collector-spine-star" aria-hidden="true">★</span>' : '';
  // In a collection the spines carry what the state filters and „Szukaj tomu” read (as the tiles do).
  const filterable =
    spine.search != null
      ? ` data-state="${spine.state}"${spine.priority && missing ? ' data-priority' : ''}${spine.rare ? ' data-rare' : ''} data-reading="${spine.read ?? 'none'}" data-number="${spine.number}" data-search="${escapeHtml(spine.search)}"`
      : '';
  return `<li class="collector-spine is-${spine.state}${spine.cover && !missing ? ' has-cover' : ''}" data-h="${spineHeight(spine)}"${!missing && !spine.cover ? ` data-hue="${(spine.number * 5 + (spine.title ?? '').length) % 12}"` : ''}${spine.read ? ` data-read="${spine.read}"` : ''}${filterable}><button type="button" class="collector-spine-button" data-read-open="${escapeHtml(spine.id)}" data-collection="${escapeHtml(collectionId)}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}">${image}<span class="collector-spine-title">${escapeHtml(spine.title)}</span><span class="collector-spine-number">${spine.number}</span>${dot}${mark}</button></li>`;
}

/** One collection as a bookcase shelf: a head (name, ring, counts, the next missing volume) and its spines. Pure (tested). */
export function bookcaseMarkup(item, escapeHtml) {
  const t = item.totals;
  const next = item.next
    ? `<span class="collector-case-next">Najbliższy brak: <b>t. ${item.next.number} ${escapeHtml(item.next.title)}</b> od ${escapeHtml(money(item.next.price))}${item.next.saving > 0 ? ` <span class="collector-saving">taniej o ${escapeHtml(money(item.next.saving))}</span>` : ''}</span>`
    : t.complete
      ? '<span class="collector-case-next is-complete">Komplet!</span>'
      : '<span class="collector-case-next">Brak ofert na brakujące tomy.</span>';
  const spines = (item.spines ?? []).map((spine) => spineMarkup(spine, item.id, escapeHtml)).join('');
  const shelf = spines
    ? `<ol class="collector-case-row" aria-label="${escapeHtml(`Tomy: ${item.name}`)}">${spines}</ol>`
    : '<p class="collector-case-empty">Pusta półka — otwórz kolekcję i dodaj tomy.</p>';
  return `<section class="collector-case${t.complete ? ' is-complete' : ''}"><header class="collector-case-head">${ringMarkup(t.percent, { size: 48 })}<div class="collector-case-text"><button type="button" class="collector-case-name" data-collector-open="${escapeHtml(item.id)}">${escapeHtml(item.name)} <span aria-hidden="true">→</span></button><span class="collector-case-count">${t.owned + t.ordered} z ${t.volumes}${t.ordered ? ` · ${t.ordered} w drodze` : ''}${item.reading?.read ? ` · ${item.reading.read} przeczytane` : ''}</span>${next}</div></header>${shelf}</section>`;
}

/** „Cała biblioteka”: one bar, a segment per collection as wide as its volumes, filled with what is on the shelf. SVG, no inline style. Pure. */
export function libraryBarMarkup(collections, escapeHtml) {
  const total = collections.reduce((sum, item) => sum + Math.max(1, Number(item.totals.volumes) || 0), 0);
  if (!collections.length || !total) return '';
  const gap = 6;
  const width = 1000 - gap * (collections.length - 1);
  let x = 0;
  const parts = collections
    .map((item) => {
      const volumes = Math.max(1, Number(item.totals.volumes) || 0);
      const w = (volumes / total) * width;
      const owned = (Number(item.totals.owned) / volumes) * w;
      const ordered = (Number(item.totals.ordered) / volumes) * w;
      const out = `<g><title>${escapeHtml(item.name)}: ${item.totals.owned + item.totals.ordered} z ${item.totals.volumes}</title><rect class="collector-library-track" x="${x.toFixed(1)}" y="0" width="${w.toFixed(1)}" height="14" rx="4"></rect><rect class="collector-library-owned" x="${x.toFixed(1)}" y="0" width="${owned.toFixed(1)}" height="14" rx="4"></rect>${ordered ? `<rect class="collector-library-ordered" x="${(x + owned).toFixed(1)}" y="0" width="${ordered.toFixed(1)}" height="14"></rect>` : ''}</g>`;
      x += w + gap;
      return out;
    })
    .join('');
  return `<svg class="collector-library-bar" viewBox="0 0 1000 14" preserveAspectRatio="none" role="img" aria-label="Wszystkie kolekcje razem">${parts}</svg>`;
}

/** The shelf („Regał”): totals of everything, one bookcase shelf per collection, „Nowa kolekcja”. Pure (tested). */
export function shelfMarkup(shelf, escapeHtml) {
  const all = shelf.collections;
  if (!all.length) return `<section class="collector-hero"><div><h2>Moja kolekcja</h2><p>Wybierz serię i zaznacz posiadane tomy, aby zobaczyć oferty na braki.</p><button class="button primary" type="button" data-collector-new>Dodaj pierwszą serię</button></div></section>`;
  const sum = (key) => all.reduce((total, item) => total + Number(item.totals[key] ?? 0), 0);
  const owned = sum('owned');
  const volumes = sum('volumes');
  const complete = all.filter((item) => item.totals.complete).length;
  const percent = volumes ? Math.round(((owned + sum('ordered')) / volumes) * 100) : 0;
  const hero = `<section class="collector-hero"><div class="collector-hero-text"><p class="collector-kicker">Twoja biblioteka</p><h2><span class="collector-hero-number">${owned}</span> ${plural(owned, 'tom', 'tomy', 'tomów')} na półce</h2><p class="collector-sub">${all.length} ${plural(all.length, 'kolekcja', 'kolekcje', 'kolekcji')} · ${volumes} ${plural(volumes, 'tom', 'tomy', 'tomów')} na listach · ${percent}% zebrane${complete ? ` · <b>${complete} ${plural(complete, 'skompletowana', 'skompletowane', 'skompletowanych')}</b>` : ''}</p></div><dl class="collector-stats"><div><dt>Wartość półki</dt><dd>${money(sum('shelfValue'))}${valueChangeMarkup(shelf.valueTrend)}</dd></div>${sum('spent') > 0 ? `<div><dt>Wydane</dt><dd>${money(sum('spent'))}</dd></div>` : ''}<div><dt>Dokończenie wszystkich</dt><dd>${money(shelf.finishAll ?? sum('finishCost'))}</dd></div></dl>${libraryBarMarkup(all, escapeHtml)}</section>`;
  const cases = all.map((item) => bookcaseMarkup(item, escapeHtml)).join('');
  const add = `<button type="button" class="collector-case-new" data-collector-new><span class="collector-new-plus" aria-hidden="true">+</span><span><b>Nowa kolekcja</b><small>z gotowej listy albo wklejonej</small></span></button>`;
  const legend = all.length ? '<p class="collector-case-legend" aria-hidden="true"><span class="is-owned">masz</span><span class="is-ordered">w drodze</span><span class="is-missing">brakuje</span><span class="is-offer">jest oferta</span><span class="is-deal">okazja</span></p>' : '';
  const hunt = all.reduce((total, item) => total + Number(item.hunt ?? 0), 0);
  return `${tabsMarkup('shelf', hunt)}${hero}${digestMarkup(shelf.digest, escapeHtml)}${readingNowMarkup(shelf.reading, escapeHtml)}<div class="collector-bookcase">${legend}${cases}${add}</div><details class="collector-more collector-shelf-more"><summary>Więcej</summary><div class="collector-more-menu"><a class="button ghost compact" href="/api/export/collector.csv" download>Eksport CSV (wszystkie kolekcje)</a></div></details>`;
}

/** One book being read or next to read: cover, title (opens the volume) and the action. Pure. */
function readItemMarkup(item, kind, escapeHtml) {
  const id = escapeHtml(item.volumeId);
  const where = [item.collection, item.section].filter(Boolean).map(escapeHtml).join(' · ');
  const since = kind === 'reading' && item.startedOn ? `<small>od ${escapeHtml(item.startedOn)}</small>` : '';
  const action =
    kind === 'reading'
      ? `<button type="button" class="button primary compact" data-read-finish="${id}">Skończyłem</button>`
      : `<button type="button" class="button secondary compact" data-read-start="${id}">Zacznij czytać</button>`;
  return `<li class="collector-read-item is-${kind}"><span class="collector-read-cover">${coverTile(item.cover, item.number, escapeHtml)}</span><span class="collector-read-text">${where ? `<small>${where}</small>` : ''}<button type="button" class="link-button collector-read-title" data-read-open="${id}"${item.collectionId ? ` data-collection="${escapeHtml(item.collectionId)}"` : ''}>t. ${item.number} ${escapeHtml(item.title)}</button>${since}</span>${action}</li>`;
}

/**
 * „Seria po kolei”: the run of consecutive volumes of one collection read without a gap (counter,
 * range, the record) and „czytaj dalej” with the volume that comes next (opens it).
 * item: { length, from, to, longest, next, finished, collection?, collectionId? }. Pure (tested).
 */
export function streakLineMarkup(item, escapeHtml) {
  // The numbers can have gaps in a collection (volumes not on the list), so only a real range is „A–B”.
  const range =
    item.from.number === item.to.number
      ? `t. ${item.from.number}`
      : item.to.number - item.from.number + 1 === item.length
        ? `t. ${item.from.number}–${item.to.number}`
        : item.length === 2
          ? `t. ${item.from.number} i ${item.to.number}`
          : `t. ${item.from.number} … ${item.to.number}`;
  const record = item.longest > item.length ? ` · rekord: ${item.longest}` : item.length >= 2 ? ' · to Twój rekord' : '';
  const where = item.collection ? `<small>${escapeHtml(item.collection)}</small> ` : '';
  const open = (volume) => `<button type="button" class="link-button collector-read-title" data-read-open="${escapeHtml(volume.volumeId)}"${item.collectionId ? ` data-collection="${escapeHtml(item.collectionId)}"` : ''}>t. ${volume.number} ${escapeHtml(volume.title)}</button>`;
  // One click on: „Zacznij czytać” for a volume on the shelf; for one the owner does not have the
  // cheapest offer („Szukaj oferty”) or, without an offer, the volume's drawer.
  const action = (volume) => {
    if (volume.reading) return '';
    if (volume.owned) return ` <button type="button" class="button secondary compact" data-read-start="${escapeHtml(volume.volumeId)}">Zacznij czytać</button>`;
    if (volume.state === 'ordered') return ' <small>(w drodze)</small>';
    const price = volume.offer ? ` · od ${escapeHtml(money(volume.offer.price))}` : '';
    return volume.offer?.url
      ? ` <small>(jeszcze go nie masz)</small> <a class="button secondary compact" href="${escapeHtml(safeOfferHref(volume.offer.url))}" target="_blank" rel="noopener noreferrer">Szukaj oferty${price}</a>`
      : ` <small>(jeszcze go nie masz)</small> <button type="button" class="button secondary compact" data-read-open="${escapeHtml(volume.volumeId)}"${item.collectionId ? ` data-collection="${escapeHtml(item.collectionId)}"` : ''}>Szukaj oferty</button>`;
  };
  const next = item.finished
    ? '<span class="collector-streak-next">dotarłeś do ostatniego tomu</span>'
    : item.next
      ? `<span class="collector-streak-next">${item.next.reading ? 'czytasz teraz' : 'czytaj dalej'}: ${open(item.next)}${action(item.next)}</span>`
      : '';
  return `<p class="collector-streak">${where}<span class="collector-streak-badge" title="Tomy jednej kolekcji przeczytane po kolei, bez luki">Seria po kolei: <b>${item.length}</b> ${plural(item.length, 'tom', 'tomy', 'tomów')}</span> <small>${range}${record}</small> ${next}</p>`;
}

/**
 * „Przeczytane od A do Z”: one badge per collection or sub-series read to the last volume, with the
 * first and the last day of reading and the button of its poster. item: { collectionId?, collection?,
 * section, volumes, firstOn, lastOn }. Pure (tested).
 */
export function readThroughItemMarkup(item, escapeHtml) {
  const range = readRangeText(item.firstOn, item.lastOn);
  const where = [item.collection, item.section].filter(Boolean).map((part) => escapeHtml(part)).join(' · ');
  const data = `${item.collectionId ? ` data-collection="${escapeHtml(item.collectionId)}"` : ''}${item.section ? ` data-section="${escapeHtml(item.section)}"` : ''} data-first="${escapeHtml(item.firstOn ?? '')}" data-last="${escapeHtml(item.lastOn ?? '')}"`;
  return `<li class="collector-through-item"><span class="collector-through-badge" title="Wszystkie tomy przeczytane">Przeczytane od A do Z</span><span class="collector-through-text">${where ? `<b>${where}</b>` : ''}<small>${item.volumes} ${plural(item.volumes, 'tom', 'tomy', 'tomów')}${range ? ` · ${escapeHtml(range)}` : ''}</small></span><button type="button" class="button secondary compact" data-read-poster${data}>Plakat serii (PNG)</button></li>`;
}

/** The badges of a collection's reading strip (the whole collection, then its sub-series). Pure. */
export function readThroughStripMarkup(reading, escapeHtml) {
  const items = [...(reading?.through ? [{ section: null, ...reading.through }] : []), ...(reading?.sectionsThrough ?? [])];
  return items.length ? `<ul class="collector-through">${items.map((item) => readThroughItemMarkup(item, escapeHtml)).join('')}</ul>` : '';
}

/** „Przeczytane od A do Z” in the history, next to „Skompletowane”. Pure (tested). */
export function readThroughHistoryMarkup(items, escapeHtml) {
  if (!items?.length) return '';
  return `<section class="collector-panel"><h3 class="collector-section">Przeczytane od A do Z</h3><ul class="collector-through">${items.map((item) => readThroughItemMarkup(item, escapeHtml)).join('')}</ul></section>`;
}

/**
 * The one reading line of the shelf: the book being read (with „Skończyłem”) or else the next one to
 * read („Zacznij czytać”), and a link to the whole „Czytanie” tab. Pure (tested).
 */
export function readingNowMarkup(reading, escapeHtml) {
  if (!reading) return '';
  const now = reading.current[0];
  const next = reading.next[0];
  const item = now ?? next;
  if (!item) return '';
  const more = reading.current.length - (now ? 1 : 0);
  const kind = now ? 'reading' : 'next';
  const id = escapeHtml(item.volumeId);
  const action = now
    ? `<button type="button" class="button primary compact" data-read-finish="${id}">Skończyłem</button>`
    : `<button type="button" class="button secondary compact" data-read-start="${id}">Zacznij czytać</button>`;
  const where = [item.collection, item.section].filter(Boolean).map(escapeHtml).join(' · ');
  return `<section class="collector-reading-now is-${kind}"><span class="collector-read-cover">${coverTile(item.cover, item.number, escapeHtml)}</span><span class="collector-read-text"><small>${now ? 'Czytam teraz' : 'Czytaj dalej'}${where ? ` · ${where}` : ''}</small><button type="button" class="link-button collector-read-title" data-read-open="${id}"${item.collectionId ? ` data-collection="${escapeHtml(item.collectionId)}"` : ''}>t. ${item.number} ${escapeHtml(item.title)}</button></span>${action}<button type="button" class="link-button collector-read-all" data-collector-tab="reading">${more > 0 ? `+${more} ${plural(more, 'inna', 'inne', 'innych')} · ` : ''}Czytanie →</button></section>`;
}

/** „Czytanie” (the tab): what is being read, the next book of each collection, the series in a row. Pure (tested). */
export function readingPanelMarkup(reading, escapeHtml) {
  const streaks = reading?.streaks ?? [];
  if (!reading || (!reading.current.length && !reading.next.length && !streaks.length)) return '';
  const part = (title, items, kind) =>
    items.length ? `<div class="collector-read-column"><h4>${title}</h4><ul class="collector-read-list">${items.map((item) => readItemMarkup(item, kind, escapeHtml)).join('')}</ul></div>` : '';
  const percent = reading.base ? Math.round((reading.read / reading.base) * 100) : 0;
  const head = reading.base ? `<p class="collector-sub">Przeczytane: <b>${reading.read} z ${reading.base}</b> ${plural(reading.base, 'tomu', 'tomów', 'tomów')} na półce${progressBar(percent, `${percent}% przeczytane`)}</p>` : '';
  return `<section class="collector-panel collector-reading-panel"><h3 class="collector-section">Czytanie</h3>${head}<div class="collector-read-columns">${part('Czytam teraz', reading.current, 'reading')}${part('Następny do przeczytania', reading.next.slice(0, 6), 'next')}</div>${streaks.length ? `<div class="collector-streaks"><h4>Seria po kolei</h4>${streaks.map((item) => streakLineMarkup(item, escapeHtml)).join('')}</div>` : ''}</section>`;
}

/** The reading line of one collection: progress, what is being read and the next book. Pure (tested). */
export function readingStripMarkup(reading, escapeHtml) {
  if (!reading || (!reading.base && !reading.reading.length)) return '';
  const done = reading.allRead ? `<p class="collector-read-done" role="status">Wszystko przeczytane (z tych, które masz) — ${reading.read} z ${reading.base}!</p>` : '';
  const items = [...reading.reading.map((item) => readItemMarkup(item, 'reading', escapeHtml)), ...(reading.next ? [readItemMarkup(reading.next, 'next', escapeHtml)] : [])];
  // The bar and the badges stay in sight; what is being read and the next book fold away.
  const fold = items.length ? `<details class="collector-reading-fold"><summary>${reading.reading.length ? 'Czytam teraz i następny tom' : 'Następny tom do przeczytania'}</summary><ul class="collector-read-list">${items.join('')}</ul></details>` : '';
  return `<section class="collector-panel collector-reading-strip${reading.allRead ? ' is-complete' : ''}"><h3 class="collector-section">Czytanie <small>${reading.read} z ${reading.base} przeczytane${reading.average != null ? ` · średnia ocena ${decimal(reading.average)}` : ''}</small></h3>${progressBar(reading.percent, `${reading.percent}% przeczytane`)}${done}${readThroughStripMarkup(reading, escapeHtml)}${fold}</section>`;
}

/**
 * A long list of rows: the first `shown` stay in sight, the rest fold into „Pokaż pozostałe N”.
 * `rows` are ready markup strings of one `<ol>`. Pure.
 */
export function foldedRowsMarkup(rows, shown, listClass) {
  if (rows.length <= shown + 1) return `<ol class="${listClass}">${rows.join('')}</ol>`;
  return `<ol class="${listClass}">${rows.slice(0, shown).join('')}</ol><details class="collector-rows-fold"><summary>Pokaż pozostałe ${rows.length - shown}</summary><ol class="${listClass}">${rows.slice(shown).join('')}</ol></details>`;
}

/** „Czytanie” in the history: the numbers, the 12 months, the stars and the latest reads. Pure (tested). */
export function readingHistoryMarkup(reading, escapeHtml, { sameAsYear = false } = {}) {
  if (!reading) return '';
  if (!reading.read && !reading.reading)
    return '<section class="collector-panel"><h3 class="collector-section">Czytanie</h3><p class="inline-note">Nie oznaczyłeś jeszcze żadnego tomu jako przeczytanego (w szufladzie tomu).</p></section>';
  // Every read of this year: „Rok w książkach” above already says how many and the average.
  const stats = `<dl class="collector-stats">${sameAsYear ? '' : `<div><dt>Przeczytane razem</dt><dd>${reading.read}</dd></div><div><dt>Średnia ocena</dt><dd>${reading.average != null ? `${decimal(reading.average)} ★` : '—'}</dd></div>`}<div><dt>Do przeczytania</dt><dd>${reading.toRead}</dd></div></dl>`;
  const streak = reading.streak;
  const streakTiles = streak?.longest
    ? `<dl class="collector-stats collector-streak-stats"><div><dt>Najdłuższa seria po kolei</dt><dd>${streak.longest.length} <small>${plural(streak.longest.length, 'tom', 'tomy', 'tomów')} · ${escapeHtml(streak.longest.collection)}</small></dd></div><div><dt>Bieżąca seria</dt><dd>${streak.current ? streak.current.length : 0} <small>${streak.current ? escapeHtml(streak.current.collection) : ''}</small></dd></div></dl>`
    : '';
  const top = Math.max(1, ...reading.ratings.map((item) => item.count));
  const spread = reading.rated
    ? `<svg class="collector-chart collector-rating-chart" viewBox="0 0 220 ${reading.ratings.length * 20}" role="img" aria-label="Rozkład ocen">${[...reading.ratings]
        .reverse()
        .map((item, index) => `<g><text class="collector-bar-label" x="0" y="${index * 20 + 13}">${item.stars} ★</text><rect class="collector-bar${item.count ? '' : ' is-empty'}" x="30" y="${index * 20 + 3}" width="${Math.max(2, Math.round((item.count / top) * 150))}" height="12" rx="3"></rect><text class="collector-bar-value" x="${30 + Math.max(2, Math.round((item.count / top) * 150)) + 6}" y="${index * 20 + 13}">${item.count}</text></g>`)
        .join('')}</svg>`
    : '';
  const bars = (reading.collections ?? []).filter((item) => item.base)
    .map((item) => `<li class="collector-read-progress"><span>${escapeHtml(item.name)} <small>${item.read} z ${item.base}</small></span>${progressBar(item.percent, escapeHtml(`${item.name}: ${item.percent}% przeczytane`))}</li>`)
    .join('');
  // One collection repeats the bar of the „Czytanie” panel above, so it folds; several stay open.
  const barRows = (reading.collections ?? []).filter((item) => item.base).length;
  const barsMarkup = !bars ? '' : barRows > 1 ? `<ul class="collector-read-progress-list">${bars}</ul>` : `<details class="collector-rows-fold"><summary>Postęp w kolekcji</summary><ul class="collector-read-progress-list">${bars}</ul></details>`;
  const recent = reading.recent.length
    ? foldedRowsMarkup(
        reading.recent.map((item) => `<li class="collector-timeline-row"><span class="collector-timeline-date">${escapeHtml(item.finishedOn ?? '—')}</span><span class="collector-timeline-text"><b>t. ${item.number} ${escapeHtml(item.title)}</b><small>${escapeHtml(item.collection)}${item.note ? ` · ${escapeHtml(item.note)}` : ''}</small></span><span class="collector-timeline-meta">${starsMarkup(item.rating)}</span></li>`),
        5,
        'collector-timeline',
      )
    : '';
  return `<section class="collector-panel collector-reading-history"><h3 class="collector-section">Lektury${reading.reading ? ` <small>teraz czytasz: ${reading.reading}</small>` : ''}</h3>${stats}${streakTiles}${spread ? `<div class="collector-reading-charts">${spread}</div>` : ''}${barsMarkup}${recent}</section>`;
}

/** The line under the goal: the pace and the forecast of the current year, the result of a past one. Pure (tested). */
export function yearPaceText(data) {
  const pace = data.pace;
  if (!data.goal || !pace) return '';
  const left = data.goal - data.read;
  if (data.read >= data.goal) return `Cel osiągnięty${data.read > data.goal ? ` — ${data.read - data.goal} ${plural(data.read - data.goal, 'tom', 'tomy', 'tomów')} ponad plan` : ''}!`;
  if (pace.finished) return `Zabrakło ${left} ${plural(left, 'tomu', 'tomów', 'tomów')} do celu.`;
  const lead = pace.ahead === 0 ? 'Dokładnie w planie' : pace.ahead > 0 ? `Jesteś ${pace.ahead} ${plural(pace.ahead, 'tom', 'tomy', 'tomów')} przed planem` : `Jesteś ${-pace.ahead} ${plural(-pace.ahead, 'tom', 'tomy', 'tomów')} za planem`;
  return `${lead}. W tym tempie: ${pace.forecast} ${plural(pace.forecast, 'tom', 'tomy', 'tomów')} do końca roku${pace.forecast >= data.goal ? ' — cel w zasięgu' : ''}.`;
}

/** „Rok w książkach”: the goal with its pace, and the year as a wall of read covers with the best of it. Pure (tested). */
export function readingYearMarkup(data, escapeHtml) {
  if (!data) return '';
  const years = data.years.map((year) => `<button type="button" class="button secondary compact" data-year-pick="${year}" aria-pressed="${year === data.year}">${year}</button>`).join('');
  const goalForm = `<form class="collector-goal-form" data-goal-form data-year="${data.year}"><label class="field"><span>${data.goal ? 'Cel na rok (tomów)' : `Ile tomów chcesz przeczytać w ${data.year}?`}</span><input name="target" type="number" inputmode="numeric" min="1" max="1000" step="1" value="${data.goal ?? ''}" placeholder="np. 24"></label><button type="submit" class="button secondary compact">${data.goal ? 'Zmień cel' : 'Ustaw cel'}</button></form>`;
  const goal = data.goal
    ? `<div class="collector-goal"><p class="collector-goal-count"><b>${data.read}</b> z ${data.goal} ${plural(data.goal, 'tomu', 'tomów', 'tomów')} <small>${data.percent}%</small></p>${progressBar(data.percent, `${data.percent}% rocznego celu`)}<p class="inline-note" role="status">${escapeHtml(yearPaceText(data))}</p></div>`
    : '';
  const facts = [
    `<div><dt>Przeczytane w ${data.year}</dt><dd>${data.read}</dd></div>`,
    `<div><dt>Średnia ocena</dt><dd>${data.average != null ? `${decimal(data.average)} ★` : '—'}</dd></div>`,
    `<div><dt>Najlepszy miesiąc</dt><dd>${data.busiest ? `${MONTH_NAMES[Number(data.busiest.month.slice(5, 7)) - 1]} <small>${data.busiest.read}</small>` : '—'}</dd></div>`,
    `<div><dt>Najwięcej z kolekcji</dt><dd>${data.topCollection ? `${escapeHtml(data.topCollection.name)} <small>${data.topCollection.read}</small>` : '—'}</dd></div>`,
  ].join('');
  const open = (book) => `data-read-open="${escapeHtml(book.volumeId)}" data-collection="${escapeHtml(book.collectionId)}"`;
  const best = data.best
    ? `<div class="collector-year-best"><span class="collector-read-cover">${coverTile(data.best.cover, data.best.number, escapeHtml)}</span><div><p class="collector-kicker">Najwyżej oceniony</p><button type="button" class="link-button collector-read-title" ${open(data.best)}>t. ${data.best.number} ${escapeHtml(data.best.title)}</button><small>${escapeHtml(data.best.collection)}</small>${starsMarkup(data.best.rating)}</div></div>`
    : '';
  const wall = data.books.length
    ? `<ul class="collector-year-wall">${data.books.map((book) => `<li class="collector-year-book"><button type="button" class="collector-year-cover" ${open(book)} aria-label="${escapeHtml(`t. ${book.number} ${book.title}, przeczytano ${book.finishedOn}${book.rating ? `, ocena ${book.rating} z 5` : ''}`)}" title="${escapeHtml(`${book.title} · ${book.finishedOn}`)}"><span class="collector-cover">${coverTile(book.cover, book.number, escapeHtml)}</span>${book.rating ? `<span class="collector-year-rating">${book.rating} ★</span>` : ''}</button></li>`).join('')}</ul>`
    : `<p class="inline-note">W ${data.year} nie ma jeszcze przeczytanych tomów z datą.</p>`;
  const months = data.read ? monthsChart(data.months, { key: 'read', noun: ['przeczytany tom', 'przeczytane tomy', 'przeczytanych tomów'], money: false, aria: `Przeczytane tomy w ${data.year} po miesiącach` }) : '';
  return `<section class="collector-panel collector-year" data-year="${data.year}"><h3 class="collector-section">Rok w książkach</h3><div class="collector-year-bar"><div class="collector-year-picker" role="group" aria-label="Rok">${years}</div>${data.read ? `<button type="button" class="button secondary compact" data-year-poster>Plakat roku (PNG)</button>` : ''}</div>${goal}${goalForm}${data.read ? `<dl class="collector-stats collector-year-stats">${facts}</dl>${best}` : ''}${wall}${months}</section>`;
}

/** The reading part of a volume's drawer: status, stars, the day and a note. Pure (tested). */
export function readingSectionMarkup(volume, escapeHtml) {
  const reading = volume.reading;
  const status = reading?.status ?? 'unread';
  const buttons = ['unread', 'reading', 'read']
    .map((value) => `<button type="button" class="button ghost compact collector-read-button" data-read-status="${value}" aria-pressed="${value === status}">${READ_TEXT[value]}</button>`)
    .join('');
  if (!reading)
    return `<section><details class="collector-fold"${volume.state === 'owned' ? ' open' : ''}><summary><h4>Czytanie</h4></summary><div class="collector-reading"><div class="collector-read-status" role="group" aria-label="Czytanie">${buttons}</div></div></details></section>`;
  const stars =
    status === 'read'
      ? `<div class="collector-rating" role="group" aria-label="Ocena">${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="collector-star" data-rating="${n}" aria-pressed="${(reading.rating ?? 0) >= n}" aria-label="Ocena ${n} z 5">★</button>`).join('')}${reading.rating ? '<button type="button" class="link-button" data-rating="0">Wyczyść ocenę</button>' : ''}</div>`
      : '';
  const day = status === 'read' ? ['Przeczytano', reading.finishedOn] : ['Zacząłem czytać', reading.startedOn];
  return `<section><details class="collector-fold" open><summary><h4>Czytanie <small>${READ_TEXT[status].toLowerCase()}</small></h4></summary><div class="collector-reading"><div class="collector-read-status" role="group" aria-label="Czytanie">${buttons}</div>${stars}<details class="collector-fold"${reading.note ? ' open' : ''}><summary>Data i notatka z lektury${reading.note ? ' <small>jest</small>' : ''}</summary><form class="collector-reading-form" data-reading-form><label class="field"><span>${day[0]}</span><input name="date" type="date" value="${escapeHtml(day[1] ?? '')}"></label><label class="field collector-wide"><span>Notatka z lektury</span><textarea name="note" rows="3" maxlength="1000" placeholder="co zostało w głowie po tym tomie">${escapeHtml(reading.note ?? '')}</textarea></label><button type="submit" class="button secondary compact">Zapisz</button></form></details></div></details></section>`;
}

/**
 * The „Czytanie” tab: what is being read and the series in a row, the year in books with its goal,
 * „Przeczytane od A do Z” and the list of reads. `shelfReading` is the shelf's reading summary,
 * `history` the reading part of the history, `year` the „Rok w książkach” data. Pure (tested).
 */
export function readingTabMarkup({ shelfReading, history, year }, escapeHtml) {
  return `${readingPanelMarkup(shelfReading, escapeHtml)}${readingYearMarkup(year, escapeHtml)}${readThroughHistoryMarkup(history?.through, escapeHtml)}${readingHistoryMarkup(history, escapeHtml, { sameAsYear: Boolean(history && year && history.read === year.read && history.average === year.average) })}`;
}

/** Półka | Braki | Czytanie | Historia; the count on „Braki” is the missing volumes with an offer now. Pure (tested). */
export function tabsMarkup(active, gaps) {
  const tab = (id, text) => `<button type="button" class="collector-tab" data-collector-tab="${id}" aria-pressed="${active === id}">${text}</button>`;
  return `<nav class="collector-tabs" aria-label="Kolekcja">${tab('shelf', 'Półka')}${tab('gaps', `Braki${gaps ? ` <span class="collector-tab-count">${gaps}</span>` : ''}`)}${tab('reading', 'Czytanie')}${tab('history', 'Historia')}</nav>`;
}

/** „Oferty teraz” | „Na kiermasz (do druku)”: the two ways to look at the missing volumes. Pure (tested). */
export function gapsSwitchMarkup(mode) {
  const button = (id, text) => `<button type="button" class="collector-filter-button" data-gaps-mode="${id}" aria-pressed="${mode === id}">${text}</button>`;
  return `<div class="collector-filter collector-gaps-switch" role="group" aria-label="Braki">${button('now', 'Oferty teraz')}${button('fair', 'Na kiermasz (do druku)')}${button('upgrade', 'Lepszy egzemplarz')}</div>`;
}

const UPGRADE_TEXT = { good: 'co najmniej dobry', very_good: 'co najmniej bardzo dobry', new: 'tylko nowy' };

/** „Szukam lepszego” in the drawer of a volume the owner has. Pure (tested). */
export function upgradeWishMarkup(volume, wish, escapeHtml) {
  if (volume.state !== 'owned') return '';
  const options = [['', 'nie szukam'], ...Object.entries(UPGRADE_TEXT)]
    .map(([value, text]) => `<option value="${value}"${(wish ?? '') === value ? ' selected' : ''}>${text}</option>`)
    .join('');
  return `<label class="field collector-upgrade-wish"><span>Szukam lepszego egzemplarza</span><select data-upgrade-wish="${escapeHtml(volume.id)}">${options}</select></label>`;
}

/** „Braki — lepszy egzemplarz”: volumes the owner wants in a better condition, with the best offer. Pure (tested). */
export function upgradesMarkup(upgrades, escapeHtml) {
  const s = upgrades.summary;
  if (!s.wanted) return '<p class="collector-empty-state">Nie szukasz lepszego egzemplarza żadnego tomu. Ustawisz to w szufladzie tomu, który masz.</p>';
  const rows = upgrades.items
    .map((item) => {
      const own = item.own ? `masz: ${CONDITION_TEXT[item.own] ?? item.own}` : 'stan Twojego egzemplarza nieznany';
      const action = item.best
        ? `<a class="button primary compact" href="${escapeHtml(safeOfferHref(item.best.url))}" target="_blank" rel="noopener noreferrer">Kup od ${escapeHtml(money(item.best.price))}</a><small>${escapeHtml(CONDITION_TEXT[item.best.condition] ?? item.best.condition)} · ${escapeHtml(item.best.source)}${item.offers > 1 ? ` · ${item.offers} ${plural(item.offers, 'oferta', 'oferty', 'ofert')}` : ''}</small>`
        : '<small>teraz brak ofert w tym stanie</small>';
      return `<li class="collector-hunt-row"><span class="collector-hunt-cover">${coverTile(item.cover, item.number, escapeHtml)}</span><span class="collector-hunt-text"><small>${escapeHtml(item.collection)}</small><b>t. ${item.number} ${escapeHtml(item.title)}</b><small>${escapeHtml(own)} · szukasz: ${escapeHtml(UPGRADE_TEXT[item.wanted] ?? item.wanted)}</small></span><span class="collector-hunt-actions">${action}<button type="button" class="link-button" data-hunt-open="${escapeHtml(item.collectionId)}" data-volume="${escapeHtml(item.volumeId)}">Pokaż w kolekcji</button></span></li>`;
    })
    .join('');
  return `<p class="collector-sub collector-upgrade-sum">${s.wanted} ${plural(s.wanted, 'tom', 'tomy', 'tomów')} do wymiany · ${s.withOffer} z ofertą w lepszym stanie</p><ul class="collector-hunt">${rows}</ul>`;
}

/** „płać do 25,00 zł” with where the number comes from. Pure. */
function payUpToText(volume) {
  if (volume.payUpTo == null) return '';
  return `płać do ${money(volume.payUpTo)}${volume.payUpToFrom === 'worth' ? ' (wycena)' : ''}`;
}

/** The volumes of one collection by sub-series, in order. Pure. */
function fairGroups(collection) {
  const groups = [];
  for (const volume of collection.volumes) {
    const last = groups.at(-1);
    if (last && last.section === volume.section) last.volumes.push(volume);
    else groups.push({ section: volume.section, volumes: [volume] });
  }
  return groups;
}

/**
 * „Na kiermasz”: every missing volume of every collection, a box to tick on paper, the price to pay
 * up to and the cheapest offer now; „★ tylko najbardziej chcę” narrows it. Prints alone. Pure (tested).
 */
export function fairMarkup(fair, escapeHtml, { onlyPriority = false } = {}) {
  const s = fair.summary;
  const head = `<section class="collector-hero collector-fair-hero"><div><p class="collector-kicker">Na kiermasz (do druku)</p><h2>${s.missing} ${plural(s.missing, 'brakujący tom', 'brakujące tomy', 'brakujących tomów')}</h2><p class="collector-sub">${s.priority ? `${s.priority} ★ najbardziej chcesz · ` : ''}${s.withPrice} z ceną „płać do” (Twoja albo wycena). Książkę spoza listy sprawdzisz w Łowcy.</p></div><div class="collector-fair-actions"><button type="button" class="button primary compact" data-fair-print>Drukuj</button><button type="button" class="button secondary compact" data-fair-copy>Kopiuj jako tekst</button></div></section><label class="check-row collector-alerts"><input type="checkbox" data-fair-priority${onlyPriority ? ' checked' : ''}> <span>Tylko ★ najbardziej chcę</span></label>`;
  if (!s.missing) return `${head}<p class="collector-empty-state">Nie brakuje Ci żadnego tomu. Wszystkie kolekcje są pełne albo w drodze.</p>`;
  const blocks = fair.collections
    .map((collection) => {
      const shown = { ...collection, volumes: collection.volumes.filter((volume) => !onlyPriority || volume.priority) };
      if (!shown.volumes.length) return '';
      const groups = fairGroups(shown)
        .map(
          (group) =>
            `${group.section ? `<h4 class="collector-fair-section">${escapeHtml(group.section)}</h4>` : ''}<ul class="collector-fair-list">${group.volumes
              .map(
                (volume) =>
                  `<li class="collector-fair-row${volume.priority ? ' is-priority' : ''}"><span class="collector-fair-box" aria-hidden="true"></span><span class="collector-fair-number">${volume.number}</span><span class="collector-fair-title"><b>${volume.priority ? '★ ' : ''}${escapeHtml(volume.title)}</b>${volume.originalTitle ? `<small>${escapeHtml(volume.originalTitle)}</small>` : ''}${volume.also?.length ? `<small>też: ${escapeHtml(volume.also.join(' · '))}</small>` : ''}${volume.rare ? '<small class="collector-fair-rare">rzadki — bierz, gdy go zobaczysz</small>' : ''}</span><span class="collector-fair-price">${volume.payUpTo != null ? `<b>${escapeHtml(payUpToText(volume))}</b>` : ''}${volume.cheapest != null ? `<small>teraz od ${escapeHtml(money(volume.cheapest))}</small>` : ''}${volume.payUpTo == null && volume.cheapest == null ? '<small class="collector-fair-none">brak ofert</small>' : ''}</span></li>`,
              )
              .join('')}</ul>`,
        )
        .join('');
      return `<section class="collector-panel collector-fair"><h3 class="collector-section">${escapeHtml(collection.name)} <small>brakuje ${collection.missing ?? collection.volumes.length} z ${collection.total}</small></h3>${groups}</section>`;
    })
    .join('');
  return `${head}<div class="collector-fair-sheet">${blocks || '<p class="collector-empty-state">Żaden brakujący tom nie ma ★.</p>'}</div>`;
}

/** The fair list as plain text, to paste into notes or a message. Pure (tested). */
export function fairText(fair, { onlyPriority = false } = {}) {
  const lines = [];
  for (const collection of fair.collections) {
    const volumes = collection.volumes.filter((volume) => !onlyPriority || volume.priority);
    if (!volumes.length) continue;
    if (lines.length) lines.push('');
    lines.push(`${collection.name} (brakuje ${collection.missing ?? collection.volumes.length} z ${collection.total})`);
    for (const group of fairGroups({ volumes })) {
      if (group.section) lines.push(`  ${group.section}`);
      for (const volume of group.volumes) {
        const price = payUpToText(volume);
        lines.push(`  [ ] t. ${volume.number} ${volume.priority ? '★ ' : ''}${volume.title}${volume.originalTitle ? ` (${volume.originalTitle})` : ''}${price ? ` — ${price}` : ''}${volume.also?.length ? ` (też: ${volume.also.join(', ')})` : ''}${volume.rare ? ' — rzadki' : ''}`);
      }
    }
  }
  return lines.join('\n');
}

const MONTHS = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];

/** Copies per month as SVG bars (no inline style), with the money in the title of each bar. Pure (tested). */
export function monthsChart(months, { key = 'copies', noun = ['egzemplarz', 'egzemplarze', 'egzemplarzy'], money: withMoney = true, aria = 'Egzemplarze w ostatnich 12 miesiącach' } = {}) {
  const top = Math.max(1, ...months.map((month) => month[key]));
  const width = 24;
  const gap = 10;
  const height = 120;
  const bars = months
    .map((month, index) => {
      // Room above the tallest bar for its number.
      const count = month[key];
      const h = Math.round((count / top) * (height - 36));
      const x = index * (width + gap);
      const label = MONTHS[Number(month.month.slice(5, 7)) - 1] || '';
      return `<g><title>${label} ${month.month.slice(0, 4)}: ${count} ${plural(count, ...noun)}${withMoney ? `, ${money(month.spent)}` : ''}</title><rect class="collector-bar${count ? '' : ' is-empty'}" x="${x}" y="${height - 18 - Math.max(h, 2)}" width="${width}" height="${Math.max(h, 2)}" rx="4"></rect>${count ? `<text class="collector-bar-value" x="${x + width / 2}" y="${height - 22 - h}" text-anchor="middle">${count}</text>` : ''}<text class="collector-bar-label" x="${x + width / 2}" y="${height - 4}" text-anchor="middle">${label}</text></g>`;
    })
    .join('');
  const total = months.length * (width + gap) - gap;
  return `<svg class="collector-chart" viewBox="0 0 ${total} ${height}" role="img" aria-label="${aria}">${bars}</svg>`;
}

/** „Historia”: totals, the months, the complete sub-series and the latest copies. Pure (tested). */
export function historyMarkup(history, escapeHtml) {
  const t = history.totals;
  const hero = `<section class="collector-hero"><div><p class="collector-kicker">Historia</p><h2>${t.copies} ${plural(t.copies, 'egzemplarz', 'egzemplarze', 'egzemplarzy')} w kolekcjach</h2><p class="collector-sub">${t.owned} na półce${t.ordered ? ` · ${t.ordered} w drodze` : ''}</p></div><dl class="collector-stats">${t.spent > 0 ? `<div><dt>Wydane</dt><dd>${money(t.spent)}</dd></div>` : ''}<div><dt>Średnio za tom</dt><dd>${t.average != null ? money(t.average) : '—'}</dd></div><div><dt>Wartość półki</dt><dd>${money(t.shelfValue)}${valueChangeMarkup(history.valueTrend)}</dd></div></dl></section>`;
  const value = valueChartMarkup(history.valueTrend);
  const chart = `<section class="collector-panel"><h3 class="collector-section">Ostatnie 12 miesięcy</h3>${monthsChart(history.months)}</section>`;
  const complete = history.complete.length
    ? `<section class="collector-panel"><h3 class="collector-section">Skompletowane</h3><ul class="collector-trophies">${history.complete
        .map((item) => `<li class="collector-trophy"><span class="collector-trophy-mark" aria-hidden="true">✓</span><span><b>${escapeHtml(item.section ?? item.collection)}</b><small>${item.section ? `${escapeHtml(item.collection)} · ` : 'cała kolekcja · '}${item.volumes} ${plural(item.volumes, 'tom', 'tomy', 'tomów')}</small></span></li>`)
        .join('')}</ul></section>`
    : '';
  const recent = history.recent.length
    ? `<section class="collector-panel"><h3 class="collector-section">Ostatnie nabytki</h3>${foldedRowsMarkup(
        history.recent.map(
          (copy) =>
            `<li class="collector-timeline-row has-thumb is-${copy.status}"><span class="collector-timeline-thumb">${coverTile(copy.cover, copy.number, escapeHtml)}</span><span class="collector-timeline-date">${escapeHtml(copy.acquiredOn ?? '—')}</span><span class="collector-timeline-text"><b>t. ${copy.number} ${escapeHtml(copy.title)}</b><small>${escapeHtml(copy.collection)}${copy.section ? ` · ${escapeHtml(copy.section)}` : ''}</small></span><span class="collector-timeline-meta">${copy.status === 'ordered' ? '<span class="collector-badge-inline">w drodze</span>' : ''}${copy.pricePaid != null ? `<b>${escapeHtml(money(copy.pricePaid))}</b>` : ''}${copy.source ? `<small>${escapeHtml(copy.source)}</small>` : ''}</span></li>`,
        ),
        8,
        'collector-timeline',
      )}</section>`
    : '<p class="collector-empty-state">Nie ma jeszcze egzemplarzy. Oznacz tom „Mam” albo „Kupiłem — w drodze”, a pojawi się tutaj.</p>';
  return `${hero}${value}${chart}${complete}${recent}`;
}

/** One row of „Braki — oferty teraz”: cover, where it is, the best offer, and the quiet actions. Pure. */
function huntRowMarkup(item, escapeHtml) {
  const badges = [
    item.priority ? '<span class="collector-hunt-badge is-priority">★ najbardziej chcesz</span>' : '',
    item.inBudget ? `<span class="collector-hunt-badge is-budget">w Twojej cenie (do ${escapeHtml(money(item.maxPrice))})</span>` : '',
    item.rare ? `<span class="collector-hunt-badge is-rare" title="${escapeHtml(pulseText(item.pulse))}">${escapeHtml(rareShort(item.pulse))}</span>` : '',
    item.cheapest.saving > 0 ? `<span class="collector-hunt-badge is-deal">taniej o ${escapeHtml(money(item.cheapest.saving))}</span>` : '',
  ].join('');
  const also = (item.also ?? []).map((other) => `${other.collection} t. ${other.number}`).join(' · ');
  const volumeIds = [item.volumeId, ...(item.also ?? []).map((other) => other.volumeId)].join(',');
  const href = escapeHtml(safeOfferHref(item.cheapest.url));
  // A shop-window card: the cover with the price on it, the volume, the badges, and both actions in view.
  return `<li class="collector-hunt-row is-card${item.cheapest.saving > 0 || item.inBudget ? ' is-deal' : ''}"><a class="collector-hunt-cover" href="${href}" target="_blank" rel="noopener noreferrer" tabindex="-1" aria-hidden="true">${coverTile(item.cover, item.number, escapeHtml)}<span class="collector-hunt-price">${escapeHtml(money(item.cheapest.price))}</span></a><span class="collector-hunt-text"><small>${escapeHtml(item.collection)}${item.section ? ` · ${escapeHtml(item.section)}` : ''}</small><b>t. ${item.number} ${escapeHtml(item.title)}</b>${also ? `<small>też: ${escapeHtml(also)}</small>` : ''}${badges ? `<span class="collector-hunt-badges">${badges}</span>` : ''}<small>${escapeHtml(item.cheapest.source)}${item.cheapest.lastSeenAt ? ` · widziana ${escapeHtml(date(item.cheapest.lastSeenAt))}` : ''}${item.liveOffers > 1 ? ` · ${item.liveOffers} ofert` : ''}${item.cheapest.worth != null ? ` · wycena ${escapeHtml(money(item.cheapest.worth))}` : ''}</small></span><span class="collector-hunt-actions"><a class="button primary compact" href="${href}" target="_blank" rel="noopener noreferrer">Kup od ${escapeHtml(money(item.cheapest.price))}</a><button type="button" class="button ghost compact" data-hunt-ordered="${escapeHtml(volumeIds)}">Kupiłem</button><button type="button" class="link-button" data-hunt-open="${escapeHtml(item.collectionId)}" data-volume="${escapeHtml(item.volumeId)}">W kolekcji</button></span></li>`;
}

/**
 * „Budżet miesiąca” at the top of „Oferty teraz”: without a budget a small form; with one the bar of
 * this month, what is left and the missing volumes that fit the rest, each offer one click away. Pure (tested).
 */
export function budgetMarkup(budget, escapeHtml) {
  const form = (value) => `<form class="collector-inline collector-budget-form" data-budget-form><label class="field"><span>Budżet na miesiąc, zł</span><input name="monthly" type="number" min="0" step="1" inputmode="numeric" value="${value ? Math.round(value / 100) : ''}" placeholder="np. 200"></label><button type="submit" class="button secondary compact">${value ? 'Zmień' : 'Ustaw'}</button></form>`;
  if (!budget) return `<details class="collector-budget is-empty"><summary>Ustaw budżet miesiąca <small>— podpowiem, co zmieści się w reszcie</small></summary>${form(null)}</details>`;
  const over = budget.spent > budget.monthly;
  const percent = Math.min(100, Math.round((budget.spent / budget.monthly) * 100));
  const plan = budget.plan.length
    ? `<p class="collector-kicker">W reszcie zmieścisz${budget.plan.length > 1 ? ` (${escapeHtml(money(budget.total))})` : ''}</p><ul class="collector-budget-plan">${budget.plan
        .map((item) => `<li><a href="${escapeHtml(safeOfferHref(item.url))}" target="_blank" rel="noopener noreferrer"><b>${escapeHtml(money(item.price))}</b> t. ${item.number} ${escapeHtml(item.title)}<small>${escapeHtml(item.collection)}</small></a></li>`)
        .join('')}</ul>`
    : `<p class="collector-sub">${budget.left ? 'Żadna oferta na brak nie mieści się w reszcie budżetu.' : 'Budżet tego miesiąca jest wykorzystany.'}</p>`;
  return `<section class="collector-budget${over ? ' is-over' : ''}"><div class="collector-budget-head"><p><span class="collector-kicker">Budżet: ${escapeHtml(MONTH_NAMES[Number(budget.month.slice(5, 7)) - 1] ?? budget.month)}</span><b>${escapeHtml(money(budget.spent))}</b> z ${escapeHtml(money(budget.monthly))} · ${over ? `<b class="collector-budget-over">ponad o ${escapeHtml(money(budget.spent - budget.monthly))}</b>` : `zostało <b>${escapeHtml(money(budget.left))}</b>`}</p>${progressBar(percent, `wydane ${percent}% budżetu`)}</div>${plan}<details class="collector-budget-edit"><summary>Zmień budżet</summary>${form(budget.monthly)}<small>Wydane = ceny zakupu egzemplarzy z tego miesiąca (data egzemplarza, inaczej dzień zapisu). Puste pole albo 0 wyłącza budżet.</small></details></section>`;
}

/**
 * „Blisko mety”: started sub-series (or collections) that 1–3 purchases finish, every missing
 * volume with an offer now: the covers in a row, the cost of finishing, each offer one click away
 * and „Kupiłem wszystkie” (one request that skips a volume already having a copy). Pure (tested).
 */
export function finishLineMarkup(lines, escapeHtml) {
  if (!lines?.length) return '';
  const cards = lines
    .map((line) => {
      const name = line.section ? `${line.collection} · ${line.section}` : line.loose ? `${line.collection} · bez podserii` : line.collection;
      const slots = line.missing
        .map((volume) => `<li><a class="collector-finish-slot" href="${escapeHtml(safeOfferHref(volume.url))}" target="_blank" rel="noopener noreferrer"><span class="collector-finish-cover">${coverTile(volume.cover, volume.number, escapeHtml)}</span><span><b>t. ${volume.number}</b> ${escapeHtml(volume.title)}<small>${escapeHtml(money(volume.price))} · ${escapeHtml(volume.source ?? '')}</small></span></a></li>`)
        .join('');
      const ids = line.missing.map((volume) => volume.volumeId).join(',');
      const count = line.missing.length;
      return `<article class="collector-finish"><header><p class="collector-kicker">${count === 1 ? 'Brakuje 1 tomu' : `Brakuje ${count} tomów`}</p><h4>${escapeHtml(name)}</h4><p class="collector-finish-bar">${progressBar(Math.round((line.have / line.total) * 100), `masz lub w drodze ${line.have} z ${line.total}`)}<small>${line.have} z ${line.total}${line.owned != null && line.owned < line.have ? ` (${line.have - line.owned} w drodze)` : ''} → ${line.total} z ${line.total} za <b>${escapeHtml(money(line.cost))}</b></small></p></header><ul class="collector-finish-slots">${slots}</ul><button type="button" class="button ghost compact" data-hunt-ordered="${escapeHtml(ids)}">Kupiłem ${count === 1 ? 'ten tom' : 'wszystkie'}</button></article>`;
    })
    .join('');
  return `<section class="collector-finish-line"><h3 class="collector-section">Blisko mety <small>domknij serię 1–3 zakupami</small></h3><div class="collector-finish-grid">${cards}</div></section>`;
}

/** How many rows a section of „Braki” shows at first and per „Pokaż więcej”. */
export const HUNT_PAGE = 20;

const SELLER_BOOKS_SHOWN = 6;

/**
 * „Od jednego sprzedawcy”: sellers with two or more missing volumes now (collector-sellers.mjs),
 * one parcel instead of several; each book links to the seller's offer and lists the volumes it is
 * (one book can be a volume of two collections); a long list folds after SELLER_BOOKS_SHOWN. Pure (tested).
 */
export function sellersMarkup(sellers, escapeHtml) {
  if (!sellers?.length) return '';
  const rows = sellers
    .map((seller) => {
      const name = seller.sellerName || (seller.sellerUrl ? `profil sprzedawcy (nr ${seller.sellerId})` : 'sprzedawca bez nazwy');
      const saved = seller.shipping > 0 ? ` · wysyłka od ${escapeHtml(money(seller.shipping))} raz, nie ${seller.books.length} razy` : '';
      const book = (item) => {
        const [first, ...also] = item.volumes;
        const where = [first, ...also].map((volume) => `${volume.collection} t. ${volume.number}`).join(' · ');
        return `<li><a href="${escapeHtml(safeOfferHref(item.url))}" target="_blank" rel="noopener noreferrer">${item.volumes.some((volume) => volume.priority) ? '★ ' : ''}${escapeHtml(first.title)}</a> <small>${escapeHtml(where)}</small> <span class="collector-seller-price">${escapeHtml(money(item.price))}</span></li>`;
      };
      const shown = seller.books.slice(0, SELLER_BOOKS_SHOWN).map(book).join('');
      const more = seller.books.length - SELLER_BOOKS_SHOWN;
      const rest = more > 0 ? `<details class="collector-seller-more"><summary>i jeszcze ${more}</summary><ul class="collector-seller-volumes">${seller.books.slice(SELLER_BOOKS_SHOWN).map(book).join('')}</ul></details>` : '';
      const who = seller.sellerUrl ? `<a href="${escapeHtml(safeOfferHref(seller.sellerUrl))}" target="_blank" rel="noopener noreferrer">${escapeHtml(name)}</a>` : escapeHtml(name);
      return `<li class="collector-seller"><p class="collector-seller-head"><b>${who}</b> <small>${escapeHtml(seller.source)}</small></p><p class="collector-sub">${seller.books.length} ${plural(seller.books.length, 'brakująca książka', 'brakujące książki', 'brakujących książek')} w jednej paczce · razem ${escapeHtml(money(seller.total))}${saved}</p><ul class="collector-seller-volumes">${shown}</ul>${rest}</li>`;
    })
    .join('');
  return `<details class="collector-hunt-section collector-sellers-section"${sellers.length <= 3 ? ' open' : ''}><summary><h3 class="collector-section">Od jednego sprzedawcy <small>${sellers.length}</small></h3></summary><p class="inline-note">Kilka Twoich braków naraz: jedna przesyłka.</p><ul class="collector-sellers">${rows}</ul></details>`;
}

/**
 * „Braki — oferty teraz”: the missing volumes with an offer now in two sections, „W Twojej cenie /
 * poniżej wyceny” (open) and „Pozostałe” (folded), each limited to `limit` rows. Pure (tested).
 */
export function huntMarkup(hunt, alertsOnlyMine, escapeHtml, { limit = HUNT_PAGE } = {}) {
  const s = hunt.summary;
  const head = `<section class="collector-hero collector-hunt-hero"><div><p class="collector-kicker">Oferty teraz</p><h2>${s.withOffer} ${plural(s.withOffer, 'brak ma', 'braki mają', 'braków ma')} teraz ofertę</h2><p class="collector-sub">z ${s.missing} ${plural(s.missing, 'brakującego tomu', 'brakujących tomów', 'brakujących tomów')}${s.belowWorth ? ` · <b>${s.belowWorth} poniżej wyceny</b>` : ''}${s.inBudget ? ` · <b>${s.inBudget} w Twojej cenie</b>` : ''}${s.rare ? ` · <b>${s.rare} ${plural(s.rare, 'rzadki', 'rzadkie', 'rzadkich')}</b>` : ''}${s.books != null && s.books < s.withOffer ? ` · ${s.books} ${plural(s.books, 'książka', 'książki', 'książek')} (część tomów jest w 2 kolekcjach)` : ''}</p></div><dl class="collector-stats"><div><dt>Wszystkie najtańsze razem</dt><dd>${money(s.cost)}</dd></div></dl></section>`;
  const alerts = `<label class="check-row collector-alerts is-quiet"><input type="checkbox" data-collector-alerts${alertsOnlyMine ? ' checked' : ''}> <span>Powiadamiaj tylko o okazjach na braki z moich kolekcji</span></label>`;
  if (!hunt.items.length) return `${head}${budgetMarkup(hunt.budget, escapeHtml)}<p class="collector-empty-state">Teraz żaden brakujący tom nie ma oferty. Snajper ich szuka; nowe pojawią się tutaj.</p>${alerts}`;
  const good = hunt.items.filter((item) => item.inBudget || item.rare || item.cheapest.saving > 0);
  const rest = hunt.items.filter((item) => !(item.inBudget || item.rare || item.cheapest.saving > 0));
  const section = (title, items, open) => {
    if (!items.length) return '';
    const shown = items.slice(0, limit);
    const more = items.length - shown.length;
    return `<details class="collector-hunt-section"${open ? ' open' : ''}><summary><h3 class="collector-section">${title} <small>${items.length}</small></h3></summary><ul class="collector-hunt is-cards">${shown.map((item) => huntRowMarkup(item, escapeHtml)).join('')}</ul>${more > 0 ? `<button type="button" class="button ghost compact collector-hunt-more" data-hunt-more>Pokaż więcej (jeszcze ${more})</button>` : ''}</details>`;
  };
  return `${head}${budgetMarkup(hunt.budget, escapeHtml)}${finishLineMarkup(hunt.finishLine, escapeHtml)}${section('W Twojej cenie, poniżej wyceny albo rzadkie', good, true)}${sellersMarkup(hunt.sellers, escapeHtml)}${section(good.length ? 'Pozostałe' : 'Oferty na braki', rest, !good.length)}${alerts}`;
}

/** The form of a new collection: a ready list or a pasted one. Pure (tested). */
export function newCollectionMarkup(presets, escapeHtml, labels = []) {
  const fromLabels = labels.length
    ? `<div class="collector-from-label"><span>Z Twojej etykiety, jednym kliknięciem (książki etykiety od razu przypięte do tomów):</span><div class="collector-from-label-list">${labels
        .map((item) => `<button type="button" class="button secondary compact" data-collector-from-label="${escapeHtml(item.label)}">${escapeHtml(item.label)} <small>${item.works}</small></button>`)
        .join('')}</div></div>`
    : '';
  return `<form class="collector-new-form" data-collector-create><h3>Nowa kolekcja</h3>${fromLabels}<label class="field"><span>Gotowa lista</span><select name="presetId"><option value="">— wkleję własną listę —</option>${presets
    .map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)} · ${item.volumes} tomów</option>`)
    .join('')}</select></label><label class="field"><span>Nazwa (dla gotowej listy można zostawić pustą)</span><input name="name" maxlength="120"></label><label class="field"><span>Własna lista: tom w wierszu, np. „01. Polski tytuł (Original title)”; „### Podseria” grupuje. Można zostawić puste.</span><textarea name="text" rows="8" spellcheck="false"></textarea></label><div class="collector-form-actions"><button type="submit" class="button primary">Utwórz kolekcję</button><button type="button" class="button ghost" data-collector-cancel>Anuluj</button></div></form>`;
}

/** One volume as a tile of the wall. Pure (tested). */
/** Lower case without Polish marks, for „Szukaj tomu”. Pure. */
export function foldSearch(text) {
  return String(text ?? '').toLowerCase().replaceAll('ł', 'l').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

/** What „Szukaj tomu” looks in: the titles, the other translations and the sub-series. Pure (tested). */
export function volumeSearchText(volume) {
  return foldSearch([volume.title, volume.originalTitle, ...(volume.aliases ?? []), volume.section].filter(Boolean).join(' '));
}

/**
 * Whether a tile (its data-search and data-number) matches the typed words: every word is in the
 * titles, and a word that is a number is the volume number („13”, „t. 13”). Pure (tested).
 */
export function volumeMatches({ search = '', number = '' }, query) {
  const words = foldSearch(query).split(' ').filter((word) => word && word !== 't');
  return words.every((word) => (/^\d+$/.test(word) ? String(number) === String(Number(word)) : ` ${search} `.includes(word)));
}

export function tileMarkup(volume, escapeHtml, { edit = false } = {}) {
  const badges = [
    volume.state === 'owned' ? '<span class="collector-badge is-owned" aria-hidden="true">✓</span>' : '',
    volume.state === 'ordered' ? '<span class="collector-badge is-ordered">w drodze</span>' : '',
    volume.priority && volume.state === 'missing' ? '<span class="collector-badge is-priority" aria-hidden="true">★</span>' : '',
    volume.copies.length > 1 ? `<span class="collector-badge is-copies">×${volume.copies.length}</span>` : '',
    volume.reading ? `<span class="collector-badge is-read-${volume.reading.status}" title="${READ_TEXT[volume.reading.status]}">${BOOK_ICON}</span>` : '',
  ].join('');
  const readState = volume.reading?.status ?? 'none';
  const price =
    volume.state === 'missing'
      ? volume.cheapest
        ? `<span class="collector-tile-price${volume.cheapest.saving > 0 ? ' is-deal' : ''}">${escapeHtml(money(volume.cheapest.price))}</span>`
        : volume.works.length
          ? '<span class="collector-tile-price is-none">brak ofert</span>'
          : '<span class="collector-tile-price is-none">szukam</span>'
      : '';
  const label = `t. ${volume.number} ${volume.title}, ${STATE_TEXT[volume.state]}${volume.state === 'missing' && volume.cheapest ? `, od ${money(volume.cheapest.price)}` : ''}${volume.reading ? `, ${READ_TEXT[volume.reading.status].toLowerCase()}` : ''}`;
  return `<li class="collector-tile is-${volume.state}" data-state="${volume.state}"${volume.priority && volume.state === 'missing' ? ' data-priority' : ''}${isRare(volume.pulse) ? ' data-rare' : ''} data-reading="${readState}" data-number="${volume.number}" data-search="${escapeHtml(volumeSearchText(volume))}"><button type="button" class="collector-tile-button" ${edit ? 'data-volume-edit' : 'data-volume-open'}="${escapeHtml(volume.id)}" aria-label="${escapeHtml(edit ? `Edytuj: t. ${volume.number} ${volume.title}` : label)}"><span class="collector-cover">${coverTile(volume.cover, volume.number, escapeHtml)}${badges}<span class="collector-number">${volume.number}</span></span><span class="collector-tile-title">${escapeHtml(volume.title)}</span>${price}</button></li>`;
}

/** A volume of a collection as a spine of „Regał” (the shape of `shelfSpines` on the server). Pure (tested). */
export function spineOf(volume) {
  const missing = volume.state === 'missing';
  const offer = missing && volume.cheapest ? volume.cheapest : null;
  return {
    id: volume.id,
    number: volume.number,
    title: volume.title,
    section: volume.section ?? null,
    state: volume.state,
    cover: volume.cover ?? null,
    read: volume.reading?.status ?? null,
    priority: Boolean(volume.priority),
    price: offer ? offer.price : null,
    deal: Boolean(offer) && (Number(offer.saving) > 0 || (volume.maxPrice != null && offer.price <= volume.maxPrice)),
    rare: isRare(volume.pulse),
    search: volumeSearchText(volume),
  };
}

/** The wall of a collection as planks of spines, one per sub-series (skipped volumes left out). Pure (tested). */
export function collectionCaseMarkup(detail, escapeHtml) {
  return groupsOf(detail)
    .map((group) => ({ ...group, volumes: group.volumes.filter((volume) => volume.state !== 'skipped') }))
    .filter((group) => group.volumes.length)
    .map((group) => {
      const owned = group.volumes.filter((volume) => volume.state === 'owned').length;
      const title = group.section ? `<h3 class="collector-section">${escapeHtml(group.section)} <small>${owned} z ${group.volumes.length}${owned === group.volumes.length ? ' ✓' : ''}</small></h3>` : '';
      const spines = group.volumes.map((volume) => spineMarkup(spineOf(volume), detail.id, escapeHtml)).join('');
      return `<section class="collector-case${owned === group.volumes.length ? ' is-complete' : ''}">${title}<ol class="collector-case-row" aria-label="${escapeHtml(`Tomy: ${group.section ?? detail.name}`)}">${spines}</ol></section>`;
    })
    .join('');
}

/** „Okładki” or „Regał”: how the wall of a collection is drawn. Pure. */
export function wallSwitchMarkup(mode) {
  return `<div class="collector-wall-switch" role="group" aria-label="Widok tomów">${[
    ['covers', 'Okładki'],
    ['case', 'Regał'],
  ]
    .map(([value, text]) => `<button type="button" class="collector-filter-button" data-wall-mode="${value}" aria-pressed="${value === mode}">${text}</button>`)
    .join('')}</div>`;
}

/**
 * „Teraz w tej kolekcji”: the best buy now (★ first, then a deal, the biggest saving, the lowest
 * price) with the offer one click away, the books on their way with „Doszła”, and how many volumes
 * have no book in the catalogue yet. Nothing when there is nothing to do. Pure (tested).
 */
export function nextStepsMarkup(detail, escapeHtml) {
  const deal = (volume) => spineOf(volume).deal;
  const buys = detail.volumes
    .filter((volume) => volume.state === 'missing' && volume.cheapest)
    .sort(
      (a, b) =>
        Number(b.priority) - Number(a.priority) ||
        Number(deal(b)) - Number(deal(a)) ||
        Number(b.cheapest.saving ?? -Infinity) - Number(a.cheapest.saving ?? -Infinity) ||
        a.cheapest.price - b.cheapest.price,
    );
  const best = buys[0];
  const arriving = detail.volumes
    .filter((volume) => volume.state === 'ordered')
    .map((volume) => ({ volume, copy: volume.copies.find((copy) => copy.status === 'ordered') }))
    .filter((item) => item.copy)
    .sort((a, b) => a.volume.number - b.volume.number);
  const searching = detail.volumes.filter((volume) => volume.state === 'missing' && !volume.works.length).length;
  const cards = [];
  if (best) {
    const offer = best.cheapest;
    const inPrice = best.maxPrice != null && offer.price <= best.maxPrice;
    const why = inPrice
      ? `<span class="collector-step-badge is-price">w Twojej cenie do ${escapeHtml(money(best.maxPrice))}</span>`
      : Number(offer.saving) > 0
        ? `<span class="collector-step-badge">taniej o ${escapeHtml(money(offer.saving))}</span>`
        : '';
    const more = buys.length > 1 ? `<small>${buys.length - 1} ${plural(buys.length - 1, 'inny brak', 'inne braki', 'innych braków')} z ofertą — <button type="button" class="link-button" data-collector-tab="gaps">Braki →</button></small>` : '';
    cards.push(
      `<article class="collector-step is-buy"><span class="collector-step-cover">${coverTile(best.cover, best.number, escapeHtml)}</span><div class="collector-step-text"><p class="collector-kicker">${best.priority ? '★ Najbardziej chcesz' : 'Najlepszy zakup teraz'}</p><h3><button type="button" class="link-button" data-volume-open="${escapeHtml(best.id)}">t. ${best.number} ${escapeHtml(best.title)}</button></h3><p class="collector-step-price"><b>${escapeHtml(money(offer.price))}</b>${offer.source ? ` <small>${escapeHtml(offer.source)}</small>` : ''} ${why}</p>${more}</div><a class="button primary compact" href="${escapeHtml(safeOfferHref(offer.url))}" target="_blank" rel="noopener noreferrer">Otwórz ogłoszenie</a></article>`,
    );
  }
  if (arriving.length) {
    const rows = arriving
      .slice(0, 4)
      .map(({ volume, copy }) => `<li><button type="button" class="link-button" data-volume-open="${escapeHtml(volume.id)}">t. ${volume.number} ${escapeHtml(volume.title)}</button><button type="button" class="button secondary compact" data-step-arrived="${escapeHtml(copy.id)}" data-number="${volume.number}">Doszła</button></li>`)
      .join('');
    const rest = arriving.length > 4 ? `<small>i ${arriving.length - 4} więcej w filtrze „W drodze”</small>` : '';
    cards.push(`<article class="collector-step is-arriving"><p class="collector-kicker">W drodze · ${arriving.length}</p><ul class="collector-step-list">${rows}</ul>${rest}</article>`);
  }
  if (searching)
    cards.push(
      `<article class="collector-step is-searching"><p class="collector-kicker">Szukam</p><p><b>${searching}</b> ${plural(searching, 'tom nie ma', 'tomy nie mają', 'tomów nie ma')} jeszcze książki w katalogu. Snajper (gdy włączony) szuka ich po tytule; książka trafi do tomu dopiero przez ISBN.</p></article>`,
    );
  if (!cards.length) return '';
  return `<section class="collector-steps" aria-label="Teraz w tej kolekcji">${cards.join('')}</section>`;
}

/**
 * Confetti over „Seria skompletowana”: 36 paper bits in SVG attributes (no inline style), the same
 * every time; they fall only when the collection has just been completed (.is-new). Pure (tested).
 */
export function confettiMarkup() {
  let seed = 7;
  const next = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  const bits = Array.from({ length: 36 }, (_, index) => {
    const x = Math.round(next() * 590);
    const y = Math.round(next() * 40) - 30;
    const w = 4 + Math.round(next() * 5);
    const h = 8 + Math.round(next() * 6);
    const turn = Math.round(next() * 180);
    return `<rect class="collector-confetti-bit c${index % 5} d${index % 4}" x="${x}" y="${y}" width="${w}" height="${h}" rx="1" transform="rotate(${turn} ${x + w / 2} ${y + h / 2})"></rect>`;
  }).join('');
  return `<svg class="collector-confetti" viewBox="0 0 600 120" preserveAspectRatio="none" aria-hidden="true">${bits}</svg>`;
}

/** A collection: head with ring and numbers, filter, the wall grouped by sections. Pure (tested). */
export function collectionMarkup(detail, filter, escapeHtml, { edit = false, query = '', wall = 'covers' } = {}) {
  const t = detail.totals;
  const chips = [
    `<span><b>${t.owned}</b> masz</span>`,
    t.ordered ? `<span><b>${t.ordered}</b> w drodze</span>` : '',
    `<span><b>${t.missing}</b> brakuje</span>`,
    t.finishCost ? `<span>dokończenie <b>${money(t.finishCost)}</b> (${t.missingWithOffer} z ofertą${t.missingNotInCatalogue ? `, ${t.missingNotInCatalogue} szukam` : ''})</span>` : '',
    t.shelfValue ? `<span>wartość półki <b>${money(t.shelfValue)}</b></span>` : '',
    t.spent ? `<span>wydane <b>${money(t.spent)}</b></span>` : '',
    detail.reading?.base ? `<span><b>${detail.reading.read}</b> z ${detail.reading.base} przeczytane</span>` : '',
  ].join('');
  const backdrop = [...detail.volumes.filter((volume) => volume.state === 'owned'), ...detail.volumes].find((volume) => volume.cover)?.cover;
  const head = `<header class="collector-head${backdrop ? ' has-backdrop' : ''}">${backdrop ? `<img class="collector-head-backdrop" src="${escapeHtml(backdrop)}" alt="" aria-hidden="true">` : ''}<button type="button" class="button ghost compact" data-collector-back>← Półka</button><div class="collector-head-main">${ringMarkup(t.percent, { size: 84 })}<div><h2>${escapeHtml(detail.name)}</h2><p class="collector-sub">${t.owned + t.ordered} z ${t.volumes} ${plural(t.volumes, 'tomu', 'tomów', 'tomów')}${t.complete ? ' · <b>Komplet!</b>' : ''}</p><p class="collector-chips">${chips}</p></div></div><div class="collector-head-actions"><button type="button" class="button primary compact" data-collector-edit>${edit ? 'Gotowe' : 'Edytuj kolekcję'}</button>${edit ? '' : `<button type="button" class="button secondary compact" data-collector-copy>Kopiuj listę braków</button><details class="collector-more"><summary>Więcej</summary><div class="collector-more-menu"><button type="button" class="button ghost compact" data-collector-poster>Plakat (PNG)</button><a class="button ghost compact" href="/api/export/collector.csv?collection=${encodeURIComponent(detail.id)}" download>Eksport CSV</a><button type="button" class="button ghost compact" data-collector-match>Dopasuj do katalogu</button></div></details>`}</div></header>`;
  // „Szukaj tomu”: narrows the wall while typing (title, original, other translations, sub-series; a
  // number is the volume number), together with the state filters.
  const search = `<label class="collector-search"><span class="sr-only">Szukaj tomu</span><input type="search" data-volume-search value="${escapeHtml(query)}" placeholder="Szukaj tomu: tytuł albo numer" autocomplete="off" spellcheck="false"></label>`;
  const tabs = `<div class="collector-filter" role="group" aria-label="Pokaż tomy">${FILTERS.map(
    ([value, text]) => `<button type="button" class="collector-filter-button" data-collector-filter="${value}" aria-pressed="${value === filter}">${text}</button>`,
  ).join('')}</div>`;
  const groups = groupsOf(detail);
  const sections = sectionsIn(detail);
  const walls = groups
    .filter((group) => edit || group.volumes.length)
    .map((group, index) => {
      const owned = group.volumes.filter((volume) => volume.state === 'owned').length;
      const counted = group.volumes.filter((volume) => volume.state !== 'skipped').length;
      const tiles = group.volumes.map((volume) => tileMarkup(volume, escapeHtml, { edit })).join('');
      if (!edit) {
        const title = group.section ? `<h3 class="collector-section">${escapeHtml(group.section)} <small>${owned} z ${counted}${owned === counted && counted ? ' ✓' : ''}</small></h3>` : '';
        return `<section class="collector-group">${title}<ul class="collector-wall">${tiles}</ul></section>`;
      }
      const name = group.section;
      const at = name ? sections.indexOf(name) : -1;
      const controls = name
        ? `<form class="collector-section-edit" data-section-rename="${escapeHtml(name)}"><label class="field"><span class="sr-only">Nazwa podserii</span><input name="to" value="${escapeHtml(name)}" maxlength="120"></label><button type="submit" class="button ghost compact">Zmień nazwę</button><button type="button" class="button ghost compact" data-section-move="${escapeHtml(name)}" data-direction="up" aria-label="Przesuń wyżej"${at <= 0 ? ' disabled' : ''}>↑</button><button type="button" class="button ghost compact" data-section-move="${escapeHtml(name)}" data-direction="down" aria-label="Przesuń niżej"${at === sections.length - 1 ? ' disabled' : ''}>↓</button><button type="button" class="button ghost compact" data-section-delete="${escapeHtml(name)}">Usuń podserię</button></form>`
        : `<h3 class="collector-section">Bez podserii <small>${group.volumes.length}</small></h3>`;
      if (!name && !group.volumes.length && groups.length > 1)
        return `<section class="collector-group is-edit" data-group="${index}"><button type="button" class="button ghost compact" data-volume-add="">+ Dodaj tom bez podserii</button></section>`;
      const add = `<li class="collector-tile collector-add-tile"><button type="button" class="collector-tile-button" data-volume-add="${escapeHtml(name ?? '')}"><span class="collector-cover collector-add-cover" aria-hidden="true">+</span><span class="collector-tile-title">Dodaj tom${name ? ` do „${escapeHtml(name)}”` : ''}</span></button></li>`;
      return `<section class="collector-group is-edit" data-group="${index}">${controls}<ul class="collector-wall">${tiles}${add}</ul></section>`;
    })
    .join('');
  const celebrate = t.complete ? `<p class="collector-complete" role="status">${confettiMarkup()}<span>Seria skompletowana — ${t.volumes} z ${t.volumes}!</span></p>` : '';
  if (edit) {
    const rename = `<form class="collector-builder-name" data-collection-rename><label class="field"><span>Nazwa kolekcji</span><input name="name" value="${escapeHtml(detail.name)}" maxlength="120" required></label><label class="field"><span>Opis</span><input name="description" value="${escapeHtml(detail.description ?? '')}" maxlength="300"></label><label class="field collector-wide"><span title="Serie i uniwersa katalogu, w których szukać książek tej kolekcji; oddziel „/”.">Gdzie szukać książek (oddziel „/”)</span><input name="universes" value="${escapeHtml((detail.universes ?? []).join(' / '))}" maxlength="600" placeholder="np. Warhammer 40.000 / Herezja Horusa"></label><button type="submit" class="button secondary compact">Zapisz</button></form>`;
    const addSection = `<form class="collector-section-add" data-section-add><label class="field"><span>Nowa podseria</span><input name="name" maxlength="120" placeholder="np. Gotrek i Felix" required></label><button type="submit" class="button primary compact">+ Dodaj podserię</button></form>`;
    return `${head}<section class="collector-builder"><p class="collector-kicker">Edytujesz kolekcję</p><p class="collector-sub">Zmień nazwę, dodawaj podserie i tomy; kliknij tom, żeby go zmienić.</p>${rename}<section class="collector-danger"><button type="button" class="button ghost compact" data-collector-delete>Usuń kolekcję</button><small>Zniknie razem z zapisanymi egzemplarzami (${t.copies}); książki w katalogu zostają.</small></section></section><div class="collector-walls is-edit">${walls}</div>${addSection}`;
  }
  const empty = detail.volumes.length ? '' : '<p class="collector-empty-state">Ta kolekcja jest jeszcze pusta. Kliknij <b>Edytuj kolekcję</b>, żeby dodać podserie i tomy.</p>';
  if (wall === 'case' && detail.volumes.length)
    return `${head}${celebrate}${nextStepsMarkup(detail, escapeHtml)}${readingStripMarkup(detail.reading, escapeHtml)}<div class="collector-find">${wallSwitchMarkup(wall)}${search}${tabs}</div><div class="collector-bookcase collector-walls is-case" data-filter="${filter}">${collectionCaseMarkup(detail, escapeHtml)}</div>${unassignedMarkup(detail.unassigned, detail.volumes, escapeHtml)}`;
  return `${head}${celebrate}${nextStepsMarkup(detail, escapeHtml)}${readingStripMarkup(detail.reading, escapeHtml)}${detail.volumes.length ? `<div class="collector-find">${wallSwitchMarkup(wall)}${search}${tabs}</div>` : ''}${empty}<div class="collector-walls" data-filter="${filter}">${walls}<p class="inline-note collector-empty">Nic do pokazania w tym filtrze.</p><p class="inline-note collector-search-empty" hidden>Żaden tom nie pasuje do wpisanej nazwy.</p></div>${unassignedMarkup(detail.unassigned, detail.volumes, escapeHtml)}`;
}

/** The sub-series of a collection: saved order, else the order the volumes name them. Pure. */
export function sectionsIn(detail) {
  return detail.sections ?? [...new Set(detail.volumes.map((volume) => volume.section).filter(Boolean))];
}

/** Volumes grouped by sub-series in the owner's order; volumes without one first. Pure (tested). */
export function groupsOf(detail) {
  const sections = sectionsIn(detail);
  const byNumber = (a, b) => a.number - b.number;
  const groups = [{ section: null, volumes: detail.volumes.filter((volume) => !volume.section || !sections.includes(volume.section)).sort(byNumber) }];
  for (const section of sections) groups.push({ section, volumes: detail.volumes.filter((volume) => volume.section === section).sort(byNumber) });
  return groups;
}

/** The builder's form of a volume (new when volume is null). Pure (tested). */
export function volumeFormMarkup(volume, { sections = [], section = null, number = 1 } = {}, escapeHtml) {
  const current = volume ? volume.section : section;
  const options = [`<option value="">— bez podserii —</option>`, ...sections.map((name) => `<option value="${escapeHtml(name)}"${name === current ? ' selected' : ''}>${escapeHtml(name)}</option>`)].join('');
  return `<div class="collector-drawer-head"><span class="collector-drawer-cover">${coverTile(volume?.cover ?? null, volume?.number ?? number, escapeHtml)}</span><div><p class="collector-kicker">${volume ? `Tom ${volume.number}` : 'Nowy tom'}</p><h3>${volume ? escapeHtml(volume.title) : 'Dodaj tom'}</h3></div><button type="button" class="button ghost compact collector-drawer-close" data-drawer-close aria-label="Zamknij">✕</button></div>
<form class="collector-volume-form" data-volume-form="${escapeHtml(volume?.id ?? '')}"><label class="field"><span>Numer</span><input name="number" type="number" min="1" max="10000" step="1" required value="${volume?.number ?? number}"></label><label class="field collector-wide"><span>Polski tytuł</span><input name="title" maxlength="300" required value="${escapeHtml(volume?.title ?? '')}"></label><label class="field collector-wide"><span>Inne polskie tytuły (inne przekłady), oddziel „/”</span><input name="aliases" maxlength="600" value="${escapeHtml((volume?.aliases ?? []).join(' / '))}"></label><label class="field collector-wide"><span>Tytuł oryginalny</span><input name="originalTitle" maxlength="300" value="${escapeHtml(volume?.originalTitle ?? '')}"></label><label class="field collector-wide"><span>ISBN-y tego tomu, oddziel „/”</span><input name="isbns" maxlength="300" inputmode="numeric" value="${escapeHtml((volume?.isbns ?? []).join(' / '))}"></label><label class="field collector-wide"><span>Podseria</span><select name="section">${options}</select></label><div class="collector-form-actions"><button type="submit" class="button primary">${volume ? 'Zapisz tom' : 'Dodaj tom'}</button>${volume ? '<button type="button" class="button ghost" data-volume-delete>Usuń tom</button>' : ''}<button type="button" class="button ghost" data-drawer-close>Anuluj</button></div></form>
<p class="inline-note">Tytuły i ISBN łączą tom z katalogiem (okładka, oferty, wycena).</p>`;
}

/** The drawer of one volume: the state first, then reading, the market and the copies; the rest folds. Pure (tested). */
/** The volumes before and after one in the collection order (sub-series as on the wall). Pure (tested). */
export function neighboursOf(detail, volumeId) {
  const order = groupsOf(detail).flatMap((group) => group.volumes);
  const at = order.findIndex((volume) => volume.id === volumeId);
  if (at < 0) return { prev: null, next: null };
  return { prev: order[at - 1] ?? null, next: order[at + 1] ?? null };
}

/** „← t. 7” and „t. 9 →” under the drawer's head: browse a collection without closing it. Pure. */
export function drawerNavMarkup({ prev = null, next = null } = {}, escapeHtml) {
  if (!prev && !next) return '';
  const link = (volume, dir) =>
    volume
      ? `<button type="button" class="collector-drawer-step is-${dir}" data-volume-open="${escapeHtml(volume.id)}" data-step-dir="${dir}" title="${escapeHtml(`t. ${volume.number} ${volume.title}`)}">${dir === 'prev' ? '← ' : ''}t. ${volume.number} <span>${escapeHtml(volume.title)}</span>${dir === 'next' ? ' →' : ''}</button>`
      : '<span></span>';
  return `<nav class="collector-drawer-nav" aria-label="Inne tomy">${link(prev, 'prev')}${link(next, 'next')}</nav>`;
}

export function drawerMarkup(volume, escapeHtml, neighbours = {}) {
  const copies = volume.copies.length
    ? `<ul class="collector-copies">${volume.copies
        .map(
          (copy) =>
            `<li><span class="collector-copy-line"><b>${copy.status === 'owned' ? 'Mam' : 'W drodze'}</b>${copy.condition ? ` · ${CONDITION_TEXT[copy.condition]}` : ''}${copy.pricePaid != null ? ` · ${escapeHtml(money(copy.pricePaid))}` : ''}${copy.acquiredOn ? ` · ${escapeHtml(copy.acquiredOn)}` : ''}${copy.source ? ` · ${escapeHtml(copy.source)}` : ''}${copy.note ? `<small> ${escapeHtml(copy.note)}</small>` : ''}</span>${copy.photo ? `<a class="collector-copy-photo" href="${escapeHtml(copy.photo)}" target="_blank" rel="noopener"><img src="${escapeHtml(copy.photo)}" alt="Twoje zdjęcie egzemplarza" loading="lazy"></a>` : ''}<span class="collector-copy-actions">${copy.status === 'ordered' ? `<button type="button" class="link-button" data-copy-arrived="${escapeHtml(copy.id)}">Dotarła</button>` : ''}<button type="button" class="link-button" data-copy-delete="${escapeHtml(copy.id)}">Usuń</button></span><details class="collector-copy-more"><summary>Zdjęcie egzemplarza</summary><span class="collector-copy-photo-actions"><label class="link-button collector-photo-pick">${copy.photo ? 'Inne zdjęcie' : 'Dodaj zdjęcie'}<input type="file" accept="image/*" data-copy-photo="${escapeHtml(copy.id)}" hidden></label>${copy.photo ? `<button type="button" class="link-button" data-copy-photo-delete="${escapeHtml(copy.id)}">Usuń zdjęcie</button>` : ''}</span></details></li>`,
        )
        .join('')}</ul>`
    : '';
  const offer = volume.cheapest
    ? `<p class="collector-offer"><a class="button primary" href="${escapeHtml(safeOfferHref(volume.cheapest.url))}" target="_blank" rel="noopener noreferrer">Kup od ${escapeHtml(money(volume.cheapest.price))}</a> <span>${escapeHtml(volume.cheapest.source)}${volume.liveOffers > 1 ? ` · ${volume.liveOffers} ofert` : ''}${volume.cheapest.worth != null ? ` · wycena ${escapeHtml(money(volume.cheapest.worth))}` : ''}${volume.cheapest.saving > 0 ? ` · <b class="collector-saving">taniej o ${escapeHtml(money(volume.cheapest.saving))}</b>` : ''}</span></p>`
    : volume.works.length
      ? '<p class="inline-note">Teraz nie ma ofert tego tomu.</p>'
      : '<p class="inline-note">Tego tomu nie ma jeszcze w katalogu; snajper szuka go po tytule, a po rozpoznaniu ISBN książka sama się przypnie.</p>';
  const works = volume.works.length
    ? `<ul class="collector-works">${volume.works
        .map((work) => `<li><span>${escapeHtml(work.title)} <small>${work.by === 'manual' ? 'przypięta przez Ciebie' : work.by === 'isbn' ? 'po ISBN' : work.by === 'original' ? 'po tytule oryginalnym' : 'po tytule'}</small></span><button type="button" class="link-button" data-work-exclude="${escapeHtml(work.workId)}">To nie ten tom</button></li>`)
        .join('')}</ul>`
    : '';
  const conditions = CONDITIONS.map(([value, text]) => `<option value="${value}"${value === 'good' ? ' selected' : ''}>${text}</option>`).join('');
  const segment = [
    ['owned', 'Mam'],
    ['ordered', 'W drodze'],
    ['missing', 'Brak'],
  ]
    .map(([value, text]) => `<button type="button" class="collector-segment-button is-${value}" data-quick="${value}" aria-pressed="${volume.state === value}">${text}</button>`)
    .join('');
  const maxText = volume.maxPrice != null ? ` <small>${escapeHtml(money(volume.maxPrice))}</small>` : '';
  // A volume the owner has: the market is folded (a better copy has its own place above).
  const marketOpen = volume.state === 'owned' ? `<section><details class="collector-fold"><summary><h4>Na rynku</h4></summary>` : '<section><h4>Na rynku</h4>';
  const marketClose = volume.state === 'owned' ? '</details></section>' : '</section>';
  const hintBox = volume.state === 'missing' && volume.maxPrice == null && volume.works.length ? '<div data-price-hint></div>' : '';
  const marketSection = `${marketOpen}${offer}${hintBox}${pulseText(volume.pulse) ? `<p class="collector-pulse${isRare(volume.pulse) ? ' is-rare' : ''}">${escapeHtml(pulseText(volume.pulse))}<small> (z ofert, które widziała aplikacja)</small></p>` : ''}<details class="collector-fold"${volume.maxPrice != null ? ' open' : ''}><summary>Kupuję do … zł${maxText}</summary><form class="collector-inline" data-volume-max><label class="field"><span class="sr-only">Kupuję do … zł</span><input name="max" type="number" min="0.01" step="0.01" inputmode="decimal" value="${volume.maxPrice != null ? (volume.maxPrice / 100).toFixed(2) : ''}" placeholder="np. 25,00"></label><button type="submit" class="button secondary compact">Zapisz</button></form><p class="inline-note" title="Oferta przypiętej książki (przez ISBN) w tej cenie lub tańsza trafia do „Nowych okazji” i na telefon, niezależnie od wyceny. Dotyczy tomów, których nie masz.">Oferta w tej cenie lub tańsza da powiadomienie.</p></details>${marketClose}`;
  const copiesSection = `<section><h4>Twoje egzemplarze</h4>${copies}<details class="collector-add-copy"><summary>${volume.copies.length ? 'Dodaj kolejny egzemplarz' : 'Dodaj ze szczegółami (cena, data, stan)'}</summary><form class="collector-copy-form" data-copy-add><label class="field"><span>Stan</span><select name="status"><option value="owned">Mam</option><option value="ordered">W drodze</option></select></label><label class="field"><span>Kondycja</span><select name="condition"><option value="">—</option>${conditions}</select></label><label class="field"><span>Cena zakupu, zł</span><input name="price" type="number" min="0" step="0.01" inputmode="decimal"></label><label class="field"><span>Data</span><input name="date" type="date"></label><label class="field"><span>Skąd</span><input name="source" maxlength="120" placeholder="Vinted, kiermasz…"></label><label class="field"><span>Notatka</span><input name="note" maxlength="500" placeholder="wydanie, okładka…"></label><button type="submit" class="button primary compact">Dodaj</button></form></details></section>`;
  return `<div class="collector-drawer-head${volume.cover ? ' has-backdrop' : ''}">${volume.cover ? `<img class="collector-head-backdrop" src="${escapeHtml(volume.cover)}" alt="" aria-hidden="true">` : ''}<span class="collector-drawer-cover">${coverTile(volume.cover, volume.number, escapeHtml)}</span><div><p class="collector-kicker">Tom ${volume.number}${volume.section ? ` · ${escapeHtml(volume.section)}` : ''}</p><h3>${escapeHtml(volume.title)}</h3>${volume.originalTitle ? `<p class="collector-sub">${escapeHtml(volume.originalTitle)}</p>` : ''}${volume.aliases?.length ? `<p class="collector-sub">też: ${volume.aliases.map(escapeHtml).join(', ')}</p>` : ''}${volume.state === 'skipped' ? `<p class="collector-state is-skipped">${STATE_TEXT.skipped}</p>` : ''}</div><button type="button" class="button ghost compact collector-drawer-close" data-drawer-close aria-label="Zamknij">✕</button></div>
${drawerNavMarkup(neighbours, escapeHtml)}
<div class="collector-quick"><div class="collector-segment" role="group" aria-label="Stan tomu">${segment}</div><div class="collector-quick-minor"><button type="button" class="link-button" data-volume-toggle="priority" aria-pressed="${volume.priority}">★ Najbardziej chcę</button><button type="button" class="link-button" data-volume-toggle="skipped" aria-pressed="${volume.skipped}">Nie zbieram</button></div></div>
${volume.state === 'owned' ? `${copiesSection}
${marketSection}` : `${marketSection}
${copiesSection}`}
${readingSectionMarkup(volume, escapeHtml)}
<section><details class="collector-fold"><summary><h4>Oferty podpięte do tomu</h4></summary><div data-volume-offers><p class="inline-note">Wczytywanie ofert…</p></div></details></section>
<section><details class="collector-fold"${volume.works.length ? '' : ' open'}><summary><h4>W katalogu${volume.works.length ? ` <small>${volume.works.length}</small>` : ''}</h4></summary>${works}<form class="collector-inline" data-work-search><label class="field"><span>Przypnij inną książkę z katalogu</span><input name="q" type="search" minlength="2" placeholder="tytuł"></label><button type="submit" class="button ghost compact">Szukaj</button></form><ul class="collector-works" data-work-results></ul></details></section>
<section><details class="collector-fold"${volume.note ? ' open' : ''}><summary><h4>Notatka${volume.note ? ' <small>jest</small>' : ''}</h4></summary><form class="collector-inline" data-volume-note><label class="field"><span class="sr-only">Notatka</span><input name="note" maxlength="500" value="${escapeHtml(volume.note ?? '')}"></label><button type="submit" class="button ghost compact">Zapisz</button></form></details></section>`;
}


/** Fewest offers with a price before „Podpowiedź ceny” says anything. */
export const PRICE_HINT_MIN = 5;

/**
 * „Podpowiedź ceny”: what the volume's books went for in every offer the app has seen (sold and
 * gone ones too, each once): the median, the lower quarter, and a „Kupuję do” suggestion = the lower
 * quarter rounded down to whole złoty. Nothing from fewer than PRICE_HINT_MIN prices. Pure (tested).
 */
export function priceHint(items) {
  const seen = new Map();
  for (const item of items ?? []) if (item.price != null && item.price > 0) seen.set(item.offerId, item.price);
  const prices = [...seen.values()].sort((a, b) => a - b);
  if (prices.length < PRICE_HINT_MIN) return null;
  const at = (share) => prices[Math.floor((prices.length - 1) * share)];
  const low = at(0.25);
  const buyable = (items ?? []).filter((item) => item.buyable && item.price != null).map((item) => item.price);
  return {
    count: prices.length,
    median: at(0.5),
    low,
    suggest: Math.max(100, Math.floor(low / 100) * 100),
    cheapestNow: buyable.length ? Math.min(...buyable) : null,
  };
}

/** The hint under „Na rynku” of a missing volume without its own price, with one click to set it. Pure (tested). */
export function priceHintMarkup(hint, escapeHtml) {
  if (!hint) return '';
  const now = hint.cheapestNow != null && hint.cheapestNow <= hint.suggest ? ' <b class="collector-saving">Teraz jest oferta w tej cenie.</b>' : '';
  return `<p class="collector-price-hint"><span>Zwykle <b>${escapeHtml(money(hint.median))}</b>; co czwarta oferta za <b>${escapeHtml(money(hint.low))}</b> lub mniej <small>(z ${hint.count} ofert, które widziała aplikacja)</small>.${now}</span><button type="button" class="button secondary compact" data-price-set="${hint.suggest}">Kupuję do ${escapeHtml(money(hint.suggest))}</button></p>`;
}

const AVAILABILITY = { available: 'dostępna', unconfirmed: 'dostępna?', reserved: 'zarezerwowana', sold: 'sprzedana', hidden: 'ukryta', not_seen: 'zniknęła', unknown: 'nieznana' };

/** Every offer of the volume's catalogue books, to check them and pick a cover. Pure (tested). */
export function offersMarkup(answer, escapeHtml, { covers = true } = {}) {
  const items = answer?.items ?? [];
  if (!items.length) return '<p class="inline-note">Żadna oferta nie jest podpięta do książek tego tomu.</p>';
  const buyable = items.filter((item) => item.buyable).length;
  const chosen = answer.coverOfferId
    ? '<p class="inline-note">Okładka tomu jest wybrana przez Ciebie. <button type="button" class="link-button" data-cover-reset>Przywróć automatyczną</button></p>'
    : '';
  return `<p class="inline-note">${items.length} ${plural(items.length, 'oferta', 'oferty', 'ofert')}, ${buyable} do kupienia. ${covers ? 'Sprawdź tom; zdjęcie może być okładką.' : 'Otwórz ogłoszenie, by sprawdzić tom.'}</p>${chosen}<ul class="collector-offers">${items
    .map(
      (item) =>
        `<li class="collector-offer-row${item.buyable ? '' : ' is-gone'}${item.cover ? ' is-cover' : ''}"><span class="collector-offer-thumb">${item.image ? `<img src="${escapeHtml(item.image)}" alt="" loading="lazy" decoding="async">` : ''}</span><span class="collector-offer-text"><a href="${escapeHtml(safeOfferHref(item.url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.title)}</a><small>${escapeHtml(item.source)} · ${item.price != null ? `<b>${escapeHtml(money(item.price))}</b>` : 'bez ceny'} · ${escapeHtml(AVAILABILITY[item.availability] || item.availability)}${CONDITION_TEXT[item.condition] ? ` · ${CONDITION_TEXT[item.condition]}` : ''}</small><small>${escapeHtml(item.edition)}${item.work !== item.edition ? ` · książka: ${escapeHtml(item.work)}` : ''}</small></span><span class="collector-offer-actions">${!covers ? '' : item.cover ? '<span class="collector-cover-mark">okładka ✓</span>' : item.image ? `<button type="button" class="link-button" data-cover-offer="${escapeHtml(item.offerId)}">Ustaw jako okładkę</button>` : ''}</span></li>`,
    )
    .join('')}</ul>`;
}

/** „Z etykiety, bez tomu”: label books no volume has, to assign or mark as not belonging. Pure (tested). */
export function unassignedMarkup(books, volumes, escapeHtml) {
  if (!books?.length) return '';
  const options = volumes.map((volume) => `<option value="${escapeHtml(volume.id)}">t. ${volume.number} ${escapeHtml(volume.title)}</option>`).join('');
  // A long list (a big label) starts folded, so the wall stays the main thing.
  return `<details class="collector-unassigned"${books.length <= 8 ? ' open' : ''}><summary><h3 class="collector-section">Z etykiety, bez tomu <small>${books.length} — przypisz do tomu albo oznacz, że nie należy</small></h3></summary><ul class="collector-unassigned-list">${books
    .map(
      (book) =>
        `<li class="collector-unassigned-row"><span class="collector-offer-thumb">${book.cover ? `<img src="${escapeHtml(book.cover)}" alt="" loading="lazy" decoding="async">` : ''}</span><span class="collector-offer-text"><b>${escapeHtml(book.title)}</b><small>etykieta „${escapeHtml(book.label)}”${book.cheapest ? ` · <a href="${escapeHtml(safeOfferHref(book.cheapest.url))}" target="_blank" rel="noopener noreferrer">od ${escapeHtml(money(book.cheapest.price))} (${escapeHtml(book.cheapest.source)})</a>` : ' · brak dostępnych ofert'}</small></span><span class="collector-unassigned-actions"><label class="field"><span class="sr-only">Przypisz do tomu: ${escapeHtml(book.title)}</span><select data-assign-work="${escapeHtml(book.workId)}"><option value="">Przypisz do tomu…</option>${options}</select></label><button type="button" class="link-button" data-work-offers="${escapeHtml(book.workId)}" aria-expanded="false">Oferty${book.liveOffers ? ` (${book.liveOffers})` : ''}</button><button type="button" class="link-button" data-ignore-work="${escapeHtml(book.workId)}">Nie należy</button></span><div class="collector-work-offers" data-work-offers-box="${escapeHtml(book.workId)}" hidden></div></li>`,
    )
    .join('')}</ul></details>`;
}

/** The missing volumes as text, to copy for a book fair. Pure (tested). */
export function missingText(detail) {
  const missing = detail.volumes.filter((volume) => volume.state === 'missing');
  if (!missing.length) return `${detail.name}: komplet.`;
  return `${detail.name} — brakuje ${missing.length} z ${detail.totals.volumes}:\n${missing
    .map((volume) => `- t. ${volume.number} ${volume.title}${volume.originalTitle ? ` (${volume.originalTitle})` : ''} — ${volume.cheapest ? `od ${money(volume.cheapest.price)} (${volume.cheapest.source})` : 'brak ofert'}`)
    .join('\n')}`;
}

const FILTER_KEY = 'bookflip.collectorFilter';
// „Okładki” or „Regał” in a collection: a per-browser convenience.
const WALL_KEY = 'bookflip.collectorWall';
const readWall = () => {
  try {
    return localStorage.getItem(WALL_KEY) === 'case' ? 'case' : 'covers';
  } catch {
    return 'covers';
  }
};
const readFilter = () => {
  try {
    const value = localStorage.getItem(FILTER_KEY);
    return FILTERS.some(([key]) => key === value) ? value : 'all';
  } catch {
    return 'all';
  }
};

export function installCollector({ $, json, toast, escapeHtml }) {
  const root = $('#collectorRoot');
  const drawer = $('#collectorDrawer');
  const drawerBody = $('#collectorDrawerBody');
  const send = (url, method, body) => json(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) });
  let state = { view: 'shelf', id: null, edit: false };
  /** The volume being edited in the builder: { id } or { id: null, section } for a new one. */
  let editing = null;
  let detail = null;
  let openVolume = null;
  let shelfCache = null;
  let filter = readFilter();
  let wallMode = readWall();
  let serial = 0;
  let fairCache = null;
  let fairPriority = false;
  let yearPicked = null;
  let yearCache = null;
  /** „Braki”: „now” = offers now, „fair” = the list for a book fair. */
  let gapsMode = 'now';
  let returnToGaps = null;
  let gapsCount = 0;
  let huntCache = null;
  let huntLimit = HUNT_PAGE;
  /** „Szukaj tomu” in a collection: kept while the collection is re-rendered. */
  let volumeQuery = '';

  /** Hides the tiles that do not match the typed name, then the empty groups; the state filter stays. */
  function applyVolumeSearch() {
    const walls = root.querySelector('.collector-walls');
    if (!walls || walls.classList.contains('is-edit')) return;
    // On the bookcase a spine that does not match is dimmed, never taken off the plank.
    if (walls.classList.contains('is-case')) {
      for (const spine of walls.querySelectorAll('.collector-spine')) spine.classList.toggle('is-search-dim', !volumeMatches(spine.dataset, volumeQuery));
      return;
    }
    const tiles = [...walls.querySelectorAll('.collector-tile')];
    for (const tile of tiles) tile.classList.toggle('is-search-hidden', !volumeMatches(tile.dataset, volumeQuery));
    for (const group of walls.querySelectorAll('.collector-group'))
      group.classList.toggle('is-search-hidden', Boolean(volumeQuery.trim()) && ![...group.querySelectorAll('.collector-tile')].some((tile) => tile.getClientRects().length));
    const note = walls.querySelector('.collector-search-empty');
    if (note) note.hidden = !volumeQuery.trim() || tiles.some((tile) => tile.getClientRects().length);
  }
  root.addEventListener('input', (event) => {
    if (!event.target.matches?.('[data-volume-search]')) return;
    volumeQuery = event.target.value;
    applyVolumeSearch();
  });
  root.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !event.target.matches?.('[data-volume-search]') || !event.target.value) return;
    event.target.value = '';
    volumeQuery = '';
    applyVolumeSearch();
  });

  /** Sets the HTML of „Braki — oferty teraz” and keeps open or folded what the owner left so. */
  function renderHunt() {
    const folds = [...root.querySelectorAll('.collector-hunt-section')].map((item) => item.open);
    root.innerHTML = tabsMarkup('gaps', gapsCount) + gapsSwitchMarkup('now') + huntMarkup(huntCache.hunt, huntCache.alertsOnlyMine, escapeHtml, { limit: huntLimit });
    root.querySelectorAll('.collector-hunt-section').forEach((item, index) => {
      if (folds.length === root.querySelectorAll('.collector-hunt-section').length && index in folds) item.open = folds[index];
    });
  }
  async function renderUpgrades(request) {
    const upgrades = await json('/api/collector/upgrades');
    if (request !== serial) return;
    root.innerHTML = tabsMarkup('gaps', gapsCount) + gapsSwitchMarkup('upgrade') + upgradesMarkup(upgrades, escapeHtml);
  }
  function renderFair() {
    root.innerHTML = tabsMarkup('gaps', gapsCount) + gapsSwitchMarkup('fair') + fairMarkup(fairCache, escapeHtml, { onlyPriority: fairPriority });
  }

  async function refresh() {
    const request = ++serial;
    try {
      if (state.view === 'series' && state.id) {
        const before = detail?.id === state.id ? detail.totals.complete : null;
        const next = await json(`/api/collector/series/${encodeURIComponent(state.id)}`);
        if (request !== serial) return;
        detail = next;
        root.innerHTML = collectionMarkup(detail, filter, escapeHtml, { edit: state.edit, query: volumeQuery, wall: wallMode });
        if (returnToGaps) root.querySelector('[data-collector-back]').textContent = '← Braki';
        applyVolumeSearch();
        // The moment a collection becomes complete.
        if (before === false && detail.totals.complete) root.querySelector('.collector-complete')?.classList.add('is-new');
        if (openVolume) renderDrawer(openVolume);
      } else if (state.view === 'gaps' && gapsMode === 'upgrade') {
        await renderUpgrades(request);
      } else if (state.view === 'gaps' && gapsMode === 'fair') {
        const fair = await json('/api/collector/fair');
        if (request !== serial) return;
        fairCache = fair;
        renderFair();
      } else if (state.view === 'gaps') {
        const [hunt, mine] = await Promise.all([json('/api/collector/hunt'), json('/api/my-series')]);
        if (request !== serial) return;
        gapsCount = hunt.summary.withOffer;
        huntCache = { hunt, alertsOnlyMine: mine.alertsOnlyMine };
        renderHunt();
      } else if (state.view === 'reading') {
        const [shelf, history, year] = await Promise.all([json('/api/collector'), json('/api/collector/history'), json(`/api/collector/reading-year${yearPicked ? `?year=${yearPicked}` : ''}`)]);
        if (request !== serial) return;
        shelfCache = shelf;
        yearCache = year;
        root.innerHTML = tabsMarkup('reading', gapsCount) + readingTabMarkup({ shelfReading: shelf.reading, history: history.reading, year }, escapeHtml);
      } else if (state.view === 'history') {
        const history = await json('/api/collector/history');
        if (request !== serial) return;
        root.innerHTML = tabsMarkup('history', gapsCount) + historyMarkup(history, escapeHtml);
      } else {
        const next = await json('/api/collector');
        if (request !== serial) return;
        shelfCache = next;
        gapsCount = next.collections.reduce((sum, item) => sum + Number(item.hunt ?? 0), 0);
        root.innerHTML = shelfMarkup(shelfCache, escapeHtml);
      }
    } catch (error) {
      if (request === serial) root.innerHTML = `<p class="inline-note">Nie udało się wczytać kolekcji: ${escapeHtml(error.message)}</p>`;
    }
  }

  // Print only the list: a copy at the top of <body>; the print rule hides every other child.
  function printFair() {
    const list = root.querySelector('.collector-fair-sheet');
    if (!list) return;
    const sheet = document.createElement('div');
    sheet.id = 'collectorPrintSheet';
    sheet.innerHTML = `<h1>Braki w kolekcjach</h1>${list.innerHTML}`;
    document.body.append(sheet);
    document.body.classList.add('printing-collector-fair');
    const done = () => {
      document.body.classList.remove('printing-collector-fair');
      sheet.remove();
    };
    globalThis.addEventListener('afterprint', done, { once: true });
    globalThis.print();
  }
  root.addEventListener('change', (event) => {
    if (!event.target.matches?.('[data-fair-priority]')) return;
    fairPriority = event.target.checked;
    if (fairCache) renderFair();
  });

  function renderDrawer(volumeId) {
    const volume = detail?.volumes.find((item) => item.id === volumeId);
    if (!volume) return closeDrawer();
    openVolume = volumeId;
    drawerBody.innerHTML = drawerMarkup(volume, escapeHtml, neighboursOf(detail, volumeId));
    drawer.scrollTop = 0;
    void loadUpgradeWish(volume);
    if (!drawer.open) drawer.showModal();
    void loadOffers(volumeId);
  }
  // „Szukam lepszego egzemplarza” under the owner's copies (only for a volume they have).
  async function loadUpgradeWish(volume) {
    if (volume.state !== 'owned') return;
    try {
      const wishes = await json('/api/collector/upgrade-wishes');
      const copies = drawerBody.querySelector('[data-copy-add]')?.closest('details');
      if (openVolume !== volume.id || !copies || drawerBody.querySelector('[data-upgrade-wish]')) return;
      copies.insertAdjacentHTML('beforebegin', upgradeWishMarkup(volume, wishes[volume.id], escapeHtml));
    } catch {
      // Without the wish the drawer still works.
    }
  }
  async function loadOffers(volumeId) {
    const box = drawerBody.querySelector('[data-volume-offers]');
    try {
      const answer = await json(`/api/collector/volumes/${encodeURIComponent(volumeId)}/offers`);
      if (openVolume === volumeId && box.isConnected) box.innerHTML = offersMarkup(answer, escapeHtml);
      const hint = drawerBody.querySelector('[data-price-hint]');
      if (openVolume === volumeId && hint) hint.innerHTML = priceHintMarkup(priceHint(answer.items), escapeHtml);
    } catch (error) {
      if (box.isConnected) box.innerHTML = `<p class="inline-note">Nie udało się wczytać ofert: ${escapeHtml(error.message)}</p>`;
    }
  }
  function openEditor(target) {
    if (!detail) return;
    editing = target;
    openVolume = null;
    const volume = target.id ? detail.volumes.find((item) => item.id === target.id) : null;
    const number = detail.volumes.reduce((max, item) => Math.max(max, item.number), 0) + 1;
    drawerBody.innerHTML = volumeFormMarkup(volume, { sections: detail.sections ?? [], section: target.section ?? null, number }, escapeHtml);
    if (!drawer.open) drawer.showModal();
    drawerBody.querySelector('input[name="title"]')?.focus();
  }
  function closeDrawer() {
    openVolume = null;
    editing = null;
    if (drawer.open) drawer.close();
  }
  // ← and → browse the volumes of the collection while the drawer is open (not while typing).
  drawer.addEventListener('keydown', (event) => {
    if (!openVolume || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
    // Alt+← is the browser's back; a held key would load the offers of every volume on the way.
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.repeat) return;
    if (event.target.closest?.('input, select, textarea, [contenteditable]')) return;
    const step = drawerBody.querySelector(`[data-step-dir="${event.key === 'ArrowLeft' ? 'prev' : 'next'}"]`);
    if (!step) return;
    event.preventDefault();
    renderDrawer(step.dataset.volumeOpen);
    (drawerBody.querySelector(`[data-step-dir="${event.key === 'ArrowLeft' ? 'prev' : 'next'}"]`) ?? drawerBody.querySelector('[data-step-dir]'))?.focus();
  });
  drawer.addEventListener('close', () => {
    openVolume = null;
    editing = null;
  });

  const readingUrl = (volumeId) => `/api/collector/volumes/${encodeURIComponent(volumeId)}/reading`;
  /** What to say when a volume is marked read: the moment the whole collection is read is celebrated. */
  function finishToast(volumeId) {
    const volume = detail?.volumes.find((item) => item.id === volumeId);
    if (!volume || !detail.reading || volume.skipped || volume.reading?.status === 'read') return volume ? `Przeczytane: t. ${volume.number}.` : 'Zapisano: przeczytane.';
    const base = detail.reading.base + (volume.state === 'owned' ? 0 : 1);
    if (base >= 2 && detail.reading.read + 1 >= base) return `Przeczytana cała kolekcja „${detail.name}” — ${base} z ${base}!`;
    return `Przeczytane: t. ${volume.number}.`;
  }

  async function act(work, done) {
    try {
      await work();
      if (done) toast(done);
      await refresh();
    } catch (error) {
      toast('Nie udało się: ' + error.message);
    }
  }

  root.addEventListener('click', async (event) => {
    const target = event.target.closest?.('button');
    if (!target || !root.contains(target)) return;
    if (target.dataset.collectorOpen) {
      returnToGaps = null;
      if (state.id !== target.dataset.collectorOpen) volumeQuery = '';
      state = { view: 'series', id: target.dataset.collectorOpen, edit: false };
      detail = null;
      root.innerHTML = '<p class="inline-note">Wczytywanie…</p>';
      await refresh();
      root.scrollIntoView({ block: 'start' });
      return;
    }
    if (target.dataset.wallMode) {
      wallMode = target.dataset.wallMode === 'case' ? 'case' : 'covers';
      try {
        localStorage.setItem(WALL_KEY, wallMode);
      } catch {}
      return refresh();
    }
    if (target.dataset.stepArrived)
      return act(() => send(`/api/collector/copies/${encodeURIComponent(target.dataset.stepArrived)}`, 'PUT', { status: 'owned' }), `t. ${target.dataset.number} na półce.`);
    if (target.dataset.collectorTab) {
      returnToGaps = null;
      // „hunt” and „fair” are the old names of the two halves of „Braki”; links to them still work.
      const tab = target.dataset.collectorTab;
      if (tab === 'hunt' || tab === 'fair') gapsMode = tab === 'fair' ? 'fair' : 'now';
      state = { view: tab === 'hunt' || tab === 'fair' ? 'gaps' : tab, id: null, edit: false };
      await refresh();
      return;
    }
    if ('digestSeen' in target.dataset) {
      target.disabled = true;
      try {
        await send('/api/collector/digest/seen', 'PUT');
        root.querySelector('.collector-digest')?.remove();
        toast('Przejrzane. Następne zmiany pokażą się tutaj.');
      } catch (error) {
        target.disabled = false;
        toast(`Nie udało się: ${error.message}`);
      }
      return;
    }
    if (target.dataset.gapsMode) {
      gapsMode = ['fair', 'upgrade'].includes(target.dataset.gapsMode) ? target.dataset.gapsMode : 'now';
      await refresh();
      return;
    }
    if ('huntMore' in target.dataset && huntCache) {
      huntLimit += HUNT_PAGE;
      renderHunt();
      return;
    }
    if ('fairPrint' in target.dataset) return printFair();
    if ('fairCopy' in target.dataset && fairCache) {
      try {
        await navigator.clipboard.writeText(fairText(fairCache, { onlyPriority: fairPriority }));
        toast('Skopiowano listę braków.');
      } catch {
        toast('Nie udało się skopiować: przeglądarka nie dała dostępu do schowka.');
      }
      return;
    }
    if (target.dataset.yearPoster !== undefined && yearCache) {
      target.disabled = true;
      try {
        const how = await saveYearPoster(yearCache);
        toast(how === 'shared' ? 'Plakat roku udostępniony.' : 'Plakat roku zapisany w pobranych.');
      } catch (error) {
        if (error?.name !== 'AbortError') toast('Nie udało się zrobić plakatu: ' + error.message);
      } finally {
        target.disabled = false;
      }
      return;
    }
    if (target.dataset.yearPick) {
      yearPicked = target.dataset.yearPick;
      return refresh();
    }
    if (target.dataset.readStart)
      return act(() => send(readingUrl(target.dataset.readStart), 'PUT', { status: 'reading' }), 'Zaczynasz czytać.');
    if (target.dataset.readFinish)
      return act(() => send(readingUrl(target.dataset.readFinish), 'PUT', { status: 'read' }), finishToast(target.dataset.readFinish));
    if (target.dataset.readOpen) {
      const collection = target.dataset.collection;
      if (!collection || (state.view === 'series' && state.id === collection)) return renderDrawer(target.dataset.readOpen);
      state = { view: 'series', id: collection, edit: false };
      detail = null;
      openVolume = target.dataset.readOpen;
      await refresh();
      return;
    }
    if (target.dataset.huntOrdered)
      // One book can be a volume of two collections: each of them gets the copy on its way, in one
      // request that skips a volume already having a copy (a second click adds nothing).
      return act(() => send('/api/collector/ordered', 'POST', { volumeIds: target.dataset.huntOrdered.split(',') }), 'Zapisano: w drodze.');
    if (target.dataset.huntOpen) {
      returnToGaps = state.view === 'gaps' ? { scroll: window.scrollY, volume: target.dataset.volume, folds: [...root.querySelectorAll('.collector-hunt-section')].map(section => section.open) } : null;
      state = { view: 'series', id: target.dataset.huntOpen, edit: false };
      detail = null;
      openVolume = target.dataset.volume;
      await refresh();
      return;
    }
    if (target.dataset.collectorEdit !== undefined) {
      state = { ...state, edit: !state.edit };
      await refresh();
      return;
    }
    if (target.dataset.volumeAdd !== undefined && detail) return openEditor({ id: null, section: target.dataset.volumeAdd || null });
    if (target.dataset.volumeEdit) return openEditor({ id: target.dataset.volumeEdit });
    if (target.dataset.sectionMove && detail)
      return act(() => send(`/api/collector/series/${encodeURIComponent(detail.id)}/sections`, 'POST', { action: 'move', name: target.dataset.sectionMove, direction: target.dataset.direction }));
    if (target.dataset.sectionDelete && detail) {
      const ok = await confirmDialog(`Podseria „${target.dataset.sectionDelete}” zniknie, a jej tomy zostaną w kolekcji bez podserii.`, { title: 'Usunąć podserię?', confirmLabel: 'Usuń podserię', danger: true });
      if (!ok) return;
      return act(() => send(`/api/collector/series/${encodeURIComponent(detail.id)}/sections`, 'POST', { action: 'delete', name: target.dataset.sectionDelete }), 'Usunięto podserię.');
    }
    if (target.dataset.collectorBack !== undefined) {
      const previous = returnToGaps;
      returnToGaps = null;
      state = { view: previous ? 'gaps' : 'shelf', id: null, edit: false };
      await refresh();
      if (previous && state.view === 'gaps') {
        root.querySelectorAll('.collector-hunt-section').forEach((section, index) => {
          if (index in previous.folds) section.open = previous.folds[index];
        });
        root.querySelector('[data-hunt-open][data-volume="' + CSS.escape(previous.volume) + '"]')?.focus({ preventScroll: true });
        window.scrollTo(0, previous.scroll);
      }
      return;
    }
    if (target.dataset.collectorNew !== undefined) {
      const box = document.createElement('div');
      box.className = 'collector-new-box';
      const labels = await json('/api/collector/labels').catch(() => ({ items: [] }));
      box.innerHTML = newCollectionMarkup(shelfCache?.presets ?? [], escapeHtml, labels.items);
      target.replaceWith(box);
      box.querySelector('select')?.focus();
      return;
    }
    if (target.dataset.collectorFromLabel) {
      target.disabled = true;
      try {
        const made = await send('/api/collector/from-label', 'POST', { label: target.dataset.collectorFromLabel });
        toast(`Utworzono „${made.name}”: ${made.volumes} tomów z ${made.books} książek etykiety. Kolejność i podserie ułożysz w „Edytuj kolekcję”.`);
        state = { view: 'series', id: made.id, edit: false };
        await refresh();
      } catch (error) {
        target.disabled = false;
        toast(error.message === 'COLLECTION_EXISTS' ? 'Kolekcja o tej nazwie już jest.' : 'Nie utworzono: ' + error.message);
      }
      return;
    }
    if (target.dataset.collectorCancel !== undefined) return refresh();
    if (target.dataset.collectorFilter) {
      filter = target.dataset.collectorFilter;
      root.querySelector('.collector-walls')?.setAttribute('data-filter', filter);
      for (const button of root.querySelectorAll('[data-collector-filter]')) button.setAttribute('aria-pressed', String(button === target));
      applyVolumeSearch();
      try {
        localStorage.setItem(FILTER_KEY, filter);
      } catch {}
      return;
    }
    if (target.dataset.volumeOpen) return renderDrawer(target.dataset.volumeOpen);
    if (target.dataset.workOffers) {
      const box = root.querySelector(`[data-work-offers-box="${CSS.escape(target.dataset.workOffers)}"]`);
      if (!box) return;
      const open = box.hidden;
      box.hidden = !open;
      target.setAttribute('aria-expanded', String(open));
      if (open && !box.dataset.loaded) {
        box.innerHTML = '<p class="inline-note">Wczytywanie ofert…</p>';
        try {
          const answer = await json(`/api/collector/works/${encodeURIComponent(target.dataset.workOffers)}/offers`);
          box.innerHTML = offersMarkup(answer, escapeHtml, { covers: false });
          box.dataset.loaded = '1';
        } catch (error) {
          box.innerHTML = `<p class="inline-note">Nie udało się wczytać ofert: ${escapeHtml(error.message)}</p>`;
        }
      }
      return;
    }
    if (target.dataset.ignoreWork && detail)
      return act(() => send(`/api/collector/series/${encodeURIComponent(detail.id)}/ignore`, 'POST', { workId: target.dataset.ignoreWork }), 'Oznaczono: nie należy do tej kolekcji.');
    if (target.dataset.readPoster !== undefined) {
      target.disabled = true;
      try {
        const id = target.dataset.collection || detail?.id;
        const source = detail?.id === id ? detail : await json(`/api/collector/series/${encodeURIComponent(id)}`);
        const how = await saveReadPoster(source, { section: target.dataset.section || null, firstOn: target.dataset.first || null, lastOn: target.dataset.last || null });
        toast(how === 'shared' ? 'Plakat udostępniony.' : 'Plakat zapisany w pobranych.');
      } catch (error) {
        if (error?.name !== 'AbortError') toast('Nie udało się zrobić plakatu: ' + error.message);
      } finally {
        target.disabled = false;
      }
      return;
    }
    if (target.dataset.collectorPoster !== undefined && detail) {
      target.disabled = true;
      try {
        const how = await savePoster(detail);
        toast(how === 'shared' ? 'Plakat udostępniony.' : 'Plakat zapisany w pobranych.');
      } catch (error) {
        if (error?.name !== 'AbortError') toast('Nie udało się zrobić plakatu: ' + error.message);
      } finally {
        target.disabled = false;
      }
      return;
    }
    if (target.dataset.collectorCopy !== undefined && detail) {
      const text = missingText(detail);
      try {
        await navigator.clipboard.writeText(text);
        toast('Skopiowano listę braków.');
      } catch {
        window.prompt('Skopiuj listę braków:', text);
      }
      return;
    }
    if (target.dataset.collectorMatch !== undefined && detail) {
      return act(async () => {
        const result = await send(`/api/collector/series/${encodeURIComponent(detail.id)}/match`, 'POST');
        toast(`Dopasowano: ${result.matched} z ${detail.volumes.length} tomów ma książkę w katalogu.`);
      });
    }
    if (target.dataset.collectorDelete !== undefined && detail) {
      const ok = await confirmDialog(`Kolekcja „${detail.name}” zniknie razem z zapisanymi egzemplarzami (${detail.totals.copies}). Książek w katalogu to nie dotyczy.`, { title: 'Usunąć kolekcję?', confirmLabel: 'Usuń', danger: true });
      if (!ok) return;
      return act(async () => {
        await json(`/api/collector/series/${encodeURIComponent(detail.id)}`, { method: 'DELETE' });
        state = { view: 'shelf', id: null };
      }, 'Usunięto kolekcję.');
    }
  });

  root.addEventListener('change', async (event) => {
    const alerts = event.target.closest?.('[data-collector-alerts]');
    if (alerts) {
      try {
        await send('/api/my-series', 'PUT', { alertsOnlyMine: alerts.checked });
        toast(alerts.checked ? 'Powiadomienia: tylko okazje na braki z kolekcji.' : 'Powiadomienia: wszystkie okazje.');
      } catch (error) {
        alerts.checked = !alerts.checked;
        toast('Nie udało się zapisać: ' + error.message);
      }
      return;
    }
    const pick = event.target.closest?.('[data-assign-work]');
    if (!pick || !pick.value) return;
    const volume = detail?.volumes.find((item) => item.id === pick.value);
    await act(() => send(`/api/collector/volumes/${encodeURIComponent(pick.value)}/link`, 'POST', { workId: pick.dataset.assignWork }), volume ? `Przypięto do t. ${volume.number}.` : 'Przypięto.');
  });

  root.addEventListener('submit', async (event) => {
    const builder = event.target.closest?.('[data-collection-rename], [data-section-add], [data-section-rename]');
    if (builder && detail) {
      event.preventDefault();
      const data = new FormData(builder);
      const base = `/api/collector/series/${encodeURIComponent(detail.id)}`;
      if (builder.matches('[data-collection-rename]'))
        return act(() => send(base, 'PUT', { name: data.get('name'), description: data.get('description'), universes: String(data.get('universes') || '') }), 'Zapisano. Tomy dopasowane do katalogu na nowo.');
      if (builder.matches('[data-section-add]'))
        return act(() => send(`${base}/sections`, 'POST', { action: 'add', name: data.get('name') }), `Dodano podserię „${data.get('name')}”.`);
      return act(() => send(`${base}/sections`, 'POST', { action: 'rename', name: builder.dataset.sectionRename, to: data.get('to') }), 'Zmieniono nazwę podserii.');
    }
    const budgetForm = event.target.closest?.('[data-budget-form]');
    if (budgetForm) {
      event.preventDefault();
      const raw = String(new FormData(budgetForm).get('monthly') ?? '').trim();
      const monthly = raw === '' ? null : Math.round(Number(raw.replace(',', '.')) * 100);
      if (monthly != null && !(monthly >= 0)) return toast('Wpisz kwotę w złotych.');
      return act(() => send('/api/collector/budget', 'PUT', { monthly }), monthly ? `Budżet: ${money(monthly)} na miesiąc.` : 'Wyłączono budżet.');
    }
    const goalForm = event.target.closest?.('[data-goal-form]');
    if (goalForm) {
      event.preventDefault();
      const target = String(new FormData(goalForm).get('target') || '').trim();
      return act(() => send('/api/collector/reading-goal', 'PUT', { year: goalForm.dataset.year, target: target === '' ? null : Number(target) }), target === '' ? 'Usunięto cel.' : `Cel na ${goalForm.dataset.year}: ${target} ${plural(Number(target), 'tom', 'tomy', 'tomów')}.`);
    }
    const form = event.target.closest?.('[data-collector-create]');
    if (!form) return;
    event.preventDefault();
    const data = new FormData(form);
    const body = { presetId: data.get('presetId') || undefined, name: String(data.get('name') || '').trim() || undefined, text: String(data.get('text') || '') };
    try {
      const made = await send('/api/collector', 'POST', body);
      toast(made.volumes ? `Utworzono „${made.name}”: ${made.volumes} tomów, ${made.matched} z książką w katalogu.` : `Utworzono „${made.name}”. Dodaj podserie i tomy.`);
      // An empty collection opens in the builder.
      state = { view: 'series', id: made.id, edit: !made.volumes };
      await refresh();
    } catch (error) {
      toast(error.message === 'COLLECTION_EXISTS' ? 'Kolekcja o tej nazwie już jest.' : error.message === 'NO_VOLUMES' ? 'Wybierz gotową listę albo wklej tomy.' : 'Nie utworzono: ' + error.message);
    }
  });

  drawer.addEventListener('click', async (event) => {
    const target = event.target.closest?.('button');
    if (target && editing) {
      if (target.dataset.drawerClose !== undefined) return closeDrawer();
      if (target.dataset.volumeDelete !== undefined && editing.id) {
        const volume = detail?.volumes.find((item) => item.id === editing.id);
        const copies = volume?.copies.length ?? 0;
        const ok = await confirmDialog(`Tom ${volume?.number} „${volume?.title}” zniknie z kolekcji${copies ? ` razem z zapisanymi egzemplarzami (${copies})` : ''}.`, { title: 'Usunąć tom?', confirmLabel: 'Usuń tom', danger: true });
        if (!ok) return;
        const id = editing.id;
        closeDrawer();
        return act(() => json(`/api/collector/volumes/${encodeURIComponent(id)}`, { method: 'DELETE' }), 'Usunięto tom.');
      }
      return;
    }
    if (!target || !openVolume) return;
    const volume = detail?.volumes.find((item) => item.id === openVolume);
    if (!volume) return;
    if (target.dataset.drawerClose !== undefined) return closeDrawer();
    if (target.dataset.volumeOpen) return renderDrawer(target.dataset.volumeOpen);
    if (target.dataset.priceSet) {
      const grosze = Number(target.dataset.priceSet);
      return act(() => send(`/api/collector/volumes/${encodeURIComponent(volume.id)}`, 'PUT', { maxPrice: grosze }), `Kupujesz do ${money(grosze)}.`);
    }
    if (target.dataset.quick) {
      const status = target.dataset.quick;
      if (volume.state === status || (status === 'missing' && !volume.copies.length)) return;
      if (status === 'missing') {
        const ok = await confirmDialog(`Egzemplarze tego tomu (${volume.copies.length}) zostaną usunięte razem ze zdjęciami, a tom wróci do braków.`, { title: 'Oznaczyć jako brak?', confirmLabel: 'Usuń egzemplarze', danger: true });
        if (!ok) return;
        return act(async () => {
          for (const copy of volume.copies) await json(`/api/collector/copies/${encodeURIComponent(copy.id)}`, { method: 'DELETE' });
        }, `t. ${volume.number}: brak.`);
      }
      // A copy that was on its way arrives instead of a second one being added.
      const arriving = status === 'owned' ? volume.copies.find((copy) => copy.status === 'ordered') : null;
      if (arriving) return act(() => send(`/api/collector/copies/${encodeURIComponent(arriving.id)}`, 'PUT', { status: 'owned' }), `t. ${volume.number} na półce.`);
      return act(() => send(`/api/collector/volumes/${encodeURIComponent(volume.id)}/copies`, 'POST', { status }), status === 'owned' ? `t. ${volume.number} na półce.` : `t. ${volume.number}: w drodze.`);
    }
    if (target.dataset.readStatus) {
      const next = target.dataset.readStatus;
      const now = volume.reading?.status ?? 'unread';
      if (next === now) return;
      if (next === 'unread' && (volume.reading?.note || volume.reading?.rating)) {
        const ok = await confirmDialog('Ocena i notatka z lektury tego tomu zostaną usunięte.', { title: 'Oznaczyć jako nieprzeczytany?', confirmLabel: 'Oznacz', danger: true });
        if (!ok) return;
      }
      const done = next === 'read' ? finishToast(volume.id) : next === 'reading' ? `Czytasz: t. ${volume.number}.` : `t. ${volume.number}: nieprzeczytany.`;
      return act(() => send(readingUrl(volume.id), 'PUT', { status: next }), done);
    }
    if (target.dataset.rating !== undefined) {
      const stars = Number(target.dataset.rating);
      const next = stars && stars !== volume.reading?.rating ? stars : null;
      return act(() => send(readingUrl(volume.id), 'PUT', { rating: next }), next ? `Ocena: ${next} z 5.` : 'Usunięto ocenę.');
    }
    if (target.dataset.volumeToggle) {
      const key = target.dataset.volumeToggle;
      return act(() => send(`/api/collector/volumes/${encodeURIComponent(volume.id)}`, 'PUT', { [key]: !volume[key] }));
    }
    if (target.dataset.copyArrived) return act(() => send(`/api/collector/copies/${encodeURIComponent(target.dataset.copyArrived)}`, 'PUT', { status: 'owned' }), 'Dotarła — na półce.');
    if (target.dataset.copyPhotoDelete) return act(() => send(`/api/collector/copies/${encodeURIComponent(target.dataset.copyPhotoDelete)}/photo`, 'DELETE'), 'Usunięto zdjęcie.');
    if (target.dataset.copyDelete) {
      if (!confirm('Usunąć ten egzemplarz? Tego nie można cofnąć.')) return;
      return act(() => json(`/api/collector/copies/${encodeURIComponent(target.dataset.copyDelete)}`, { method: 'DELETE' }), 'Usunięto egzemplarz.');
    }
    if (target.dataset.coverOffer) return act(() => send(`/api/collector/volumes/${encodeURIComponent(volume.id)}`, 'PUT', { coverOfferId: target.dataset.coverOffer }), 'Ustawiono okładkę tomu.');
    if (target.dataset.coverReset !== undefined) return act(() => send(`/api/collector/volumes/${encodeURIComponent(volume.id)}`, 'PUT', { coverOfferId: null }), 'Przywrócono automatyczną okładkę.');
    if (target.dataset.workExclude) return act(() => send(`/api/collector/volumes/${encodeURIComponent(volume.id)}/link`, 'POST', { workId: target.dataset.workExclude, exclude: true }), 'Odpięto. Dopasowanie już jej tu nie przypnie.');
    if (target.dataset.workLink) return act(() => send(`/api/collector/volumes/${encodeURIComponent(volume.id)}/link`, 'POST', { workId: target.dataset.workLink }), 'Przypięto do tomu.');
  });

  // „Dodaj zdjęcie”: the photo is made smaller here (JPEG, at most 1600 px) and sent as a data URL.
  drawer.addEventListener('change', async (event) => {
    const input = event.target.closest?.('[data-copy-photo]');
    const file = input?.files?.[0];
    if (!file) return;
    try {
      const photo = await shrinkPhoto(file);
      await act(() => send(`/api/collector/copies/${encodeURIComponent(input.dataset.copyPhoto)}/photo`, 'PUT', photo), 'Zapisano zdjęcie egzemplarza.');
    } catch (error) {
      toast('Nie zapisano zdjęcia: ' + error.message);
    }
  });
  drawer.addEventListener('change', async (event) => {
    const select = event.target.closest?.('[data-upgrade-wish]');
    if (!select) return;
    try {
      await send(`/api/collector/volumes/${encodeURIComponent(select.dataset.upgradeWish)}/upgrade`, 'PUT', { condition: select.value || null });
      toast(select.value ? 'Szukasz lepszego egzemplarza: zobaczysz go w Brakach → Lepszy egzemplarz.' : 'Nie szukasz już lepszego egzemplarza.');
    } catch (error) {
      toast('Nie zapisano: ' + error.message);
    }
  });
  drawer.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.target;
    if (form.matches('[data-volume-form]') && detail) {
      const data = new FormData(form);
      const body = {
        number: Number(data.get('number')),
        title: data.get('title'),
        aliases: String(data.get('aliases') || ''),
        originalTitle: data.get('originalTitle'),
        isbns: String(data.get('isbns') || ''),
        section: data.get('section') || null,
      };
      const id = form.dataset.volumeForm;
      try {
        if (id) await send(`/api/collector/volumes/${encodeURIComponent(id)}/data`, 'PUT', body);
        else await send(`/api/collector/series/${encodeURIComponent(detail.id)}/volumes`, 'POST', body);
        toast(id ? 'Zapisano tom.' : `Dodano t. ${body.number} „${body.title}”.`);
        closeDrawer();
        await refresh();
      } catch (error) {
        toast(
          { NUMBER_TAKEN: 'Ten numer ma już inny tom.', INVALID_ISBN: 'Któryś ISBN jest niepoprawny.', INVALID_TITLE: 'Podaj tytuł.' }[error.message] ||
            'Nie zapisano: ' + error.message,
        );
      }
      return;
    }
    const volume = detail?.volumes.find((item) => item.id === openVolume);
    if (!volume) return;
    if (form.matches('[data-volume-max]')) {
      const raw = form.querySelector('input').value;
      const grosze = raw === '' ? null : zlotyToGrosze(raw);
      if (raw !== '' && !grosze) return toast('Podaj cenę w złotych.');
      return act(() => send(`/api/collector/volumes/${encodeURIComponent(volume.id)}`, 'PUT', { maxPrice: grosze }), grosze ? `Kupujesz do ${money(grosze)}.` : 'Usunięto cenę.');
    }
    if (form.matches('[data-reading-form]')) {
      const data = new FormData(form);
      const day = String(data.get('date') || '') || null;
      const body = { [volume.reading?.status === 'read' ? 'finishedOn' : 'startedOn']: day, note: String(data.get('note') || '') };
      return act(() => send(readingUrl(volume.id), 'PUT', body), 'Zapisano notatkę z lektury.');
    }
    if (form.matches('[data-volume-note]')) return act(() => send(`/api/collector/volumes/${encodeURIComponent(volume.id)}`, 'PUT', { note: form.querySelector('input').value }), 'Zapisano notatkę.');
    if (form.matches('[data-copy-add]')) {
      const data = new FormData(form);
      const price = String(data.get('price') || '');
      return act(
        () =>
          send(`/api/collector/volumes/${encodeURIComponent(volume.id)}/copies`, 'POST', {
            status: data.get('status'),
            condition: data.get('condition') || null,
            pricePaid: price === '' ? null : zlotyToGrosze(price),
            acquiredOn: data.get('date') || null,
            source: data.get('source') || null,
            note: data.get('note') || null,
          }),
        'Dodano egzemplarz.',
      );
    }
    if (form.matches('[data-work-search]')) {
      const q = form.querySelector('input').value.trim();
      const list = drawerBody.querySelector('[data-work-results]');
      try {
        const found = await json(`/api/collector/works?q=${encodeURIComponent(q)}`);
        list.innerHTML = found.items.length
          ? found.items.map((work) => `<li><span>${escapeHtml(work.title)}</span><button type="button" class="link-button" data-work-link="${escapeHtml(work.workId)}">Przypnij</button></li>`).join('')
          : '<li class="inline-note">Nic nie znaleziono.</li>';
      } catch (error) {
        toast('Nie udało się wyszukać: ' + error.message);
      }
    }
  });

  return { refresh };
}
