// @ts-check
// "Warta ~40 zł": what the market of an offer's own edition says the offer is worth, for the offer
// drawer. The same reading as the deals list (the other observations of the edition without this
// offer and its shop's identical copies, scaled to the offer's condition), so the drawer and the list
// agree. Read only; null when the offer has no active edition or the market has too few prices.
import {
  CONDITION_FACTOR,
  estimateValue,
  marketObservations,
  marketWithout,
  valuationOptions,
} from './market-valuation.mjs';

/**
 * @param {{ database: any }} repository
 * @param {string} offerId
 * @param {{ at?: number }} [options]
 */
export function offerWorth(repository, offerId, { at = Date.now() } = {}) {
  const { database } = repository;
  const row = database
    .prepare(
      `SELECT o.current_price AS price, coalesce(o.condition_class,'unknown') AS condition, m.edition_id AS editionId
       FROM offers o JOIN offer_matches m ON m.offer_id=o.id AND m.status='active'
         JOIN editions e ON e.id=m.edition_id
       WHERE o.id=? AND e.is_unknown=0 AND o.currency='PLN' AND o.current_price>0
       ORDER BY m.valid_from DESC, m.id LIMIT 1`,
    )
    .get(String(offerId));
  if (!row) return null;
  const others = marketWithout(
    marketObservations(database, 'edition', [String(row.editionId)]).get(String(row.editionId)) ??
      [],
    String(offerId),
  );
  // As in „Okazje”: new books in shops alone say what a new copy costs, not what a used one resells for.
  if (!others.some((item) => item.kind !== 'new_shop' && item.state !== 'gone')) return null;
  const value = estimateValue(others, at, valuationOptions(database));
  if (value.estimate == null || value.sold + value.live < 2) return null;
  const factor = /** @type {Record<string, number>} */ (CONDITION_FACTOR)[row.condition] ?? 1;
  const round = (/** @type {number} */ grosze) => Math.round(grosze / factor / 100) * 100;
  const worth = round(value.estimate);
  const price = Number(row.price);
  return {
    worth,
    worthLow: round(value.low),
    worthHigh: round(value.high),
    price,
    saving: worth - price,
    discount: worth > 0 ? Math.round(((worth - price) / worth) * 100) : 0,
    confidence: value.confidence,
    confidenceLabel: value.confidenceLabel,
    sold: value.sold,
    live: value.live,
  };
}
