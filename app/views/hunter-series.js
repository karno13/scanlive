// „Seria” w Łowcy: aparat zostaje włączony, każdy nowy kod dostaje werdykt, a lista serii rośnie od góry.
// Tu tylko czysty stan serii (bez DOM i sieci): który kod sprawdzić, który tylko podbija licznik,
// liczniki i znaczniki listy. Wycena i werdykt zostają w hunter.js (ta sama funkcja co pojedynczy skan).
import { plural } from '../core/valuation.js';

export const SERIES_REPEAT_MS = 3000;

/** Status of a series row: 'pending' (being checked), 'good', 'known', 'unknown' (scanFeedback) or 'failed' (no answer). */
export function emptySeries() {
  return { entries: [], lastAt: {}, repeats: 0, active: true };
}

/**
 * A code read by the camera. action: 'ignore' (the same code again within repeatMs: one book in the
 * frame for many frames), 'repeat' (already in the series: only the counter), 'check' (new, or one
 * that got no answer last time: to be checked now).
 * @returns {{ series: ReturnType<typeof emptySeries>, action: 'ignore' | 'repeat' | 'check' }}
 */
export function seriesScan(series, code, now, repeatMs = SERIES_REPEAT_MS) {
  const last = series.lastAt[code];
  if (last != null && now - last < repeatMs) return { series, action: 'ignore' };
  const lastAt = { ...series.lastAt, [code]: now };
  const known = series.entries.find((entry) => entry.isbn === code);
  if (!known) return { series: { ...series, lastAt, entries: [...series.entries, { isbn: code, count: 1, status: 'pending' }] }, action: 'check' };
  if (known.status === 'failed') {
    const entries = series.entries.map((entry) => (entry === known ? { ...entry, count: entry.count + 1, status: 'pending' } : entry));
    return { series: { ...series, lastAt, entries }, action: 'check' };
  }
  const entries = series.entries.map((entry) => (entry === known ? { ...entry, count: entry.count + 1 } : entry));
  return { series: { ...series, lastAt, entries, repeats: series.repeats + 1 }, action: 'repeat' };
}

/** The answer for a code: kind from scanFeedback ('good' | 'known' | 'unknown') or 'error' when none came. */
export function seriesResolved(series, code, kind, snapshot = null) {
  const status = ['good', 'known', 'unknown'].includes(kind) ? kind : 'failed';
  return { ...series, entries: series.entries.map((entry) => (entry.isbn === code ? { ...entry, status, snapshot } : entry)) };
}

export function endSeries(series) {
  return { ...series, active: false };
}

/** Counts for the header; `taken` are the series rows marked „Biorę” in the session. */
export function seriesCounts(series, sessionItems = []) {
  const count = (status) => series.entries.filter((entry) => entry.status === status).length;
  const inSeries = new Set(series.entries.map((entry) => entry.isbn));
  return {
    books: series.entries.length,
    good: count('good'),
    known: count('known'),
    unknown: count('unknown'),
    failed: count('failed'),
    pending: count('pending'),
    repeats: series.repeats,
    taken: sessionItems.filter((item) => item.take && inSeries.has(item.isbn)).length,
  };
}

export function seriesSummaryMarkup(series, sessionItems) {
  const c = seriesCounts(series, sessionItems);
  const parts = [
    `<span><b>${c.books}</b> ${plural(c.books, 'książka', 'książki', 'książek')}</span>`,
    `<span class="is-good">Bierz <b>${c.good}</b></span>`,
    `<span class="is-warn">Zostaw <b>${c.known}</b></span>`,
    `<span>Nieznane <b>${c.unknown + c.failed}</b></span>`,
    `<span>Biorę <b>${c.taken}</b></span>`,
  ];
  if (c.repeats) parts.push(`<span>Powtórki <b>${c.repeats}</b></span>`);
  return parts.join('');
}

/**
 * Rows of the series, newest first, with a big verdict. `styleOf(verdict)` gives { tone, icon, text }
 * (VERDICT_STYLE of hunter.js). Outside strings go through escapeHtml.
 */
export function seriesListMarkup(series, sessionItems, { escapeHtml, money, styleOf }) {
  const byIsbn = new Map((sessionItems || []).map((item) => [item.isbn, item]));
  return [...series.entries]
    .reverse()
    .map((entry) => {
      // The session row (current „Biorę”); the snapshot of the answer when the session no longer holds the row.
      const live = byIsbn.get(entry.isbn);
      const item = live || entry.snapshot;
      const isbn = escapeHtml(entry.isbn);
      const repeats = entry.count > 1 ? `<span class="hunter-series-count" title="Ten sam kod zeskanowany ${entry.count} razy">×${entry.count}</span>` : '';
      if (entry.status === 'pending')
        return `<li class="hunter-series-row is-pending"><div class="hunter-series-verdict is-neutral"><strong>Sprawdzam…</strong></div><div class="hunter-series-main"><small>${isbn}</small></div></li>`;
      if (entry.status !== 'failed' && !item)
        return `<li class="hunter-series-row is-failed"><div class="hunter-series-verdict is-neutral"><strong>Nie rozpoznano</strong></div><div class="hunter-series-main"><small>${isbn} · to nie wygląda na ISBN${repeats}</small></div></li>`;
      if (entry.status === 'failed')
        return `<li class="hunter-series-row is-failed"><div class="hunter-series-verdict is-bad"><strong>Nie sprawdzono</strong></div><div class="hunter-series-main"><small>${isbn} · brak połączenia — zeskanuj jeszcze raz</small>${repeats}</div></li>`;
      const style = item.verdict ? styleOf(item.verdict) : null;
      const tone = style ? style.tone : 'neutral';
      const head = style ? `<span aria-hidden="true">${style.icon}</span> ${escapeHtml(style.text)}` : escapeHtml(item.title ? 'Bez werdyktu' : 'Brak w katalogu');
      const shelf = item.shelf != null ? `półka ${escapeHtml(money(item.shelf))}` : 'bez ceny';
      const worth = item.estimate != null ? ` · wycena ${escapeHtml(money(item.estimate))}` : '';
      const title = escapeHtml(item.title || item.isbn);
      const take = !live ? '' : `<button class="button${item.take ? ' primary' : ''}" type="button" data-hunter-take="${isbn}" aria-pressed="${item.take ? 'true' : 'false'}" aria-label="Biorę: ${title}">Biorę</button>`;
      return `<li class="hunter-series-row${item.take ? ' is-taken' : ''}"><div class="hunter-series-verdict is-${tone}"><strong>${head}</strong></div><div class="hunter-series-main"><b>${title}</b><small>${shelf}${worth}</small>${repeats}</div>${take}</li>`;
    })
    .join('');
}
