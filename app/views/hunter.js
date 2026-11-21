// "Łowca": a book in hand (shop, fair), checked by ISBN against the catalogue through /api/hunter.
// The server answers from the catalogue only; this view shows the verdict on the shelf price, the
// valuation, how fast the edition sells and what is listed now. Render functions are pure.
import { plural, valuationRange, zl } from '../core/valuation.js';
import { recordSessionPurchase } from './stock.js';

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
  // No sales of its own for this edition: say "brak danych" instead of a made-up 0%.
  if (!liquidity || liquidity.basis === 'market' || (liquidity.sales === 0 && !(liquidity.live > 0))) return '';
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

// --- Shop session: a series of checks kept as a list with a running total (price against valuation only).
export const SESSION_KEY = 'bookflip.hunterSession.v1';
export const SESSION_LIMIT = 200;

/** Shelf price text ("15,50") to integer grosze; null when empty or not positive. */
export function shelfGrosze(text) {
  const param = shelfPriceParam(text);
  return param ? Math.round(Number(param.replace(',', '.')) * 100) : null;
}

/** Session row from a lookup result; null for an invalid ISBN (nothing to keep). */
export function sessionItemFromResult(result, typedIsbn, priceText) {
  if (!result || result.found === undefined || (!result.found && result.reason === 'invalid_isbn')) return null;
  const isbn = String(result.isbn || typedIsbn || '').trim();
  if (!isbn) return null;
  const found = result.found === true;
  return {
    isbn,
    title: found ? result.edition?.title || null : null,
    shelf: result.price ?? shelfGrosze(priceText),
    estimate: found && Number.isFinite(result.value?.estimate) ? result.value.estimate : null,
    verdict: found ? result.verdict?.verdict || null : null,
    take: false,
  };
}

/** Add a row, or refresh the one with the same ISBN (keeps its place and its "Biorę"); capped at the limit. */
export function upsertSessionItem(items, item) {
  const list = Array.isArray(items) ? items : [];
  const at = list.findIndex((entry) => entry.isbn === item.isbn);
  if (at >= 0) return list.map((entry, index) => (index === at ? { ...item, take: entry.take, bought: entry.bought === true } : entry));
  return [...list, item].slice(-SESSION_LIMIT);
}

/** Marks rows (by ISBN) as put in the stock register, or clears it after an undo. */
export function markSessionBought(items, isbns, bought = true) {
  const set = new Set(isbns);
  return (items || []).map((entry) => (set.has(entry.isbn) ? { ...entry, bought } : entry));
}

/** ISBNs of the rows picked with "Biorę" that are not in the stock register yet. */
export function sessionToBuy(items) {
  return (items || []).filter((entry) => entry.take && !entry.bought).map((entry) => entry.isbn);
}

export function removeSessionItem(items, isbn) {
  return (items || []).filter((entry) => entry.isbn !== isbn);
}

export function toggleSessionTake(items, isbn) {
  return (items || []).map((entry) => (entry.isbn === isbn ? { ...entry, take: !entry.take } : entry));
}

/** Count, picked count, shelf total and valuation total of the picked rows (valuation only where one exists). */
export function sessionTotals(items) {
  const list = items || [];
  const picked = list.filter((entry) => entry.take);
  const sum = (rows, key) => rows.reduce((total, entry) => total + (Number.isFinite(entry[key]) ? entry[key] : 0), 0);
  const valued = picked.filter((entry) => Number.isFinite(entry.estimate));
  return {
    count: list.length,
    picked: picked.length,
    shelfTotal: sum(picked, 'shelf'),
    estimateTotal: sum(valued, 'estimate'),
    withoutEstimate: picked.length - valued.length,
  };
}

export function serializeSession(items) {
  return JSON.stringify((items || []).slice(-SESSION_LIMIT));
}

/** Rows from stored text; a broken value or wrong shapes give an empty or cleaned list, never a throw. */
export function parseSession(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const seen = new Set();
  const rows = [];
  for (const raw of data) {
    if (!raw || typeof raw !== 'object' || typeof raw.isbn !== 'string' || !raw.isbn || seen.has(raw.isbn)) continue;
    seen.add(raw.isbn);
    rows.push({
      isbn: raw.isbn,
      title: typeof raw.title === 'string' && raw.title ? raw.title : null,
      shelf: Number.isFinite(raw.shelf) ? raw.shelf : null,
      estimate: Number.isFinite(raw.estimate) ? raw.estimate : null,
      verdict: typeof raw.verdict === 'string' ? raw.verdict : null,
      take: raw.take === true,
      ...(raw.bought === true ? { bought: true } : {}),
    });
  }
  return rows.slice(-SESSION_LIMIT);
}

/** Session rows; newest first. Outside strings through escapeHtml. */
export function sessionListMarkup(items, { escapeHtml, money }) {
  return [...(items || [])]
    .reverse()
    .map((entry) => {
      const style = entry.verdict ? VERDICT_STYLE[entry.verdict] || VERDICT_FALLBACK : null;
      const tone = style ? style.tone : 'neutral';
      const verdict = style
        ? `<span class="hunter-chip is-${tone}"><span aria-hidden="true">${style.icon}</span> ${escapeHtml(style.text)}</span>`
        : `<span class="hunter-chip is-neutral">${escapeHtml(entry.title ? 'Bez werdyktu' : 'Brak w katalogu')}</span>`;
      const label = escapeHtml(entry.title || entry.isbn);
      const isbn = escapeHtml(entry.isbn);
      const shelf = entry.shelf != null ? escapeHtml(money(entry.shelf)) : 'bez ceny';
      const worth = entry.estimate != null ? ` · wycena ${escapeHtml(money(entry.estimate))}` : '';
      const buy = entry.bought
        ? '<span class="hunter-chip is-good">W zapasie</span>'
        : entry.take
          ? `<button class="button" type="button" data-hunter-bought="${isbn}" title="Dodaje tę sztukę do zapasu jako kupioną">Kupiłem</button>`
          : '';
      return `<li class="hunter-session-row${entry.take ? ' is-taken' : ''}"><div class="hunter-session-main"><strong>${label}</strong><small>${entry.title ? `${isbn} · ` : ''}półka ${shelf}${worth}</small>${verdict}</div><div class="hunter-session-actions"><button class="button${entry.take ? ' primary' : ''}" type="button" data-hunter-take="${isbn}" aria-pressed="${entry.take ? 'true' : 'false'}">Biorę</button>${buy}<button class="button" type="button" data-hunter-remove="${isbn}" aria-label="Usuń z sesji: ${label}">Usuń</button></div></li>`;
    })
    .join('');
}

/** Sticky total: counts and shelf price against valuation, no costs or profit. */
export function sessionBarMarkup(items, { escapeHtml, money }) {
  const totals = sessionTotals(items);
  const missing = totals.withoutEstimate
    ? ` <small>(${totals.withoutEstimate} ${plural(totals.withoutEstimate, 'książka', 'książki', 'książek')} bez wyceny)</small>`
    : '';
  return `<span>${totals.count} ${plural(totals.count, 'książka', 'książki', 'książek')}</span><span>Biorę: <b>${totals.picked}</b></span><span>Półka: <b>${escapeHtml(money(totals.shelfTotal))}</b></span><span>Wycena: <b>${escapeHtml(money(totals.estimateTotal))}</b>${missing}</span>`;
}

/** The bar button: all picked rows not yet in the stock; empty when there is none. */
export function sessionBuyMarkup(items) {
  const count = sessionToBuy(items).length;
  return count ? `<button class="button primary" type="button" data-hunter-buy-all>Kupiłem zaznaczone (${count})</button>` : '';
}

function loadSession() {
  try {
    return parseSession(localStorage.getItem(SESSION_KEY));
  } catch {
    return [];
  }
}

function saveSession(items) {
  try {
    localStorage.setItem(SESSION_KEY, serializeSession(items));
  } catch {
    /* storage unavailable: the session lives until the page is closed */
  }
}

export function installHunter({ $, json, escapeHtml, money, toast = () => {} }) {
  const form = $('#hunterForm');
  if (!form) return { focus: () => {} };
  const isbn = $('#hunterIsbn');
  const price = $('#hunterPrice');
  const out = $('#hunterResult');
  const sessionBox = $('#hunterSession');
  const sessionList = $('#hunterSessionList');
  const sessionBar = $('#hunterSessionBar');
  let session = loadSession();
  let serial = 0;
  const renderSession = () => {
    if (!sessionBox) return;
    sessionBox.hidden = session.length === 0;
    sessionList.innerHTML = sessionListMarkup(session, { escapeHtml, money });
    sessionBar.innerHTML = sessionBarMarkup(session, { escapeHtml, money }) + sessionBuyMarkup(session);
  };
  const setSession = (next) => {
    session = next;
    saveSession(session);
    renderSession();
  };
  let buying = false;
  async function buy(isbns) {
    if (buying || !isbns.length) return;
    buying = true;
    try {
      const result = await recordSessionPurchase({
        json,
        toast,
        isbns,
        onUndone: (undone) => setSession(markSessionBought(session, undone, false)),
      });
      // Rows that became copies are marked; skipped ones stay picked (they can be fixed in the queue).
      if (result?.created?.length) setSession(markSessionBought(session, result.created.map((entry) => entry.isbn)));
    } finally {
      buying = false;
    }
  }
  sessionBar?.addEventListener('click', (event) => {
    if (event.target.closest('[data-hunter-buy-all]')) void buy(sessionToBuy(session));
  });
  sessionList?.addEventListener('click', (event) => {
    const bought = event.target.closest('[data-hunter-bought]');
    if (bought) {
      void buy([bought.dataset.hunterBought]);
      return;
    }
    const take = event.target.closest('[data-hunter-take]');
    const remove = event.target.closest('[data-hunter-remove]');
    if (take) setSession(toggleSessionTake(session, take.dataset.hunterTake));
    else if (remove) setSession(removeSessionItem(session, remove.dataset.hunterRemove));
    else return;
    // Re-rendering drops focus; hand it back to the same control when it still exists.
    const key = (take || remove).dataset.hunterTake || (take || remove).dataset.hunterRemove;
    const attr = take ? 'data-hunter-take' : 'data-hunter-remove';
    sessionList.querySelector(`[${attr}="${CSS.escape(key)}"]`)?.focus();
  });
  $('#hunterSessionReset')?.addEventListener('click', () => {
    if (session.length && !confirm('Wyczyścić całą sesję w sklepie?')) return;
    setSession([]);
    isbn.focus();
  });
  renderSession();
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
      const item = sessionItemFromResult(result, isbn.value, price.value);
      if (item) setSession(upsertSessionItem(session, item));
    } catch {
      if (request !== serial) return;
      out.innerHTML = '<p class="hunter-message is-bad" role="alert">Nie udało się sprawdzić książki — spróbuj ponownie.</p>';
    }
    // Ready for the next book: the ISBN is selected, the price stays for books at the same price.
    isbn.select();
  });
  return { focus: () => isbn.focus() };
}
