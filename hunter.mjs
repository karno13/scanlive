// @ts-check
// "Łowca": a book in your hand, in a shop or at a fair. Give its ISBN (and the price on the shelf,
// if you like) and get what the catalogue knows: the edition, its market value from Vinted offers,
// how fast it sells, what is listed now and a plain verdict on the price. Catalogue only: no network
// request, no costs and no profit (a price against the valuation, like "Okazje").
import { editionCovers } from './catalog-api.mjs';
import { isbnKeys, normalizeISBN } from './isbn-normalization.mjs';
import { editionLiquidity, liquidityModel } from './market-index.mjs';
import { marketValuations } from './market-valuation.mjs';

/** Price against the valuation (share of the estimate), best first. */
export const VERDICTS = [
  { max: 0.5, verdict: 'warto', label: 'Warto: wyraźnie poniżej wyceny' },
  { max: 0.75, verdict: 'raczej_tak', label: 'Raczej tak: poniżej wyceny' },
  { max: 0.95, verdict: 'granica', label: 'Na granicy: blisko wyceny' },
  { max: Infinity, verdict: 'drogo', label: 'Drogo: wycena jest niższa' },
];

/** @param {number} ratio */
export function priceVerdict(ratio) {
  return VERDICTS.find((entry) => ratio <= entry.max) ?? VERDICTS[VERDICTS.length - 1];
}

/** The edition (with its work) an ISBN points to, or undefined; the one ISBN -> edition lookup (manual identifiers first). @param {any} database @param {string} isbn normalized */
export function editionRowByIsbn(database, isbn) {
  return database
    .prepare(
      `SELECT e.id AS editionId, e.title AS editionTitle, e.publisher, e.publication_year AS year,
         w.id AS workId, w.title AS workTitle, w.authors_json AS authors
       FROM edition_identifiers i JOIN editions e ON e.id=i.edition_id JOIN works w ON w.id=e.work_id
       WHERE i.normalized_value IN (SELECT value FROM json_each(?)) AND e.is_unknown=0
       ORDER BY i.verification_status='manual' DESC, e.rowid LIMIT 1`,
    )
    .get(JSON.stringify(isbnKeys(isbn)));
}

/**
 * @param {{ database: any }} repository
 * @param {string} isbnInput what was typed or scanned (any ISBN-10/13 spelling)
 * @param {{ price?: number | null, at?: number }} [options] price in grosze
 */
export function hunterLookup(repository, isbnInput, { price = null, at = Date.now() } = {}) {
  const isbn = normalizeISBN(String(isbnInput ?? ''));
  if (!isbn) return { found: false, reason: 'invalid_isbn', isbn: null };
  const database = repository.database;
  const row = editionRowByIsbn(database, isbn);
  if (!row) return { found: false, reason: 'not_in_catalogue', isbn };
  const editionId = String(row.editionId);
  let authors = [];
  try {
    authors = JSON.parse(String(row.authors || '[]'));
  } catch {}
  const valuation = marketValuations(database, 'edition', [editionId], at).get(editionId);
  const liquidity = editionLiquidity(liquidityModel(database, at), editionId);
  const live = database
    .prepare(
      `SELECT count(*) AS n, min(o.current_price) AS cheapest
       FROM offer_matches m JOIN offers o ON o.id=m.offer_id
       WHERE m.edition_id=? AND m.status='active' AND o.availability IN ('available','unconfirmed')
         AND o.current_price>0 AND o.current_price<1000000`,
    )
    .get(editionId);
  const estimate = valuation?.estimate ?? null;
  const known = estimate != null && valuation?.confidence !== 'none';
  /** @type {any} */
  let verdict = null;
  if (price != null && Number.isFinite(price) && price > 0 && known)
    verdict = {
      ...priceVerdict(price / estimate),
      ratio: Math.round((price / estimate) * 100) / 100,
    };
  return {
    found: true,
    isbn,
    edition: {
      id: editionId,
      title: String(row.editionTitle),
      workId: String(row.workId),
      workTitle: String(row.workTitle),
      authors,
      publisher: row.publisher ?? null,
      year: row.year ?? null,
      cover: editionCovers(database, [editionId]).get(editionId) ?? null,
    },
    value: known
      ? {
          estimate,
          low: valuation.low,
          high: valuation.high,
          confidence: valuation.confidence,
          confidenceLabel: valuation.confidenceLabel,
          sold: valuation.sold,
        }
      : null,
    liquidity: {
      chance: liquidity.chance,
      medianDays: liquidity.medianDays,
      level: liquidity.level,
      sales: liquidity.sales,
      live: liquidity.live,
      // 'market': the edition has no sales of its own, the figures are the market's (or nothing).
      basis: liquidity.basis,
    },
    listed: {
      count: Number(live.n),
      cheapest: live.cheapest == null ? null : Number(live.cheapest),
    },
    price,
    verdict,
    // An unsure valuation or few observations: say so next to the verdict.
    caution: !known ? 'no_valuation' : valuation.confidence === 'low' ? 'low_confidence' : null,
  };
}
