import { mountOfferAssignment } from './offer-assignment.js';
import {statusLabel,markDirty,hasUnsavedChanges,confirmDiscard,watchForm} from '../core/ux.js';
import { safeOfferHref , availabilityLabel, availabilityBadge, dateMarkup } from '../core/formatters.js';
import { groszeToZloty, moneyFromZloty } from '../core/formatters.js';
import { isWatchedOffer, mountOfferWorkspace, loadOfferWorkspace, allSavedOfferNotes, readOfferNotes } from './offer-workspace.js';
import { confirmDialog, noticeDialog } from '../core/dialogs.js';
import { coverMarkup, tidyOfferTitle } from '../core/bibliography.js';
import { createRejectRule } from './reject-rule.js';
import { offerRejectMarkup } from './offer-reject.js';
import { offerWorthMarkup } from './offer-worth.js';
const tradingMode = () => document.body.classList.contains('trading-mode');
// What the source said about the copy and the listing; only what it actually gave.
const CONDITION_LABELS = { new: 'nowa', very_good: 'bardzo dobra', good: 'dobra', satisfactory: 'zadowalająca' };
export function observationFacts(offer, { money, date, escapeHtml }) {
  const facts = [];
  if (offer.condition || CONDITION_LABELS[offer.conditionClass])
    facts.push(['Stan', offer.condition || CONDITION_LABELS[offer.conditionClass]]);
  if (offer.buyerFee != null) facts.push(['Opłata kupującego', money(offer.buyerFee)]);
  if (offer.shippingCost != null) facts.push(['Dostawa', offer.shippingCost === 0 ? 'bezpłatna' : 'od ' + money(offer.shippingCost)]);
  if (offer.sellerName || offer.sellerBusiness != null)
    facts.push(['Sprzedawca', offer.sellerName || (offer.sellerBusiness ? 'firma' : 'osoba prywatna')]);
  if (offer.photoCount != null) facts.push(['Zdjęcia', String(offer.photoCount)]);
  if (offer.listedAt) facts.push(['Wystawiona', (offer.listedAtText ? 'ok. ' : '') + date(offer.listedAt)]);
  if (offer.favouriteCount != null) facts.push(['Polubienia', String(offer.favouriteCount)]);
  if (offer.sourceAvailability) facts.push(['Dostępność w sklepie', offer.sourceAvailability === 'PRE_SALE' ? 'przedsprzedaż' : offer.sourceAvailability === 'IN_24_H' ? 'wysyłka w 24 h' : offer.sourceAvailability]);
  return facts.map(([label, value]) => `<span><b>${escapeHtml(label)}</b><small>${escapeHtml(value)}</small></span>`).join('');
}

const STATUS_LABELS = { seen: 'w wynikach skanu', not_seen: 'brak w pełnym skanie', available: 'sprawdzona: dostępna', reserved: 'sprawdzona: zarezerwowana', sold: 'sprawdzona: sprzedana', unavailable: 'sprawdzona: usunięta', unknown: 'sprawdzona: stan nieczytelny' };
const RELIST_REASONS = { same_seller_title: 'ten sam sprzedawca i tytuł', same_seller_isbn: 'ten sam sprzedawca i ISBN', manual: 'wskazane ręcznie' };
// When the listing sold (an interval, not a moment), its earlier / later copies and its status history.
export function listingHistoryMarkup(offer, { money, date, escapeHtml }) {
  const parts = [];
  const window = offer.saleWindow;
  if (window?.to)
    parts.push(`<p class="sale-window"><b>Sprzedana</b> ${window.from ? 'między ' + escapeHtml(date(window.from)) + ' a ' : 'przed '}${escapeHtml(date(window.to))}${window.from ? '' : ' (wcześniejszej obserwacji brak)'}</p>`);
  const link = (row, label) =>
    `<li>${label}: <a href="${escapeHtml(row.url)}" target="_blank" rel="noreferrer">${escapeHtml(row.title)}</a> · ${money(row.price)} · od ${escapeHtml(date(row.firstSeenAt))} <small>(${escapeHtml(RELIST_REASONS[row.reason] || row.reason)}${row.status === 'undone' ? ', rozłączone' : ''})</small>${row.status === 'active' && row.undoId ? ` <button class="link-button" type="button" data-relist-undo="${escapeHtml(row.undoId)}">To różne ogłoszenia</button>` : ''}</li>`;
  const previous = (offer.relists?.previous || []).map((row) => link({ ...row, undoId: offer.id }, 'Wcześniej wystawiona jako'));
  const next = (offer.relists?.next || []).map((row) => link({ ...row, undoId: row.offerId }, 'Wystawiona ponownie jako'));
  if (previous.length || next.length)
    parts.push(`<ul class="relist-links">${[...previous, ...next].join('')}</ul><p class="inline-note">Ponowne wystawienie nie jest sprzedażą. Powiązanie jest automatyczne; nic nie zostało przez nie odrzucone.</p>`);
  const history = offer.statusHistory || [];
  if (history.length)
    parts.push(`<details class="detail-disclosure"><summary>Historia stanów (${history.length})</summary><div class="price-list">${history.map((row) => `<span><small>${escapeHtml(date(row.observedAt))}</small><b>${escapeHtml(STATUS_LABELS[row.status] || row.status)}</b></span>`).join('')}</div></details>`);
  return parts.length ? `<section class="detail-section listing-history">${parts.join('')}</section>` : '';
}

// Titles that list several books ("A + B + C", "zestaw", "tomy 1-4"): the set action is offered first.
function looksLikeSet(title) {
  const text = String(title ?? '').toLowerCase();
  return /\p{L}\s*\+\s*\p{L}/u.test(text) || /\b(?:zestaw|komplet|pakiet|kolekcja)\b|\b\d{1,3}\s*(?:tomy|tomów|książki|książek|części|szt)\b|\btomy?\s*\d{1,3}\s*[-–]\s*\d{1,3}\b/u.test(text);
}
// Two separate facts: is the listing still up, and did identification place it in the catalogue.
function drawerPills(offer, active) {
  const esc = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const listing = availabilityBadge(offer);
  const job = offer.identificationJob?.status;
  const identification = active ? 'W katalogu' : job === 'completed' ? 'Bez przypisania' : statusLabel(job);
  const tone = active ? 'success' : job === 'review_required' ? 'pending' : ['failed', 'retry_wait'].includes(job) ? 'warning' : 'neutral';
  return `<span class="status-pill ${listing.tone}" title="Stan ogłoszenia">${esc(listing.label)}</span> <span class="status-pill ${tone}" title="Stan identyfikacji">${esc(identification)}</span>`;
}
/**
 * One name for an offer's state in the phone list, the desktop table and the drawer:
 * in the catalogue, rejected, still being identified, or waiting for the operator's decision.
 */
function offerState(item, matched) {
  if (matched) return { label: matched.method === 'manual' ? 'W katalogu · ręcznie' : 'W katalogu', tone: 'success' };
  if (item.rejected) return { label: 'Odrzucona', tone: 'neutral' };
  const job = item.identification?.status;
  if (job === 'completed') return { label: 'Bez przypisania', tone: 'neutral' };
  if (['queued', 'running'].includes(job)) return { label: statusLabel(job), tone: 'neutral' };
  if (['retry_wait', 'failed'].includes(job)) return { label: statusLabel(job), tone: 'warning' };
  // The usual state of a fresh offer: quiet. The warning colour is kept for exceptions (errors, retries).
  return { label: 'Wymaga decyzji', tone: 'pending' };
}
// offers workspace, preserving existing behavior while isolating its implementation.
export function createOffersView({ state, $, $$, json, money, date, escapeHtml, allOffers, bookFor, showView, priceStats, onFiltersChange, toast, onAssignmentChanged }) {
  const rejectRule = createRejectRule({ json, toast, escapeHtml, money });
let drawerSerial=0;
let drawerTrigger=null;
let workspaceLoading = null;
function ensureWorkspaceLoaded() {
  if (!workspaceLoading) workspaceLoading = loadOfferWorkspace(json)
    .then(() => { renderOffers(); })
    .catch(error => { workspaceLoading = null; throw error; });
  return workspaceLoading;
}
function ensureWatchFilter() {
  const parent = document.querySelector('#legacyImportActions');
  if(!parent || parent.querySelector('#offerLegacyImport')) return;
  const importButton = document.createElement('button');
  importButton.type = 'button';
  importButton.id='offerLegacyImport';
  importButton.hidden=Object.keys(readOfferNotes()).length===0;
  importButton.className = 'button secondary compact';
  importButton.textContent = 'Importuj lokalne notatki';
  importButton.addEventListener('click', async () => {
    if (!(await confirmDialog('Przenieść lokalne notatki do SQLite? Istniejące wpisy w bazie zostaną pominięte.', { title: 'Import notatek', confirmLabel: 'Importuj' }))) return;
    importButton.disabled = true;
    let imported = 0, skipped = 0, missing = 0, invalid = 0;
    try {
      const old = readOfferNotes();
      const entries = Object.entries(old).map(([offerId, entry]) => ({
        offerId,
        record: {
          watched: Boolean(entry?.watched),
          status: ['watching','check','negotiating','bought','rejected'].includes(entry?.status)
            ? entry.status : 'watching',
          targetPrice: Number.isFinite(entry?.targetPrice) && entry.targetPrice >= 0
            ? entry.targetPrice : null,
          note: String(entry?.note || '').slice(0, 2000),
        },
      }));
      for (let index = 0; index < entries.length; index += 10) {
        const outcome = await json('/api/offer-workspace/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ entries: entries.slice(index, index + 10) }),
        });
        imported += outcome.imported;
        skipped += outcome.skipped;
        missing += outcome.missing;
        invalid += outcome.invalid;
      }
      await loadOfferWorkspace(json);
      renderOffers();
      await noticeDialog(`Import: ${imported} zapisanych, ${skipped} bez zmian, ${missing} nieistniejących ofert, ${invalid} błędnych wpisów. Dane przeglądarki zachowano.`, { title: 'Import notatek' });
    } catch (error) {
      await noticeDialog('Import nie został ukończony: ' + error.message + '. Dane przeglądarki zachowano.', { title: 'Import nie powiódł się' });
    }
    finally {importButton.disabled=false;}
  });
  parent.append(importButton);
}
function filteredOffers() {
  // Filters, ordering and pagination are applied once, across the full database.
  return [...allOffers()];
}

function renderOffers() {
  ensureWatchFilter();
  void ensureWorkspaceLoaded().catch(()=>{});
  if (!state.history) return;
  const rows = filteredOffers(),
    pages = Math.max(1, Math.ceil(state.catalogPages.offers.total / state.pageSize));
  state.offerPage = Math.min(state.offerPage, pages);
  const start = (state.offerPage - 1) * state.pageSize,
    pageRows = rows;
  $('#offerTotal').textContent = `${state.catalogPages.offers.total} pasujących ofert`;
  const mobile = $('#offersMobileList');
  if (mobile) {
    mobile.innerHTML =
      pageRows
        .map((item) => {
          const match =
            item.match ||
            (item.bookId
              ? { workTitle: bookFor(item.bookId)?.title, method: item.linkMode }
              : null);
          const title = tidyOfferTitle(item.title || item.originalTitle);
          const status = tradingMode() && item.purchaseStatus ? statusLabel(item.purchaseStatus) : offerState(item, match).label;
          return `<button class="mobile-offer offer-card" data-mobile-offer-id="${escapeHtml(item.id)}" type="button">${coverMarkup(item.image, title, { size: 'sm', escapeHtml })}<span class="mobile-offer-copy"><strong>${escapeHtml(title)}</strong><small><span class="source-dot" data-source="${escapeHtml(item.source)}"></span>${escapeHtml(item.source)} · ${escapeHtml(item.observedIsbn || item.isbn || 'ISBN nieznany')} · wykryta ${dateMarkup(item.firstSeenAt || item.lastSeenAt)}${(() => { const badge = availabilityBadge(item); return badge.tone === 'success' ? '' : ' · <b class="offer-gone">' + escapeHtml(badge.label) + '</b>'; })()}</small>${match?.workTitle ? `<small class="offer-match">↳ ${escapeHtml(match.workTitle)}</small>` : ''}</span><span class="mobile-offer-price"><b>${money(item.currentPrice)}</b><small class="status-tag ${{ success: 'is-good', warning: 'is-warn', neutral: '' }[offerState(item, match).tone]}">${tradingMode() && item.targetReached ? 'Cena docelowa · ' : ''}${escapeHtml(status)}</small></span></button>`;
        })
        .join('') || '<div class="empty-detail">Brak ofert zgodnych z filtrami.</div>';
    mobile
      .querySelectorAll('[data-mobile-offer-id]')
      .forEach((b) => b.addEventListener('click', () => openOfferDrawer(b.dataset.mobileOfferId)));
  }
  $('#offersTableBody').innerHTML = pageRows.length
    ? pageRows
        .map((offer) => {
          const matched =
            offer.match ||
            (offer.bookId
              ? { workTitle: bookFor(offer.bookId)?.title, method: offer.linkMode }
              : null);
          const offerStatus = offerState(offer, matched);
          return `<tr data-open-offer="${escapeHtml(offer.id)}"><td><span class="offer-cell">${coverMarkup(offer.image, offer.title || offer.originalTitle, { size: 'xs', escapeHtml })}<span><button class="link-button offer-title" title="${escapeHtml([offer.title || offer.originalTitle, ...(offer.matchedQueries || [])].join(' · '))}" type="button" data-offer-id="${escapeHtml(offer.id)}">${escapeHtml(tidyOfferTitle(offer.title || offer.originalTitle))}</button><span class="offer-subtitle">${escapeHtml(offer.matchedQueries?.join(', ') || '')}</span></span></span></td><td>${escapeHtml(offer.source)}</td><td class="offer-price-cell">${money(offer.currentPrice)}${offer.targetReached ? ' ✓ próg' : ''}</td><td>${escapeHtml(offer.observedIsbn || offer.isbn || '—')}</td><td>${matched?.workId ? `<button type="button" class="link-button offer-book" data-open-work="${escapeHtml(matched.workId)}" title="Strona książki">${escapeHtml(matched.workTitle || matched.editionTitle)}</button>` : escapeHtml(matched?.workTitle || matched?.editionTitle || '—')}</td><td>${tradingMode() ? `<strong>${escapeHtml(statusLabel(offer.purchaseStatus))}</strong><br>` : ''}<span class="status-pill ${offerStatus.tone === 'warning' ? 'warning' : 'neutral'}">${escapeHtml(offerStatus.label)}</span><br><span class="status-pill ${availabilityBadge(offer).tone === 'warning' ? 'warning' : 'neutral'}" title="Stan ogłoszenia">${escapeHtml(availabilityBadge(offer).label)}</span></td><td>${dateMarkup(offer.firstSeenAt || offer.lastSeenAt)}</td></tr>`;
        })
        .join('')
    : '<tr><td colspan="7" class="empty-cell">Brak ofert zgodnych z filtrami.</td></tr>';
  // The assignment opens the book page (editions, every offer of the book, prices over time).
  $('#offersTableBody').querySelectorAll('[data-open-work]').forEach((button) => button.addEventListener('click', () => document.dispatchEvent(new CustomEvent('bookflip-open-work', { detail: { workId: button.dataset.openWork } }))));
  $('#offersTableBody').querySelectorAll('[data-open-offer]').forEach(row => row.addEventListener('click', event => {
    if (!event.target.closest('button, a')) openOfferDrawer(row.dataset.openOffer);
  }));
  const activeSort = $('#offerSort').value;
  document.querySelectorAll('#view-offers [data-offer-sort]').forEach((button) => {
    const isActive = activeSort === button.dataset.offerSort || activeSort === button.dataset.offerSortReverse;
    button.classList.toggle('active', isActive);
    button.setAttribute('aria-label', button.textContent.trim() + (isActive ? ' — aktywne sortowanie' : ' — kliknij, aby sortować'));
    button.closest('th')?.setAttribute('aria-sort', !isActive ? 'none' :
      ['newest', 'title-desc', 'source-desc', 'price-desc'].includes(activeSort) ? 'descending' : 'ascending');
    const arrow = button.querySelector('.offer-sort-arrow');
    if (arrow) arrow.textContent = isActive
      ? (['newest', 'title-desc', 'source-desc', 'price-desc'].includes(activeSort) ? '↓' : '↑')
      : '↕';
  });
  $('#offerPageLabel').textContent = `Strona ${state.offerPage} z ${pages}`;
  $('#offerPrev').disabled = state.offerPage <= 1;
  $('#offerNext').disabled = state.offerPage >= pages;
  $$('[data-offer-id]').forEach((button) =>
    button.addEventListener('click', () => openOfferDrawer(button.dataset.offerId)),
  );
}

function priceEvidenceMarkup(offer) {
  const observations = Array.isArray(offer.priceHistory) ? offer.priceHistory : [];
  const stats = priceStats(observations.map((item) => item.price));
  const fields = [
    ['Obserwacje cen', String(stats?.count ?? 0)],
    ['Minimum historyczne', stats ? money(stats.min) : 'brak danych'],
    ['Mediana obserwacji', stats ? money(stats.median) : 'brak danych'],
  ];
  return `<section class="detail-section"><h4>Dowody cenowe</h4><div class="edition-price-summary">${fields.map(([name, value]) => `<div><small>${name}</small><strong>${value}</strong></div>`).join('')}</div><details class="detail-disclosure"><summary>Jak interpretować historię cen?</summary><p class="inline-note">Obserwacje dotyczą tego ogłoszenia, nie całego rynku. Wielokrotne odczyty tej samej ceny nie są niezależnymi transakcjami. Brak podstaw do wyliczenia wiarygodnego ROI.</p></details></section>`;
}

function scenarioCalculatorMarkup(offer) {
  const askingPrice = groszeToZloty(offer.currentPrice);
  return `<details class="detail-section scenario-calculator trading-only"><summary>Kalkulator scenariusza odsprzedaży</summary><details class="detail-disclosure"><summary>Założenia kalkulatora</summary><p class="inline-note">To tylko własne założenia. Cena ogłoszenia nie potwierdza możliwości zakupu, a wyliczenia nie są wyceną rynkową.</p></details><div class="scenario-fields"><label>Planowana cena zakupu (zł)<input id="scenarioPurchase" type="number" min="0" step="0.01" inputmode="decimal" value="${Number.isFinite(askingPrice) && askingPrice >= 0 ? askingPrice : ''}" placeholder="Podaj cenę"></label><label>Dostawa (zł)<input id="scenarioShipping" type="number" min="0" step="0.01" inputmode="decimal" placeholder="Podaj koszt"></label><label>Inne koszty (zł)<input id="scenarioOther" type="number" min="0" step="0.01" inputmode="decimal" placeholder="Prowizje, opłaty"></label><label>Zakładana cena odsprzedaży (zł)<input id="scenarioResale" type="number" min="0" step="0.01" inputmode="decimal" placeholder="Twoje założenie"></label></div><output id="scenarioResult" class="scenario-result">Uzupełnij wszystkie pola, aby obliczyć hipotetyczny wynik przed podatkiem.</output><label class="field"><span>Faktyczna cena zakupu (zł, po zakupie)</span><input id="scenarioActualPurchase" type="number" min="0" step="0.01" inputmode="decimal"></label><button type="button" class="button secondary" id="saveScenario">Zapisz scenariusz i koszt zakupu</button><p id="scenarioSaveStatus" role="status"></p></details>`;
}
function calculateScenario() {
  const ids = ['scenarioPurchase', 'scenarioShipping', 'scenarioOther', 'scenarioResale'];
  const inputs = ids.map((id) => $('#' + id));
  const result = $('#scenarioResult');
  if (!result) return;
  if (inputs.some((input) => !input || input.value.trim() === '')) {
    result.textContent =
      'Uzupełnij wszystkie pola, aby obliczyć hipotetyczny wynik przed podatkiem.';
    return;
  }
  const values = inputs.map((input) => Number(input.value));
  if (values.some((value) => !Number.isFinite(value) || value < 0)) {
    result.textContent = 'Wpisz poprawne kwoty nieujemne.';
    return;
  }
  const [purchase, shipping, other, resale] = values;
  const cost = purchase + shipping + other,
    profit = resale - cost;
  if (!Number.isFinite(cost) || !Number.isFinite(profit)) {
    result.textContent = 'Kwoty są poza dopuszczalnym zakresem.';
    return;
  }
  const roi = cost > 0 ? (profit / cost) * 100 : null;
  result.textContent = `Hipotetyczny pełny koszt: ${moneyFromZloty(cost)} · wynik: ${moneyFromZloty(profit)} · ROI: ${roi !== null && Number.isFinite(roi) ? roi.toFixed(1) + '%' : 'nieobliczalne przy koszcie 0'}. Przed podatkiem, bez gwarancji sprzedaży.`;
}

// Returns true when closed immediately. With unsaved changes it asks first and, once the user
// agrees, closes the drawer and runs `after`; returns false in the meantime.
function closeOfferDrawer(after) {
  if(hasUnsavedChanges()) { void confirmDiscard().then(ok=>{ if(ok&&closeOfferDrawer(after)&&after) after(); }); return false; }
  drawerSerial++;
  $('#offerDrawer').hidden=true;$('#drawerBackdrop').hidden=true;
  document.querySelector('.app-shell').inert=false;drawerTrigger?.focus();return true;
}
$('#drawerBackdrop')?.addEventListener('click',closeOfferDrawer);
$('#offerDrawer')?.addEventListener('keydown',event=>{
  if(event.key==='Escape') {event.preventDefault();closeOfferDrawer();}
  if(event.key==='Tab') {
    const controls=[...$('#offerDrawer').querySelectorAll('button:not(:disabled),a[href],input,select,textarea,[tabindex="0"]')].filter(item=>item.getClientRects().length);
    const first=controls[0],last=controls.at(-1);
    if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
    else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
  }
});
// Re-render after an assignment change without the unsaved-changes prompt.
async function openOfferDrawerAgain(id) { drawerSerial++; return openOfferDrawer(id); }
async function openOfferDrawer(id) {
  if(!await confirmDiscard()) return;
  const serial=++drawerSerial;
  drawerTrigger=document.activeElement;
  $('#offerDrawer').hidden = false;
  $('#drawerBackdrop').hidden=false;document.querySelector('.app-shell').inert=true;
  $('#closeOfferDrawer').focus();
  $('#offerDrawerContent').innerHTML = '<p>Wczytywanie szczegółów...</p>';
  try {
    const offer = await json(`/api/offers/${encodeURIComponent(id)}`),
      active = offer.matches.find((item) => item.status === 'active');
    if(serial!==drawerSerial) return;
    $('#offerDrawerContent').innerHTML =
      `<figure class="drawer-photo">${coverMarkup(offer.image || `/api/offers/${encodeURIComponent(offer.id)}/image`, offer.title, { size: 'xl', escapeHtml })}</figure><p class="drawer-pills">${drawerPills(offer, active)}</p><h2>${escapeHtml(offer.title)}</h2><p class="drawer-main-price">${money(offer.currentPrice)}</p>${offerWorthMarkup(offer.worth, { escapeHtml })}<div class="detail-grid"><span><b>Źródło</b><small>${escapeHtml(offer.source)}</small></span><span><b>ISBN</b><small>${escapeHtml(offer.observedIsbn || 'brak')}</small></span><span><b>Ostatnio wykryto</b><small>${escapeHtml(date(offer.lastSeenAt))}</small></span><span><b>Wykrycia</b><small>${offer.seenCount || 0}</small></span><span><b>Wydanie</b><small>${escapeHtml(active?.editionTitle || 'nieprzypisane')}</small></span>${observationFacts(offer, { money, date, escapeHtml })}</div>${listingHistoryMarkup(offer, { money, date, escapeHtml })}${priceEvidenceMarkup(offer)}${scenarioCalculatorMarkup(offer)}<section class="detail-section"><details class="detail-disclosure price-history-disclosure"><summary>Historia cen ofertowych (${Array.isArray(offer.priceHistory) ? offer.priceHistory.length : 0} obserwacji)</summary><p class="inline-note">Historia zapisanych cen ogłoszenia; nie potwierdza transakcji ani dostępności.</p><div class="price-list">${offer.priceHistory.map((item) => `<span><small>${escapeHtml(date(item.observedAt))}</small><b>${money(item.price)}</b></span>`).join('') || '<p>Brak obserwacji.</p>'}</div></details></section><div class="detail-actions"><a class="button primary" href="${escapeHtml(safeOfferHref(offer.url))}" target="_blank" rel="noreferrer">Otwórz ogłoszenie</a>${offer.identificationJob && offer.identificationJob.status === 'review_required' ? '<button class="button secondary" type="button" id="drawerReview">Przejdź do weryfikacji</button>' : ''}${offerRejectMarkup(offer, active)}<button class="button secondary" type="button" id="drawerMarkSet" title="Jedno ogłoszenie, kilka książek: skład ustalisz w zakładce Zestawy">${looksLikeSet(offer.title) ? 'Oznacz jako zestaw' : 'To zestaw kilku książek'}</button></div>`;
    const primaryActions = $('#offerDrawerContent .detail-actions');
    ($('#offerDrawerContent .drawer-worth') || $('#offerDrawerContent .drawer-main-price')).after(primaryActions);
    await ensureWorkspaceLoaded();
    if(serial!==drawerSerial) return;
    mountOfferWorkspace(offer, $('#offerDrawerContent'), ()=>{renderOffers();onFiltersChange?.();}, {json});
    const workspace=$('#offerDrawerContent .offer-workspace');
    $('#offerDrawerContent .detail-grid').after(workspace);
    const freshness=document.createElement('p');freshness.className='inline-note';
    const age=offer.lastSeenAt ? Math.floor((Date.now()-Date.parse(offer.lastSeenAt))/86400000) : null;
    freshness.textContent='Stan ogłoszenia: '+availabilityLabel(offer)+(age!==null?' · ostatnio w wynikach: '+(age<=0?'dziś':age===1?'wczoraj':age+' dni temu'):'');
    $('#offerDrawerContent .detail-grid').after(freshness);
    const scenario=$('#offerDrawerContent .scenario-calculator');workspace.after(scenario);
    // The scenario calculator is trading-only: no trading request while trading mode is off.
    if (tradingMode()) try {
      const [saved,defaults]=await Promise.all([json('/api/offer-scenarios/'+encodeURIComponent(id)),json('/api/trading-defaults')]);
      if(serial!==drawerSerial) return;
      const map={purchase:'scenarioPurchase',shipping:'scenarioShipping',other:'scenarioOther',resale:'scenarioResale',actualPurchase:'scenarioActualPurchase'};
      for(const [key,inputId] of Object.entries(map)) {
        const initial=saved.updatedAt ? saved[key] : key==='purchase'?groszeToZloty(offer.currentPrice):defaults[key];
        $('#'+inputId).value=initial??'';
      }
      const savedScenario=watchForm('scenario',Object.values(map).map(inputId=>$('#'+inputId)));
      calculateScenario();
      $('#saveScenario').addEventListener('click',async()=>{
        const button=$('#saveScenario');button.disabled=true;
        try {
          const body=Object.fromEntries(Object.entries(map).map(([key,inputId])=>[key,$('#'+inputId).value.trim()===''?null:Number($('#'+inputId).value)]));
          await json('/api/offer-scenarios/'+encodeURIComponent(id),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
          if(serial!==drawerSerial)return;
          savedScenario();$('#scenarioSaveStatus').textContent='Zapisano scenariusz i faktyczny koszt.';
        }catch(error){$('#scenarioSaveStatus').textContent='Nie zapisano. Wpisz nieujemne kwoty do dwóch miejsc po przecinku.';}
        finally{button.disabled=false;}
      });
    } catch(error){if(serial!==drawerSerial)return;$('#scenarioSaveStatus').textContent='Nie udało się odczytać scenariusza. Otwórz ofertę ponownie.';$('#saveScenario').disabled=true;}
    if(active) {
      // The book page holds the editions, every offer of the book, prices over time and the sets
      // with it (review 11.2026, stage 3); the drawer keeps what is about this one listing.
      const bookLink=document.createElement('button');bookLink.type='button';bookLink.className='button secondary';bookLink.textContent='Strona książki';
      bookLink.addEventListener('click',()=>{const go=()=>document.dispatchEvent(new CustomEvent(active.workId?'bookflip-open-work':'bookflip-open-edition',{detail:{workId:active.workId,editionId:active.editionId}}));if(closeOfferDrawer(go))go();});
      $('#offerDrawerContent .detail-actions').append(bookLink);
    }
    // Change or remove the edition this offer is assigned to (sets are edited in Zestawy).
    const assignmentSection=document.createElement('section');assignmentSection.className='detail-section';
    const assignmentTitle=document.createElement('h4');assignmentTitle.textContent=active?'Przypisanie: '+(active.editionTitle||'wydanie'):'Przypisanie do wydania';
    assignmentSection.append(assignmentTitle);
    $('#offerDrawerContent .detail-grid').after(assignmentSection);
    mountOfferAssignment({container:assignmentSection,offer,currentEditionId:active?.editionId??null,initialQuery:active?.editionTitle||'',json,escapeHtml,toast,onChanged:async()=>{await onAssignmentChanged();if(serial===drawerSerial)await openOfferDrawerAgain(offer.id);}});
    ['scenarioPurchase', 'scenarioShipping', 'scenarioOther', 'scenarioResale'].forEach((id) =>
      $('#' + id)?.addEventListener('input', calculateScenario),
    );
    for (const button of document.querySelectorAll('[data-relist-undo]'))
      button.addEventListener('click', async () => {
        button.disabled = true;
        try {
          await json('/api/offer-relists/' + encodeURIComponent(button.dataset.relistUndo) + '/undo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
          toast('Rozłączono: to dwa różne ogłoszenia.');
          if (serial === drawerSerial) await openOfferDrawerAgain(offer.id);
        } catch (error) {
          button.disabled = false;
          toast('Nie rozłączono: ' + error.message);
        }
      });
    $('#drawerMarkSet')?.addEventListener('click', async (event) => {
      const button = event.currentTarget;
      // A set has no single edition: an existing assignment is detached, so it is confirmed first.
      if (active && !(await confirmDialog(`Oferta jest przypisana do wydania „${active.editionTitle || 'z katalogu'}”. Oznaczenie jako zestaw odłączy to przypisanie, a skład zestawu ustalisz w zakładce Zestawy.`, { title: 'Oznaczyć jako zestaw?', confirmLabel: 'Oznacz jako zestaw', cancelLabel: 'Anuluj' }))) return;
      button.disabled = true;
      try {
        await json('/api/sets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ offerId: offer.id }) });
      } catch (error) {
        // Already a set: just open it.
        if (!/SET_EXISTS|ALREADY/i.test(error.message)) { button.disabled = false; return toast('Nie oznaczono: ' + error.message); }
      }
      const go = () => document.dispatchEvent(new CustomEvent('bookflip-open-set', { detail: { offerId: offer.id } }));
      if (closeOfferDrawer(go)) go();
    });
    // Rejecting from the offer: the same decision as "Odrzuć" in review, with the same undo. A manual
    // assignment is detached only after a confirmation (it is the owner's own choice either way).
    const rejectOffer = async () => {
      // Other listings of the same ISBN go too (wpis 271): their number is asked about first.
      const isbn = String(offer.observedIsbn || '').replace(/[^0-9X]/gi, '');
      const others = isbn ? allOffers().filter((item) => item.id !== offer.id && String(item.observedIsbn || '').replace(/[^0-9X]/gi, '') === isbn).length : 0;
      const parts = [];
      if (active) parts.push(`Oferta jest przypisana${active.method === 'manual' ? ' ręcznie' : ''} do „${active.editionTitle || 'wydania z katalogu'}”. Odrzucenie odłączy to przypisanie; „Cofnij” przywróci ofertę do weryfikacji, ale bez tego przypisania.`);
      if (others) parts.push(`Odrzucone zostaną też inne ogłoszenia z ISBN ${isbn}: ${others} na liście, bez przypisanych ręcznie i zestawów, także nowe z kolejnych skanów.`);
      if (parts.length && !(await confirmDialog(parts.join(' '), { title: 'Odrzucić ofertę?', confirmLabel: 'Odrzuć', cancelLabel: 'Anuluj' }))) return false;
      const saved = await json(`/api/identification-jobs/${encodeURIComponent(offer.identificationJob.id)}/decision`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'excluded', reason: 'Odrzucono z listy ofert.', fromOffers: true }) });
      // The decision is saved: a failed refresh must not look like a failed rejection.
      try {
        await onAssignmentChanged();
        if (serial === drawerSerial) await openOfferDrawerAgain(offer.id);
      } catch {
        toast('Oferta odrzucona, ale nie udało się odświeżyć widoku. Odśwież listę.');
      }
      const more = saved.decision?.sameIsbnRejected || 0;
      toast('Oferta została odrzucona' + (more ? `, a z nią ${more} ${more === 1 ? 'inne ogłoszenie' : 'innych ogłoszeń'} z tym samym ISBN (każde cofniesz w Ostatnich decyzjach).` : '.'), {
        label: 'Cofnij',
        onClick: async () => {
          await json(`/api/review-decisions/${encodeURIComponent(saved.decision.id)}/reopen`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
          await onAssignmentChanged();
          toast('Cofnięto: oferta wróciła do weryfikacji' + (active ? ' (bez wcześniejszego przypisania).' : '.'));
        },
        onError: () => toast('Nie udało się cofnąć decyzji. Oferta mogła zostać już zmieniona.'),
      });
      return true;
    };
    $('#drawerReject')?.addEventListener('click', async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      try { if (!(await rejectOffer())) button.disabled = false; }
      catch (error) { button.disabled = false; toast('Nie odrzucono: ' + error.message); }
    });
    $('#drawerRejectRule')?.addEventListener('click', () =>
      rejectRule.open({ offer, reject: async () => { try { return await rejectOffer(); } catch (error) { toast('Nie odrzucono: ' + error.message); return false; } } }),
    );
    $('#drawerReview')?.addEventListener('click', () => {
      const go=()=>document.dispatchEvent(new CustomEvent('bookflip-review-offer',{detail:{offerId:offer.id,jobId:offer.identificationJob.id}}));
      if(closeOfferDrawer(go))go();
    });
  } catch (error) {
    if(serial!==drawerSerial)return;
    $('#offerDrawerContent').innerHTML = '<p>Nie udało się wczytać szczegółów. Zamknij panel i spróbuj ponownie. Nie zmieniono zapisanych danych.</p>';
  }
}




return { filteredOffers, renderOffers, priceEvidenceMarkup, scenarioCalculatorMarkup, calculateScenario, openOfferDrawer, closeOfferDrawer };
}
