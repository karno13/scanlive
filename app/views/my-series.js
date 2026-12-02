// „Moje serie”: the home of the „Moja kolekcja” mode (core/app-mode.js), a collector's view. The owner picks
// labels as „my series” (my-series.mjs) and marks what they have of each book (collection.mjs: mam,
// w drodze, pomiń; nothing = brakuje). For each series: the progress, the cost of finishing it from
// the cheapest offers, the gaps in the volume numbers, a missing list to copy, and the books in the
// owner's order with the cheapest buyable Polish offer of the missing ones (label-market.mjs).
import { booksWord, offerMarkup } from './label-collections.js';
import { plural } from '../core/valuation.js';
import { money, moneyFromZloty, safeOfferHref, zlotyToGrosze } from '../core/formatters.js';
import { confirmDialog } from '../core/dialogs.js';

/** "3 godz. temu" / "2 dni temu" from an ISO time. Pure (tested). */
export function agoText(iso, now = Date.now()) {
  const hours = Math.max(0, Math.floor((now - Date.parse(iso)) / 3_600_000));
  if (hours < 1) return 'przed chwilą';
  if (hours < 24) return `${hours} godz. temu`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'wczoraj' : `${days} dni temu`;
}

/** „Nowe w moich seriach”: offers of missing books first seen in the last days, newest first. Pure (tested). */
export function recentMarkup(recent, escapeHtml, { now = Date.now() } = {}) {
  if (!recent?.length) return '<section class="panel my-series-recent"><h3>Nowe w moich seriach</h3><p class="inline-note">W ostatnich 7 dniach nie pojawiła się żadna oferta brakującej książki z Twoich serii.</p></section>';
  return `<section class="panel my-series-recent"><h3>Nowe w moich seriach <small>${recent.length} z 7 dni, tylko brakujące</small></h3><ul class="label-market-list">${recent
    .map(
      (item) =>
        `<li class="label-market-row"><span class="label-market-book">${escapeHtml(item.title)} <small>${escapeHtml(item.label || '')}</small></span><span class="label-market-offer"><a href="${escapeHtml(safeOfferHref(item.url))}" target="_blank" rel="noopener noreferrer"><strong>${escapeHtml(money(item.price))}</strong></a> <small>${escapeHtml(item.source)}, ${escapeHtml(agoText(item.firstSeenAt, now))}</small></span></li>`,
    )
    .join('')}</ul></section>`;
}

/** „Kup kilka naraz”: sellers with several missing books now, one parcel. Pure (tested). */
export function sellersMarkup(sellers, escapeHtml) {
  if (!sellers?.length) return '';
  const name = (seller) => seller.sellerName || `sprzedawca ${seller.sellerId}`;
  return `<section class="panel my-series-sellers"><h3>Kup kilka naraz <small>sprzedawcy z co najmniej 2 brakującymi</small></h3>${sellers
    .map(
      (seller) =>
        `<details class="my-series-seller"><summary><b>${escapeHtml(seller.source)} · ${escapeHtml(name(seller))}</b> — ${seller.books.length} ${plural(seller.books.length, 'brakująca', 'brakujące', 'brakujących')}, razem ${escapeHtml(money(seller.total))}</summary><ul class="label-market-list">${seller.books
          .map(
            (book) =>
              `<li class="label-market-row"><span class="label-market-book">${escapeHtml(book.title)}</span><span class="label-market-offer"><a href="${escapeHtml(safeOfferHref(book.url))}" target="_blank" rel="noopener noreferrer"><strong>${escapeHtml(money(book.price))}</strong></a></span></li>`,
          )
          .join('')}</ul></details>`,
    )
    .join('')}<p class="inline-note">Ceny bez przesyłki; jedna paczka od sprzedawcy zwykle kosztuje mniej niż kilka osobnych.</p></section>`;
}

/** The checkbox list that picks „my series”. Pure (tested). */
export function chooserMarkup(labels, escapeHtml) {
  if (!labels.length)
    return '<p class="inline-note">Nie ma jeszcze etykiet. Utwórz je w trybie Cały rynek: Książki → Etykiety, dodaj do nich książki i wróć tutaj.</p>';
  return `<form class="my-series-chooser" data-my-series-form><fieldset><legend>Które etykiety są Twoimi seriami?</legend><div class="my-series-options">${labels
    .map(
      (item) =>
        `<label class="check-row"><input type="checkbox" name="label" value="${escapeHtml(item.label)}"${item.chosen ? ' checked' : ''}> <span>${escapeHtml(item.label)} <small>${item.works} ${booksWord(item.works)}</small></span></label>`,
    )
    .join('')}</div></fieldset><button type="submit" class="button primary compact">Zapisz wybór</button></form>`;
}

/** The summary line above the series: the whole collection at a glance. Pure (tested). */
export function summaryMarkup(summary) {
  const chip = (value, label) => `<span class="my-series-chip"><b>${value}</b> ${label}</span>`;
  const have = (summary.owned ?? 0) + (summary.ordered ?? 0);
  const total = have + (summary.missing ?? 0);
  return `<div class="my-series-summary">${chip(summary.series, plural(summary.series, 'seria', 'serie', 'serii'))}${chip(`${have} z ${total}`, `w kolekcji (${summary.percent ?? 0}%)`)}${summary.ordered ? chip(summary.ordered, 'w drodze') : ''}${chip(summary.missing ?? 0, 'brakuje')}${summary.priority ? chip(`★ ${summary.priority}`, 'najbardziej chcesz') : ''}${summary.finishCost ? chip(money(summary.finishCost), 'dokończenie (najtańsze oferty)') : ''}${chip(summary.belowWorth ?? 0, 'brakujących poniżej wyceny')}</div>`;
}

/** How the sniper and the alerts follow „my series”. Pure (tested). */
export function watchMarkup(watch, alertsOnlyMine, chosen) {
  if (!chosen) return '';
  const sniper = !watch?.phrases
    ? 'Snajper nie ma brakujących tytułów z Twoich serii.'
    : watch.sniper
      ? `Snajper pilnuje ${watch.phrases} ${plural(watch.phrases, 'brakującego tytułu', 'brakujących tytułów', 'brakujących tytułów')} z Twoich serii, po ${watch.slots} w każdym przebiegu, na zmianę.`
      : `Po włączeniu snajpera (Cały rynek → Okazje → Snajper) będzie pilnował ${watch.phrases} ${plural(watch.phrases, 'brakującego tytułu', 'brakujących tytułów', 'brakujących tytułów')} z Twoich serii.`;
  return `<div class="panel my-series-watch"><p class="inline-note" role="status">${sniper}</p><label class="check-row"><input type="checkbox" data-my-series-alerts${alertsOnlyMine ? ' checked' : ''}> <span>Powiadamiaj tylko o okazjach na brakujące z moich serii</span></label></div>`;
}

const FILTERS = [
  ['all', 'Wszystkie'],
  ['missing', 'Brakuje'],
  ['priority', '★ Najbardziej chcę'],
  ['ordered', 'W drodze'],
  ['owned', 'Mam'],
];

/** Which books the series show: all, missing, on the way, on the shelf. Pure (tested). */
export function filterMarkup(active) {
  return `<div class="my-series-toolbar"><div class="my-series-filter" role="group" aria-label="Pokaż książki">${FILTERS.map(
    ([value, label]) => `<button type="button" class="button secondary compact" data-my-series-filter="${value}" aria-pressed="${value === active}">${label}</button>`,
  ).join('')}</div><button type="button" class="button ghost compact" data-my-series-export>Pobierz kolekcję (CSV)</button></div>`;
}

const STATUS_TEXT = { owned: 'Masz', ordered: 'W drodze', skipped: 'Pomijasz' };
const STATUS_BUTTONS = [
  ['owned', 'Mam'],
  ['ordered', 'W drodze'],
  ['skipped', 'Pomiń'],
];

/** One book of a series: what the owner has of it and, while missing, its cheapest offer. Pure (tested). */
export function bookRowMarkup(book, escapeHtml) {
  const status = book.status || 'missing';
  const volume = book.volume ? `<span class="label-market-volume">t. ${book.volume}</span> ` : '';
  const note = book.note ? ` <small class="my-series-note">${escapeHtml(book.note)}</small>` : '';
  const target = !book.status && book.target ? ` <small>cel ≤ ${escapeHtml(money(book.target))}</small>` : '';
  const right = book.status
    ? `<span class="my-series-state" data-state="${status}">${STATUS_TEXT[book.status] || ''}</span>`
    : offerMarkup(book, escapeHtml);
  const star = book.status
    ? ''
    : `<button type="button" class="link-button my-series-star" data-priority="${escapeHtml(book.workId)}" aria-pressed="${Boolean(book.priority)}" aria-label="Najbardziej chcę: ${escapeHtml(book.title)}" title="Najbardziej chcę">${book.priority ? '★' : '☆'}</button>`;
  const buttons = STATUS_BUTTONS.map(
    ([value, label]) =>
      `<button type="button" class="link-button" data-collection="${value}" data-work-id="${escapeHtml(book.workId)}" aria-pressed="${book.status === value}">${label}</button>`,
  ).join('') + (book.status ? `<button type="button" class="link-button" data-collection-note="${escapeHtml(book.workId)}">${book.note ? 'Zmień notatkę' : 'Notatka'}</button>` : '');
  return `<li class="label-market-row my-series-book" data-status="${status}"${book.priority && !book.status ? ' data-priority-book' : ''}><span class="label-market-book">${star}${volume}${escapeHtml(book.title)}${target}${note}</span><span class="label-market-offer">${right}</span><span class="my-series-status" role="group" aria-label="Co masz: ${escapeHtml(book.title)}">${buttons}</span></li>`;
}

/** The missing books of a series as plain text (for a note or a book fair). Pure (tested). */
export function missingListText(series) {
  const missing = (series.canon ?? series.books ?? []).filter((book) => !book.status);
  if (!missing.length) return `${series.label}: komplet.`;
  const lines = missing.map((book) => {
    const volume = book.volume ? `t. ${book.volume} ` : '';
    const offer = book.cheapest
      ? `od ${money(book.cheapest.price)} (${book.cheapest.source})`
      : book.works && !book.works.length
        ? 'nie ma w katalogu'
        : 'brak ofert';
    return `- ${volume}${book.title} — ${offer}`;
  });
  return `${series.label} — brakuje ${missing.length} z ${series.progress?.total ?? missing.length}:\n${lines.join('\n')}`;
}

const CSV_STATUS = { owned: 'mam', ordered: 'w drodze', skipped: 'pomijam' };

/** The whole collection as CSV (semicolons, as a Polish spreadsheet opens it). Pure (tested). */
export function collectionCsv(series) {
  const cell = (value) => {
    const text = value == null ? '' : String(value);
    return /[";\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const rows = [['Seria', 'Tom', 'Tytuł', 'Stan', 'Notatka', 'Najtańsza oferta (zł)', 'Źródło', 'Link']];
  for (const item of series)
    for (const book of item.canon ?? item.books ?? [])
      rows.push([
        item.label,
        book.volume ?? '',
        book.title,
        CSV_STATUS[book.status] || 'brakuje',
        book.note ?? '',
        book.cheapest ? (book.cheapest.price / 100).toFixed(2).replace('.', ',') : '',
        book.cheapest?.source ?? '',
        book.cheapest?.url ?? '',
      ]);
  return rows.map((row) => row.map(cell).join(';')).join('\r\n');
}

/** Progress of one series: bar, counts and the cost of finishing it. Pure (tested). */
export function progressMarkup(progress, label, escapeHtml, { volumes = false } = {}) {
  const unit = volumes ? ['tom', 'tomy', 'tomów'] : ['książkę', 'książki', 'książek'];
  if (!progress?.total) return '';
  const have = progress.owned + progress.ordered;
  const finish = progress.missing
    ? progress.missingWithOffer
      ? `Dokończenie: ${money(progress.finishCost)} za ${progress.missingWithOffer} ${plural(progress.missingWithOffer, ...unit)} z ofertą${progress.missingWithoutOffer ? `, ${progress.missingWithoutOffer} bez oferty` : ''}.`
      : `Żadna z ${progress.missing} brakujących nie ma teraz oferty.`
    : 'Komplet!';
  return `<div class="my-series-progress"><progress max="100" value="${progress.percent}" aria-label="${escapeHtml(label)}: ${progress.percent}% w kolekcji"></progress><p><b>${have} z ${progress.total}</b> (${progress.percent}%)${progress.ordered ? `, w tym ${progress.ordered} w drodze` : ''}${progress.skipped ? `; ${progress.skipped} pomijasz` : ''}. ${finish}</p></div>`;
}

const BY_TEXT = { isbn: 'ISBN', original: 'tytuł oryginalny', title: 'tytuł' };

/** One canon volume: number, titles, its catalogue books, what the owner has, the cheapest offer. Pure (tested). */
export function volumeRowMarkup(volume, label, escapeHtml) {
  const status = volume.status || 'missing';
  const hasBooks = volume.works.length > 0;
  const star = volume.status || !hasBooks
    ? ''
    : `<button type="button" class="link-button my-series-star" data-volume-priority="${volume.volume}" data-volume-label="${escapeHtml(label)}" aria-pressed="${Boolean(volume.priority)}" aria-label="Najbardziej chcę: ${escapeHtml(volume.title)}" title="Najbardziej chcę">${volume.priority ? '★' : '☆'}</button>`;
  const original = volume.originalTitle ? ` <small>(${escapeHtml(volume.originalTitle)})</small>` : '';
  const note = volume.note ? ` <small class="my-series-note">${escapeHtml(volume.note)}</small>` : '';
  const target = !volume.status && volume.target ? ` <small>cel ≤ ${escapeHtml(money(volume.target))}</small>` : '';
  const books = hasBooks
    ? `<small class="my-series-editions">w katalogu: ${volume.works.map((work) => `${escapeHtml(work.title)} <button type="button" class="link-button my-series-unassign" data-canon-unassign="${escapeHtml(work.workId)}" data-volume-label="${escapeHtml(label)}" title="Przenieś tę książkę do „Inne”">nie ten tom</button>`).join(' · ')}</small>`
    : '<small class="my-series-editions">nie ma w katalogu — snajper szuka tego tytułu</small>';
  const right = volume.status
    ? `<span class="my-series-state" data-state="${status}">${STATUS_TEXT[volume.status] || ''}</span>`
    : hasBooks
      ? offerMarkup(volume, escapeHtml)
      : '<span class="label-market-none">—</span>';
  const buttons =
    STATUS_BUTTONS.map(
      ([value, text]) =>
        `<button type="button" class="link-button" data-volume-status="${value}" data-volume="${volume.volume}" data-volume-label="${escapeHtml(label)}" aria-pressed="${volume.status === value}">${text}</button>`,
    ).join('') +
    (volume.status ? `<button type="button" class="link-button" data-volume-note="${volume.volume}" data-volume-label="${escapeHtml(label)}">${volume.note ? 'Zmień notatkę' : 'Notatka'}</button>` : '');
  return `<li class="label-market-row my-series-book my-series-volume" data-status="${status}"${volume.priority && !volume.status ? ' data-priority-book' : ''}><span class="label-market-book">${star}<span class="label-market-volume">t. ${volume.volume}</span> ${escapeHtml(volume.title)}${original}${target}${note}${books}</span><span class="label-market-offer">${right}</span><span class="my-series-status" role="group" aria-label="Co masz: t. ${volume.volume} ${escapeHtml(volume.title)}">${buttons}</span></li>`;
}

/**
 * „Inne”: label books no volume of the list matched (or the owner moved there), each with a choice
 * of volume, so the owner assigns them by hand. Pure (tested).
 */
export function otherMarkup(books, canon, label, escapeHtml) {
  const options = canon
    .map((volume) => `<option value="${volume.volume}">t. ${volume.volume} ${escapeHtml(volume.title)}</option>`)
    .join('');
  const rows = books
    .map((book) =>
      bookRowMarkup(book, escapeHtml).replace(
        /<\/li>$/,
        `<label class="field my-series-assign"><span>Przypisz do tomu</span><select data-canon-assign="${escapeHtml(book.workId)}" data-volume-label="${escapeHtml(label)}"><option value="">— zostaw w „Inne” —</option>${options}</select></label></li>`,
      ),
    )
    .join('');
  return `<section class="my-series-other"><h4>Inne (${books.length}) <small>książki etykiety bez tomu na liście — przypisz je sam albo zostaw tutaj</small></h4><ul class="label-market-list">${rows}</ul></section>`;
}

/** The volumes of a canon with a heading row where a section starts („Gotrek i Felix”). Pure (tested). */
export function canonRowsMarkup(canon, label, escapeHtml) {
  let section = null;
  return canon
    .map((volume) => {
      const heading = volume.section && volume.section !== section ? `<li class="my-series-section" role="presentation"><h4>${escapeHtml(volume.section)}</h4></li>` : '';
      section = volume.section ?? section;
      return heading + volumeRowMarkup(volume, label, escapeHtml);
    })
    .join('');
}

/** The canon editor of a series, filled after it is opened (GET /api/my-series/canon). Pure (tested). */
export function canonEditorMarkup(editor, escapeHtml) {
  const label = escapeHtml(editor.label);
  const presets = editor.presets || [];
  const suggested = presets.find((item) => item.suggested);
  const preset = presets.length
    ? `<div class="my-series-presets">${suggested && !editor.volumes ? `<p class="inline-note">Jest gotowa lista tej serii: <b>${escapeHtml(suggested.name)}</b> (${escapeHtml(suggested.source)}).</p>` : ''}<label class="field"><span>Gotowe listy</span><select data-canon-preset-pick>${presets
        .map((item) => `<option value="${escapeHtml(item.id)}"${item === suggested ? ' selected' : ''}>${escapeHtml(item.name)}${item.suggested ? ' — dla tej etykiety' : ''}</option>`)
        .join('')}</select></label><button type="button" class="button secondary compact" data-canon-preset="${label}">Wstaw wybraną do pola</button></div>`
    : '';
  const proposal = editor.proposal ? proposalMarkup(editor.proposal, escapeHtml) : '';
  return `${preset}<form class="my-series-canon-form" data-canon-form="${label}"><label class="field"><span>Jeden tom w wierszu: „01. Polski tytuł / inny przekład (Original title)”; ISBN-y w wierszu też się liczą</span><textarea name="text" rows="10" spellcheck="false">${escapeHtml(editor.text)}</textarea></label><button type="submit" class="button primary compact">Zapisz listę tomów</button></form>${proposal}`;
}

/** What matching the canon would do. Pure (tested). */
export function proposalMarkup(proposal, escapeHtml) {
  const matched = proposal.volumes.filter((item) => item.works.length).length;
  const empty = proposal.volumes.filter((item) => !item.works.length);
  const rows = proposal.volumes
    .filter((item) => item.works.length)
    .map(
      (item) =>
        `<li><b>t. ${item.volume}</b> ${escapeHtml(item.title)} ← ${item.works
          .map((work) =>
            work.inLabel
              ? `${escapeHtml(work.title)} <small>(${BY_TEXT[work.by] || work.by}${work.currentVolume !== item.volume ? `, było t. ${work.currentVolume ?? '—'}` : ''})</small>`
              : `<label class="check-row my-series-new"><input type="checkbox" data-canon-take="${escapeHtml(work.workId)}" checked> <span>${escapeHtml(work.title)} <small>(${BY_TEXT[work.by] || work.by}, dojdzie do etykiety)</small></span></label>`,
          )
          .join('; ')}</li>`,
    )
    .join('');
  const unmatched = proposal.unmatched.length
    ? `<p class="inline-note">Książki etykiety bez tomu na liście (${proposal.unmatched.length}): ${proposal.unmatched.map((work) => escapeHtml(work.title)).join(' · ')}. Jeśli to inny przekład tomu, dopisz jego tytuł po „ / ” w wierszu tomu.</p>`
    : '';
  const missing = empty.length
    ? `<p class="inline-note">Bez książki w katalogu (${empty.length}): ${empty.map((item) => `t. ${item.volume} ${escapeHtml(item.title)}`).join(' · ')}. Snajper szuka ich po tytule; gdy oferta zostanie rozpoznana po ISBN, dopasuj ponownie.</p>`
    : '';
  const apply = proposal.changes
    ? `<button type="button" class="button primary compact" data-canon-apply="${escapeHtml(proposal.label)}">Zastosuj dopasowanie (${proposal.changes} ${plural(proposal.changes, 'zmiana', 'zmiany', 'zmian')})</button>`
    : '<p class="inline-note">Numery tomów w etykiecie zgadzają się z listą.</p>';
  const added = proposal.volumes.flatMap((item) => item.works).filter((work) => !work.inLabel).length;
  const newNote = added
    ? `<p class="inline-note">${added} ${plural(added, 'książka spoza etykiety pasuje', 'książki spoza etykiety pasują', 'książek spoza etykiety pasuje')} (ta sama seria lub uniwersum w opisie wydania). W szczegółach odznacz te, których nie chcesz dopisać.</p>`
    : '';
  return `<section class="my-series-proposal"><h4>Dopasowanie: ${matched} z ${proposal.volumes.length} tomów ma książkę w katalogu</h4>${apply}${newNote}<details${added ? ' open' : ''}><summary>Szczegóły dopasowania</summary><ul>${rows}</ul></details>${missing}${unmatched}</section>`;
}

/** „W katalogu są jeszcze”: books of this series by their metadata, not in the label yet. Pure (tested). */
export function candidatesMarkup(series, escapeHtml) {
  const items = series.candidates || [];
  if (!items.length) return '';
  const label = escapeHtml(series.label);
  return `<details class="my-series-candidates"><summary>W katalogu jest jeszcze ${items.length} ${plural(items.length, 'książka', 'książki', 'książek')} z tej serii, których nie ma w etykiecie</summary><p class="inline-note">Z opisu wydań (seria i numer tomu z BN lub Open Library). Dodanie jest tylko porządkowaniem; numer tomu zmienisz w etykiecie.</p><ul class="label-market-list">${items
    .map(
      (item) =>
        `<li class="label-market-row"><span class="label-market-book">${item.volume != null ? `<span class="label-market-volume">t. ${item.volume}</span> ` : ''}${escapeHtml(item.title)}</span><button type="button" class="link-button" data-candidate-add="${escapeHtml(item.workId)}" data-candidate-series="${label}">Dodaj do serii</button></li>`,
    )
    .join('')}</ul>${items.length > 1 ? `<button type="button" class="button secondary compact" data-candidate-all="${label}">Dodaj wszystkie (${items.length})</button>` : ''}</details>`;
}

/** One series: progress, gaps in the numbering, actions and its books. Pure (tested). */
export function seriesMarkup(series, escapeHtml) {
  const books = series.books || [];
  const gaps = series.gaps?.length
    ? `<p class="inline-note">W numeracji brakuje tomów: ${series.gaps.join(', ')}${series.more ? ` i ${series.more} kolejnych` : ''} (nie ma ich w etykiecie).</p>`
    : '';
  const missing = (series.canon ?? books).filter((item) => !item.status).length;
  const label = escapeHtml(series.label);
  const actions = books.length
    ? `<div class="my-series-actions"><button type="button" class="button secondary compact" data-my-series-copy="${label}"${missing ? '' : ' disabled'}>Kopiuj listę braków</button>${missing ? `<button type="button" class="button ghost compact" data-my-series-all-owned="${label}">Mam wszystkie brakujące (${missing})</button><form class="my-series-target" data-my-series-target="${label}"><label class="field"><span>Kupuję brakujące do … zł</span><input name="price" type="number" min="0.01" step="0.01" inputmode="decimal" required></label><button type="submit" class="button secondary compact">Ustaw</button></form>` : ''}</div>`
    : '';
  const canon = series.canon;
  const head = canon
    ? `${canon.length} ${plural(canon.length, 'tom', 'tomy', 'tomów')} na liście, ${books.length} ${booksWord(books.length)} w etykiecie`
    : `${books.length} ${booksWord(books.length)}`;
  const editor = `<details class="my-series-canon" data-canon-label="${label}"><summary>${canon ? 'Lista tomów (kanon): edytuj i dopasuj' : 'Dodaj listę tomów (kanon serii)'}</summary><div class="my-series-canon-body"><p class="inline-note">Wczytywanie…</p></div></details>`;
  const list = canon
    ? `<ul class="label-market-list">${canonRowsMarkup(canon, series.label, escapeHtml)}</ul><p class="inline-note my-series-empty">Nic do pokazania w tym filtrze.</p>${
        series.outside?.length
          ? otherMarkup(series.outside, canon, series.label, escapeHtml)
          : ''
      }`
    : books.length
      ? `<ul class="label-market-list">${books.map((book) => bookRowMarkup(book, escapeHtml)).join('')}</ul><p class="inline-note my-series-empty">Nic do pokazania w tym filtrze.</p>`
      : '<p class="inline-note">Ta etykieta nie ma jeszcze książek.</p>';
  return `<article class="panel my-series-card" data-series="${label}"><header class="my-series-head"><h3>${label}</h3><small>${head}</small></header>${progressMarkup(series.progress, series.label, escapeHtml, { volumes: Boolean(canon) })}${canon ? '' : gaps}${editor}${candidatesMarkup(series, escapeHtml)}${actions}${list}</article>`;
}

const FILTER_KEY = 'bookflip.mySeriesFilter';
function readFilter() {
  try {
    const value = localStorage.getItem(FILTER_KEY);
    return FILTERS.some(([key]) => key === value) ? value : 'all';
  } catch {
    return 'all';
  }
}

export function installMySeries({ $, json, toast, escapeHtml }) {
  const body = $('#mySeriesBody');
  const chooser = $('#mySeriesChooser');
  let serial = 0;
  let filter = readFilter();
  let shown = [];
  body.dataset.filter = filter;

  async function refresh() {
    const request = ++serial;
    let choice;
    let overview;
    try {
      [choice, overview] = await Promise.all([json('/api/my-series'), json('/api/my-series/overview')]);
    } catch (error) {
      if (request === serial) body.innerHTML = `<p class="inline-note">Nie udało się wczytać serii: ${escapeHtml(error.message)}</p>`;
      return;
    }
    if (request !== serial) return;
    chooser.innerHTML = chooserMarkup(choice.labels, escapeHtml);
    // Nothing chosen yet: the choice is the first thing to do, so it stays open.
    $('#mySeriesPick').open = !choice.chosen.length;
    shown = overview.series;
    // The focused status button is found again after the list is drawn anew.
    const focused = document.activeElement?.closest?.('[data-collection]');
    const again = focused && body.contains(focused) ? [focused.dataset.workId, focused.dataset.collection] : null;
    body.innerHTML = overview.series.length
      ? summaryMarkup(overview.summary) + watchMarkup(overview.watch, choice.alertsOnlyMine, choice.chosen.length) + recentMarkup(overview.recent, escapeHtml) + sellersMarkup(overview.sellers, escapeHtml) + filterMarkup(filter) + overview.series.map((series) => seriesMarkup(series, escapeHtml)).join('')
      : '<p class="inline-note">Wybierz powyżej etykiety, które są Twoimi seriami. Tryb „Moja kolekcja” pokaże ich książki, to, czego Ci brakuje, i okazje na brakujące.</p>';
    if (again)
      [...body.querySelectorAll('[data-collection]')].find((button) => button.dataset.workId === again[0] && button.dataset.collection === again[1])?.focus();
  }

  /** label → the last canon editor answer (preset text for „Wstaw ją do pola”). */
  const editors = new Map();

  async function setVolume(label, volume, status, done, note) {
    try {
      await json('/api/my-series/volume', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ label, volume, status, ...(note === undefined ? {} : { note }) }) });
      toast(done);
      document.dispatchEvent(new CustomEvent('bookflip-my-series-changed'));
      await refresh();
    } catch (error) {
      toast('Nie udało się zapisać: ' + error.message);
    }
  }

  /** The owner's own assignment of a book to a volume, or to „Inne” (null): kept by later matching. */
  async function assign(label, workId, volume) {
    try {
      await json('/api/my-series/canon/assign', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ label, workId, volume }) });
      toast(volume == null ? 'Przeniesiono do „Inne”. Dopasowanie już jej tam nie ruszy.' : `Przypisano do tomu ${volume}. Dopasowanie tego nie zmieni.`);
      document.dispatchEvent(new CustomEvent('bookflip-my-series-changed'));
      await refresh();
    } catch (error) {
      toast('Nie udało się przypisać: ' + error.message);
    }
  }

  async function fillEditor(details) {
    const label = details.dataset.canonLabel;
    const box = details.querySelector('.my-series-canon-body');
    try {
      const editor = await json(`/api/my-series/canon?label=${encodeURIComponent(label)}`);
      editors.set(editor.label, editor);
      box.innerHTML = canonEditorMarkup(editor, escapeHtml);
    } catch (error) {
      box.innerHTML = `<p class="inline-note">Nie udało się wczytać listy tomów: ${escapeHtml(error.message)}</p>`;
    }
  }

  // The editor is filled when opened; a redraw keeps the ones that were open.
  body.addEventListener('toggle', (event) => {
    const details = event.target;
    if (details?.matches?.('.my-series-canon') && details.open) void fillEditor(details);
  }, true);

  async function setStatus(workIds, status, done, note) {
    try {
      await json('/api/collection', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ workIds, status, onlyMissing: workIds.length > 1, ...(note === undefined ? {} : { note }) }) });
      toast(done);
      document.dispatchEvent(new CustomEvent('bookflip-my-series-changed'));
      await refresh();
    } catch (error) {
      toast('Nie udało się zapisać: ' + error.message);
    }
  }

  chooser.addEventListener('submit', async (event) => {
    event.preventDefault();
    const labels = [...chooser.querySelectorAll('input[name="label"]:checked')].map((input) => input.value);
    try {
      await json('/api/my-series', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ labels }) });
      toast(labels.length ? `Zapisano ${labels.length} ${plural(labels.length, 'serię', 'serie', 'serii')}.` : 'Nie wybrano żadnej serii.');
      document.dispatchEvent(new CustomEvent('bookflip-my-series-changed'));
      await refresh();
    } catch (error) {
      toast('Nie udało się zapisać wyboru: ' + error.message);
    }
  });

  body.addEventListener('click', async (event) => {
    const target = event.target.closest?.('button');
    if (!target || !body.contains(target)) return;
    if (target.dataset.mySeriesFilter) {
      filter = target.dataset.mySeriesFilter;
      body.dataset.filter = filter;
      for (const button of body.querySelectorAll('[data-my-series-filter]')) button.setAttribute('aria-pressed', String(button === target));
      try {
        localStorage.setItem(FILTER_KEY, filter);
      } catch {}
      return;
    }
    if (target.dataset.mySeriesExport !== undefined) {
      // A BOM so a spreadsheet reads the Polish letters as UTF-8.
      const blob = new Blob(['\ufeff' + collectionCsv(shown)], { type: 'text/csv;charset=utf-8' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `moje-serie-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      return;
    }
    if (target.dataset.candidateAdd || target.dataset.candidateAll) {
      const name = target.dataset.candidateSeries ?? target.dataset.candidateAll;
      const series = shown.find((item) => item.label === name);
      const workIds = target.dataset.candidateAdd ? [target.dataset.candidateAdd] : (series?.candidates || []).map((item) => item.workId);
      if (!workIds.length) return;
      target.disabled = true;
      try {
        const result = await json('/api/my-series/candidates', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ label: name, workIds }) });
        toast(`Dodano do serii „${result.label}”: ${result.added}. Te książki są teraz brakujące, dopóki ich nie oznaczysz.`);
        document.dispatchEvent(new CustomEvent('bookflip-my-series-changed'));
        await refresh();
      } catch (error) {
        target.disabled = false;
        toast('Nie udało się dodać: ' + error.message);
      }
      return;
    }
    if (target.dataset.volumeStatus) {
      const pressed = target.getAttribute('aria-pressed') === 'true';
      const status = pressed ? null : target.dataset.volumeStatus;
      await setVolume(target.dataset.volumeLabel, Number(target.dataset.volume), status, pressed ? 'Tom oznaczony jako brakujący.' : `Zapisano: ${STATUS_TEXT[status].toLowerCase()}.`);
      return;
    }
    if (target.dataset.volumeNote) {
      const series = shown.find((item) => item.label === target.dataset.volumeLabel);
      const volume = series?.canon?.find((item) => item.volume === Number(target.dataset.volumeNote));
      if (!volume?.status) return;
      const note = window.prompt('Notatka (np. wydanie, stan egzemplarza); puste pole ją usuwa:', volume.note || '');
      if (note === null) return;
      await setVolume(series.label, volume.volume, volume.status, note.trim() ? 'Zapisano notatkę.' : 'Usunięto notatkę.', note);
      return;
    }
    if (target.dataset.volumePriority) {
      const series = shown.find((item) => item.label === target.dataset.volumeLabel);
      const volume = series?.canon?.find((item) => item.volume === Number(target.dataset.volumePriority));
      if (!volume?.works.length) return;
      const on = target.getAttribute('aria-pressed') !== 'true';
      try {
        for (const work of volume.works) await json('/api/my-series/priority', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ workId: work.workId, on }) });
        toast(on ? 'Na szczycie listy: snajper sprawdzi ten tom wśród pierwszych.' : 'Zdjęto z listy „Najbardziej chcę”.');
        await refresh();
      } catch (error) {
        toast('Nie udało się zapisać: ' + error.message);
      }
      return;
    }
    if (target.dataset.canonUnassign) {
      await assign(target.dataset.volumeLabel, target.dataset.canonUnassign, null);
      return;
    }
    if (target.dataset.canonPreset) {
      const box = target.closest('.my-series-canon-body');
      const editor = editors.get(target.dataset.canonPreset);
      const id = box?.querySelector('[data-canon-preset-pick]')?.value;
      const preset = editor?.presets?.find((item) => item.id === id);
      if (box && preset) {
        const field = box.querySelector('textarea');
        if (field.value.trim() && !(await confirmDialog('Pole ma już listę. Zastąpić ją wybraną gotową listą? Zapisana lista zmieni się dopiero po „Zapisz listę tomów”.', { title: 'Zastąpić listę?', confirmLabel: 'Zastąp' }))) return;
        field.value = preset.text;
      }
      return;
    }
    if (target.dataset.canonApply) {
      target.disabled = true;
      try {
        const box = target.closest('.my-series-proposal');
        const skip = [...(box?.querySelectorAll('[data-canon-take]') || [])].filter((input) => !input.checked).map((input) => input.dataset.canonTake);
        const result = await json('/api/my-series/canon/apply', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ label: target.dataset.canonApply, skip }) });
        toast(`Dopasowano: ${result.added} ${plural(result.added, 'książka dodana', 'książki dodane', 'książek dodanych')} do etykiety, ${result.renumbered} z nowym numerem tomu${result.cleared ? `, ${result.cleared} do „Inne”` : ''}.`);
        document.dispatchEvent(new CustomEvent('bookflip-my-series-changed'));
        await refresh();
      } catch (error) {
        target.disabled = false;
        toast('Nie udało się dopasować: ' + error.message);
      }
      return;
    }
    if (target.dataset.priority) {
      const on = target.getAttribute('aria-pressed') !== 'true';
      try {
        await json('/api/my-series/priority', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ workId: target.dataset.priority, on }) });
        toast(on ? 'Na szczycie listy: snajper sprawdzi ją wśród pierwszych.' : 'Zdjęto z listy „Najbardziej chcę”.');
        document.dispatchEvent(new CustomEvent('bookflip-my-series-changed'));
        await refresh();
      } catch (error) {
        toast('Nie udało się zapisać: ' + error.message);
      }
      return;
    }
    if (target.dataset.collectionNote) {
      const book = shown.flatMap((item) => item.books).find((entry) => entry.workId === target.dataset.collectionNote);
      if (!book?.status) return;
      const note = window.prompt('Notatka (np. wydanie, stan egzemplarza); puste pole ją usuwa:', book.note || '');
      if (note === null) return;
      await setStatus([book.workId], book.status, note.trim() ? 'Zapisano notatkę.' : 'Usunięto notatkę.', note);
      return;
    }
    if (target.dataset.collection) {
      // A pressed state pressed again makes the book missing again.
      const pressed = target.getAttribute('aria-pressed') === 'true';
      const status = pressed ? null : target.dataset.collection;
      await setStatus([target.dataset.workId], status, pressed ? 'Oznaczono jako brakującą.' : `Zapisano: ${STATUS_TEXT[status].toLowerCase()}.`);
      return;
    }
    const name = target.dataset.mySeriesCopy ?? target.dataset.mySeriesAllOwned;
    const series = shown.find((item) => item.label === name);
    if (!series) return;
    if (target.dataset.mySeriesCopy !== undefined) {
      const text = missingListText(series);
      try {
        await navigator.clipboard.writeText(text);
        toast('Skopiowano listę braków.');
      } catch {
        window.prompt('Skopiuj listę braków:', text);
      }
      return;
    }
    if (series.canon) {
      const volumes = series.canon.filter((item) => !item.status);
      if (!volumes.length) return;
      const ok = await confirmDialog(`${volumes.length} ${plural(volumes.length, 'brakujący tom', 'brakujące tomy', 'brakujących tomów')} z serii „${series.label}” dostanie stan „Mam”. Każdy możesz potem zmienić.`, { title: 'Oznaczyć całą serię?', confirmLabel: 'Oznacz jako „Mam”' });
      if (!ok) return;
      try {
        for (const item of volumes) await json('/api/my-series/volume', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ label: series.label, volume: item.volume, status: 'owned' }) });
        toast(`Oznaczono ${volumes.length} jako „Mam”.`);
      } catch (error) {
        toast('Nie udało się zapisać wszystkich: ' + error.message);
      }
      document.dispatchEvent(new CustomEvent('bookflip-my-series-changed'));
      await refresh();
      return;
    }
    const missing = series.books.filter((book) => !book.status).map((book) => book.workId);
    if (!missing.length) return;
    const ok = await confirmDialog(`${missing.length} ${plural(missing.length, 'brakująca książka', 'brakujące książki', 'brakujących książek')} z serii „${series.label}” dostanie stan „Mam”. Każdą możesz potem zmienić; „W drodze” i „Pomiń” zostają.`, { title: 'Oznaczyć całą serię?', confirmLabel: 'Oznacz jako „Mam”' });
    if (!ok) return;
    await setStatus(missing, 'owned', `Oznaczono ${missing.length} jako „Mam”.`);
  });

  body.addEventListener('submit', async (event) => {
    const canonForm = event.target.closest?.('[data-canon-form]');
    if (canonForm) {
      event.preventDefault();
      const label = canonForm.dataset.canonForm;
      try {
        const editor = await json('/api/my-series/canon', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ label, text: canonForm.querySelector('textarea').value }) });
        editors.set(editor.label, editor);
        const skipped = editor.skipped?.length ? ` Pominięte wiersze: ${editor.skipped.length}.` : '';
        toast(editor.volumes ? `Zapisano listę: ${editor.volumes} ${plural(editor.volumes, 'tom', 'tomy', 'tomów')}.${skipped}` : 'Usunięto listę tomów.');
        const box = canonForm.closest('.my-series-canon-body');
        if (box) box.innerHTML = canonEditorMarkup(editor, escapeHtml);
        const open = box?.closest('details');
        await refresh();
        if (open) {
          const again = [...body.querySelectorAll('.my-series-canon')].find((details) => details.dataset.canonLabel === open.dataset.canonLabel);
          if (again) again.open = true;
        }
      } catch (error) {
        toast(error.message === 'CANON_NOT_READ' ? 'Nie udało się odczytać żadnego tomu z listy.' : 'Nie zapisano listy: ' + error.message);
      }
      return;
    }
    const form = event.target.closest?.('[data-my-series-target]');
    if (!form) return;
    event.preventDefault();
    const grosze = zlotyToGrosze(form.querySelector('input').value);
    if (!grosze) return toast('Podaj cenę w złotych.');
    const label = form.dataset.mySeriesTarget;
    const ok = await confirmDialog(`Każda brakująca książka serii „${label}” dostanie cel „Kupuję do ${moneyFromZloty(grosze / 100)}”: oferta w tej cenie lub niższej to okazja, niezależnie od wyceny. Cele ustawione wcześniej na tych książkach zostaną zastąpione.`, { title: 'Ustawić cel dla brakujących?', confirmLabel: 'Ustaw' });
    if (!ok) return;
    try {
      const result = await json('/api/my-series/target', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ label, maxPrice: grosze }) });
      toast(`Ustawiono cel ${money(result.maxPrice)} dla brakujących: ${result.works}.`);
      await refresh();
    } catch (error) {
      toast(error.message === 'INVALID_TARGET_PRICE' ? 'Cena poza zakresem (do 9 999 zł).' : 'Nie ustawiono celu: ' + error.message);
    }
  });

  body.addEventListener('change', async (event) => {
    const pick = event.target.closest?.('[data-canon-assign]');
    if (pick) {
      await assign(pick.dataset.volumeLabel, pick.dataset.canonAssign, pick.value === '' ? null : Number(pick.value));
      return;
    }
    const box = event.target.closest?.('[data-my-series-alerts]');
    if (!box) return;
    try {
      await json('/api/my-series', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ alertsOnlyMine: box.checked }) });
      toast(box.checked ? 'Powiadomienia: tylko okazje na brakujące z moich serii.' : 'Powiadomienia: wszystkie okazje.');
    } catch (error) {
      box.checked = !box.checked;
      toast('Nie udało się zapisać: ' + error.message);
    }
  });

  return { refresh };
}
