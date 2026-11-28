// „Moje serie”: the home of the „Mój” mode (core/app-mode.js). The owner picks labels as „my series”
// (my-series.mjs, one app_preferences row); for each the books in the owner's order with the cheapest
// buyable Polish offer, its worth and the gaps in the volume numbers (label-market.mjs, the same
// rows as „Rynek” of a label). Read only apart from the choice of labels.
import { booksWord, marketRowMarkup } from './label-collections.js';
import { plural } from '../core/valuation.js';
import { money, safeOfferHref } from '../core/formatters.js';

/** "3 godz. temu" / "2 dni temu" from an ISO time. Pure (tested). */
export function agoText(iso, now = Date.now()) {
  const hours = Math.max(0, Math.floor((now - Date.parse(iso)) / 3_600_000));
  if (hours < 1) return 'przed chwilą';
  if (hours < 24) return `${hours} godz. temu`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'wczoraj' : `${days} dni temu`;
}

/** „Nowe w moich seriach”: offers first seen in the last days, newest first. Pure (tested). */
export function recentMarkup(recent, escapeHtml, { now = Date.now() } = {}) {
  if (!recent?.length) return '<section class="panel my-series-recent"><h3>Nowe w moich seriach</h3><p class="inline-note">W ostatnich 7 dniach nie pojawiła się żadna oferta z Twoich serii.</p></section>';
  return `<section class="panel my-series-recent"><h3>Nowe w moich seriach <small>${recent.length} z 7 dni</small></h3><ul class="label-market-list">${recent
    .map(
      (item) =>
        `<li class="label-market-row"><span class="label-market-book">${escapeHtml(item.title)} <small>${escapeHtml(item.label || '')}</small></span><span class="label-market-offer"><a href="${escapeHtml(safeOfferHref(item.url))}" target="_blank" rel="noopener noreferrer"><strong>${escapeHtml(money(item.price))}</strong></a> <small>${escapeHtml(item.source)}, ${escapeHtml(agoText(item.firstSeenAt, now))}</small></span></li>`,
    )
    .join('')}</ul></section>`;
}

/** The checkbox list that picks „my series”. Pure (tested). */
export function chooserMarkup(labels, escapeHtml) {
  if (!labels.length)
    return '<p class="inline-note">Nie ma jeszcze etykiet. Utwórz je w trybie Piaskownica: Książki → Etykiety, dodaj do nich książki i wróć tutaj.</p>';
  return `<form class="my-series-chooser" data-my-series-form><fieldset><legend>Które etykiety są Twoimi seriami?</legend><div class="my-series-options">${labels
    .map(
      (item) =>
        `<label class="check-row"><input type="checkbox" name="label" value="${escapeHtml(item.label)}"${item.chosen ? ' checked' : ''}> <span>${escapeHtml(item.label)} <small>${item.works} ${booksWord(item.works)}</small></span></label>`,
    )
    .join('')}</div></fieldset><button type="submit" class="button primary compact">Zapisz wybór</button></form>`;
}

/** The summary line above the series. Pure (tested). */
export function summaryMarkup(summary) {
  const chip = (value, label) => `<span class="my-series-chip"><b>${value}</b> ${label}</span>`;
  return `<div class="my-series-summary">${chip(summary.series, plural(summary.series, 'seria', 'serie', 'serii'))}${chip(summary.books, booksWord(summary.books))}${chip(summary.withOffer, 'z ofertą')}${chip(summary.belowWorth, 'poniżej wyceny')}</div>`;
}

/** How the sniper and the alerts follow „my series”. Pure (tested). */
export function watchMarkup(watch, alertsOnlyMine, chosen) {
  if (!chosen) return '';
  const sniper = !watch?.phrases
    ? 'Snajper nie ma jeszcze tytułów z Twoich serii.'
    : watch.sniper
      ? `Snajper pilnuje ${watch.phrases} ${plural(watch.phrases, 'tytułu', 'tytułów', 'tytułów')} z Twoich serii, po ${watch.slots} w każdym przebiegu, na zmianę.`
      : `Po włączeniu snajpera (Piaskownica → Okazje → Snajper) będzie pilnował ${watch.phrases} ${plural(watch.phrases, 'tytułu', 'tytułów', 'tytułów')} z Twoich serii.`;
  return `<div class="panel my-series-watch"><p class="inline-note" role="status">${sniper}</p><label class="check-row"><input type="checkbox" data-my-series-alerts${alertsOnlyMine ? ' checked' : ''}> <span>Powiadamiaj tylko o okazjach z moich serii</span></label></div>`;
}

/** One series: its books with the cheapest offer and the gaps. Pure (tested). */
export function seriesMarkup(series, escapeHtml) {
  const books = series.books || [];
  const withOffer = books.filter((book) => book.cheapest).length;
  const gaps = series.gaps?.length
    ? `<p class="inline-note">Brakuje tomów: ${series.gaps.join(', ')}${series.more ? ` i ${series.more} kolejnych` : ''}.</p>`
    : '';
  return `<article class="panel my-series-card"><header class="my-series-head"><h3>${escapeHtml(series.label)}</h3><small>${books.length} ${booksWord(books.length)}, ${withOffer} z ofertą</small></header>${gaps}${
    books.length
      ? `<ul class="label-market-list">${books.map((book) => marketRowMarkup(book, escapeHtml)).join('')}</ul>`
      : '<p class="inline-note">Ta etykieta nie ma jeszcze książek.</p>'
  }</article>`;
}

export function installMySeries({ $, json, toast, escapeHtml }) {
  const body = $('#mySeriesBody');
  const chooser = $('#mySeriesChooser');
  let serial = 0;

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
    body.innerHTML = overview.series.length
      ? summaryMarkup(overview.summary) + watchMarkup(overview.watch, choice.alertsOnlyMine, choice.chosen.length) + recentMarkup(overview.recent, escapeHtml) + overview.series.map((series) => seriesMarkup(series, escapeHtml)).join('')
      : '<p class="inline-note">Wybierz powyżej etykiety, które są Twoimi seriami. Tryb „Mój” pokaże tylko ich książki i okazje.</p>';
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

  body.addEventListener('change', async (event) => {
    const box = event.target.closest?.('[data-my-series-alerts]');
    if (!box) return;
    try {
      await json('/api/my-series', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ alertsOnlyMine: box.checked }) });
      toast(box.checked ? 'Powiadomienia: tylko okazje z moich serii.' : 'Powiadomienia: wszystkie okazje.');
    } catch (error) {
      box.checked = !box.checked;
      toast('Nie udało się zapisać: ' + error.message);
    }
  });

  return { refresh };
}
