// "Łowca": a book in hand (shop, fair), checked by ISBN against the catalogue through /api/hunter.
// The server answers from the catalogue only; this view shows the verdict on the shelf price, the
// valuation, how fast the edition sells and what is listed now. Render functions are pure.
import { plural, valuationRange, zl } from '../core/valuation.js';

const VERDICT_STYLE = {
  warto: { tone: 'good', icon: '✔', text: 'Warto brać' },
  raczej_tak: { tone: 'good', icon: '✔', text: 'Raczej tak' },
  granica: { tone: 'warn', icon: '!', text: 'Na granicy' },
  drogo: { tone: 'bad', icon: '✖', text: 'Drogo' },
};
const VERDICT_FALLBACK = { tone: 'warn', icon: '!', text: 'Ocena ceny' };
const LEVEL_LABELS = { fast: 'szybko', normal: 'normalnie', slow: 'wolno' };
const CAUTIONS = {
  no_valuation: 'Brak wiarygodnej wyceny tej książki — za mało ofert tego wydania, więc nie da się ocenić ceny z półki.',
  low_confidence: 'Wycena jest niepewna (mało obserwacji) — traktuj werdykt tylko orientacyjnie.',
};

/** Shelf price typed by the user ("15", "15,50") to the query value; null when empty or not positive. */
export function shelfPriceParam(text) {
  const value = Number(String(text ?? '').trim().replace(',', '.'));
  return Number.isFinite(value) && value > 0 ? String(text).trim().replace('.', ',') : null;
}

export function hunterUrl(isbn, priceText) {
  const price = shelfPriceParam(priceText);
  return `/api/hunter?isbn=${encodeURIComponent(String(isbn ?? '').trim())}${price ? `&price=${encodeURIComponent(price)}` : ''}`;
}

/** "28% szans na sprzedaż w 30 dni · schodzi szybko · zwykle ~57 dni"; empty without data. */
export function huntLiquidityLabel(liquidity) {
  if (!liquidity) return '';
  const level = LEVEL_LABELS[liquidity.level];
  const days = liquidity.medianDays == null ? '' : liquidity.medianDays >= 365 ? 'zwykle ponad rok' : `zwykle ~${liquidity.medianDays} dni`;
  return [`${Math.round((liquidity.chance ?? 0) * 100)}% szans na sprzedaż w 30 dni`, level ? `schodzi ${level}` : '', days].filter(Boolean).join(' · ');
}

function verdictMarkup(result, escapeHtml) {
  const verdict = result.verdict;
  if (!verdict) {
    return result.price != null
      ? ''
      : '<p class="hunter-hint">Wpisz cenę z półki, aby dostać werdykt.</p>';
  }
  const style = VERDICT_STYLE[verdict.verdict] || VERDICT_FALLBACK;
  const percent = Math.round(verdict.ratio * 100);
  return `<div class="hunter-verdict is-${style.tone}" role="status"><span class="hunter-verdict-icon" aria-hidden="true">${style.icon}</span><div><strong>${escapeHtml(style.text)}</strong><small>${escapeHtml(verdict.label)} · cena to ${percent}% wyceny</small></div></div>`;
}

/** HTML of one lookup result; every outside string goes through escapeHtml. */
export function hunterResultMarkup(result, { escapeHtml, money }) {
  if (!result || result.found === undefined) return '';
  if (!result.found) {
    return result.reason === 'invalid_isbn'
      ? '<p class="hunter-message is-bad" role="alert">To nie wygląda na ISBN.</p>'
      : '<p class="hunter-message is-warn" role="status">Tej książki nie ma w katalogu — dodaj ISBN w Weryfikacji.</p>';
  }
  const { edition, value, liquidity, listed } = result;
  const authors = (edition.authors || []).join(', ');
  const meta = [authors, edition.publisher, edition.year].filter((part) => part != null && part !== '').map((part) => escapeHtml(part)).join(' · ');
  const worth = value
    ? `<p class="hunter-fact"><span>Wycena</span><b>${escapeHtml(zl(value.estimate))}</b> <small>(${escapeHtml(valuationRange(value))}) · wiarygodność ${escapeHtml(value.confidenceLabel || value.confidence)}</small></p>`
    : '<p class="hunter-fact"><span>Wycena</span><b>brak</b></p>';
  const chance = huntLiquidityLabel(liquidity);
  const count = listed?.count ?? 0;
  const live = count
    ? `${count} ${plural(count, 'oferta', 'oferty', 'ofert')}, najtańsza ${escapeHtml(money(listed.cheapest))}`
    : 'brak ofert';
  const caution = CAUTIONS[result.caution] ? `<p class="hunter-message is-warn">${escapeHtml(CAUTIONS[result.caution])}</p>` : '';
  return `<article class="hunter-card">${verdictMarkup(result, escapeHtml)}${caution}<h3>${escapeHtml(edition.title)}</h3><p class="hunter-meta">${meta}</p>${worth}<p class="hunter-fact"><span>Sprzedaż</span>${escapeHtml(chance || 'brak danych')}</p><p class="hunter-fact"><span>Teraz w ofertach</span>${live}</p></article>`;
}

export function installHunter({ $, json, escapeHtml, money }) {
  const form = $('#hunterForm');
  if (!form) return { focus: () => {} };
  const isbn = $('#hunterIsbn');
  const price = $('#hunterPrice');
  const out = $('#hunterResult');
  let serial = 0;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!isbn.value.trim()) {
      out.innerHTML = '<p class="hunter-message is-bad" role="alert">Wpisz ISBN książki.</p>';
      isbn.focus();
      return;
    }
    const request = ++serial;
    out.innerHTML = '<p class="hunter-hint" role="status">Sprawdzanie…</p>';
    try {
      const result = await json(hunterUrl(isbn.value, price.value));
      if (request !== serial) return;
      out.innerHTML = hunterResultMarkup(result, { escapeHtml, money });
    } catch {
      if (request !== serial) return;
      out.innerHTML = '<p class="hunter-message is-bad" role="alert">Nie udało się sprawdzić książki — spróbuj ponownie.</p>';
    }
    // Ready for the next book: the ISBN is selected, the price stays for books at the same price.
    isbn.select();
  });
  return { focus: () => isbn.focus() };
}
