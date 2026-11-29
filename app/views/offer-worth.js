// The offer drawer's valuation line next to the price: what the edition is worth against this offer's
// price. The numbers come from /api/offers/:id (`worth`, offer-worth.mjs); nothing is computed here
// except the wording. Pure (tested).
import { zl } from '../core/valuation.js';

/** "warta ~40 zł (34–46 zł) · −52% od wyceny · wiarygodność średnia"; empty without a valuation. */
export function offerWorthMarkup(worth, { escapeHtml }) {
  if (!worth || !(worth.worth > 0)) return '';
  const range = worth.worthLow === worth.worthHigh ? '' : ` <small>(${Math.round(worth.worthLow / 100)}–${zl(worth.worthHigh)})</small>`;
  const against = worth.discount > 0 ? `−${worth.discount}% od wyceny` : worth.discount < 0 ? `${Math.abs(worth.discount)}% powyżej wyceny` : 'w cenie wyceny';
  const tone = worth.discount > 0 ? 'is-below' : worth.discount < 0 ? 'is-above' : '';
  const basis = [worth.sold ? `${worth.sold} ${worth.sold === 1 ? 'sprzedaż' : 'sprzedaży'}` : '', worth.live ? `${worth.live} ofert` : ''].filter(Boolean).join(', ');
  return `<p class="drawer-worth ${tone}" title="Wycena z pozostałych ofert i sprzedaży tego wydania (bez tej oferty), dla stanu tego egzemplarza${basis ? `: ${escapeHtml(basis)}` : ''}">warta ~${escapeHtml(zl(worth.worth))}${range} · <b>${escapeHtml(against)}</b> · wiarygodność ${escapeHtml(worth.confidenceLabel || worth.confidence)}</p>`;
}
