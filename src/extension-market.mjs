// @ts-check
// „Taniej u…” and the 4-week price spread of one edition, for the extension panel. Read only, no
// request to any service. The edition is certain or there is no answer: the offer's active match
// (exactly one edition) or an ISBN of the description with a valid checksum (identifyListing); a
// title alone is never enough. Sold/unavailable offers are left out of „Taniej u…” (they cannot be
// bought), sets and prices of 10 000 zł or more are left out everywhere. The spread counts every
// offer of the edition seen in the last 4 weeks, sold ones included, since they were real prices.
import { identifyListing } from './extension-identification.mjs';

/** @typedef {{ database: import('node:sqlite').DatabaseSync }} Repo */

export const CHEAPER_LIMIT = 3;
export const WINDOW_DAYS = 28;
const PRICE_LIMIT = 1_000_000; // grosze; 10 000 zł and more is unknown (CLAUDE.md)

/** Middle value of sorted numbers; two middle ones are averaged and rounded to a grosz. @param {number[]} sorted */
export function median(sorted) {
  if (!sorted.length) return null;
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

export const MIN_PROPOSAL_OFFERS = 3;

/**
 * „Proponowany Kupuję do”: the 4-week median rounded down to whole złoty, from at least 3 offers;
 * null otherwise. Grosze. @param {number[]} sorted
 */
export function limitProposal(sorted) {
  if (sorted.length < MIN_PROPOSAL_OFFERS) return null;
  const value = Math.floor(/** @type {number} */ (median(sorted)) / 100) * 100;
  return value >= 100 ? value : null;
}

/**
 * The one edition of a listing: from its active match, else from the ISBN evidence of the page.
 * @param {Repo} repository @param {string} offerId
 * @param {{ id: string, title: string, isbnText: string }} input @param {number} at
 * @returns {string|null}
 */
function certainEdition(repository, offerId, input, at) {
  const matched = /** @type {any[]} */ (
    repository.database
      .prepare(
        `SELECT DISTINCT m.edition_id AS id FROM offer_matches m JOIN editions e ON e.id = m.edition_id
          WHERE m.offer_id = ? AND m.status = 'active' AND e.is_unknown = 0`,
      )
      .all(offerId)
  );
  if (matched.length) return matched.length === 1 ? String(matched[0].id) : null;
  // `identifyListing` takes the whole input; its `candidates` are editions only for ISBN evidence.
  const found = identifyListing(/** @type {any} */ (repository), input, at);
  const one = found.candidates?.length === 1 ? found.candidates[0] : null;
  return found.status === 'isbn_evidence' && one ? String(one.id) : null;
}

/**
 * @param {Repo} repository @param {{ id: string, title: string, isbnText: string }} input
 * @param {number} [at]
 */
export function editionMarket(repository, input, at = Date.now()) {
  const { database } = repository;
  const offerId = 'Vinted:' + input.id;
  const current = /** @type {any} */ (
    database
      .prepare(
        `SELECT o.current_price AS price,
                EXISTS (SELECT 1 FROM offer_sets s WHERE s.offer_id = o.id AND s.dismissed_at IS NULL) AS isSet
           FROM offers o WHERE o.id = ? AND o.source = 'Vinted'`,
      )
      .get(offerId)
  );
  if (current?.isSet) return { status: 'none' };
  const editionId = certainEdition(repository, offerId, input, at);
  if (!editionId) return { status: 'none' };
  // The edition's offers by the edition index; never by title.
  const rows = /** @type {any[]} */ (
    database
      .prepare(
        `SELECT o.id, o.source, o.normalized_url AS url, o.current_price AS price,
                o.availability, o.last_seen_at AS lastSeenAt,
                coalesce(o.condition_class, 'unknown') AS condition
           FROM offer_matches m CROSS JOIN offers o ON o.id = m.offer_id
          WHERE m.edition_id = ? AND m.status = 'active'
            AND o.currency = 'PLN' AND o.current_price > 0 AND o.current_price < ${PRICE_LIMIT}
            AND NOT EXISTS (SELECT 1 FROM offer_sets s WHERE s.offer_id = o.id AND s.dismissed_at IS NULL)`,
      )
      .all(editionId)
  );
  const buyable = rows
    .filter(
      (row) =>
        String(row.id) !== offerId &&
        ['available', 'unconfirmed'].includes(String(row.availability)) &&
        /^https:\/\//.test(String(row.url)),
    )
    .sort((a, b) => a.price - b.price || String(a.id).localeCompare(String(b.id)));
  const cutoff = at - WINDOW_DAYS * 86_400_000;
  /** @param {any} row */
  const inWindow = (row) => {
    const seen = Date.parse(String(row.lastSeenAt ?? ''));
    return Number.isFinite(seen) && seen >= cutoff;
  };
  const prices = rows
    .filter(inWindow)
    .map((row) => Number(row.price))
    .sort((a, b) => a - b);
  return {
    status: 'ok',
    editionId,
    storedPrice: current?.price == null ? null : Number(current.price),
    // The cheapest others; the panel keeps those below the price it sees on the page.
    cheapest: buyable.slice(0, CHEAPER_LIMIT).map((row) => ({
      offerId: String(row.id),
      source: String(row.source),
      url: String(row.url),
      price: Number(row.price),
      condition: String(row.condition),
      ageHours: Number.isFinite(Date.parse(String(row.lastSeenAt ?? '')))
        ? Math.max(0, Math.round((at - Date.parse(String(row.lastSeenAt))) / 3_600_000))
        : null,
    })),
    // The proposal leaves out the listing itself and unavailable offers: sold ones are real prices.
    limitProposal: limitProposal(
      rows
        .filter(
          (row) =>
            String(row.id) !== offerId &&
            ['available', 'unconfirmed', 'sold'].includes(String(row.availability)) &&
            inWindow(row),
        )
        .map((row) => Number(row.price))
        .sort((a, b) => a - b),
    ),
    spread: prices.length
      ? {
          days: WINDOW_DAYS,
          count: prices.length,
          min: prices[0],
          max: prices[prices.length - 1],
          median: median(prices),
        }
      : null,
  };
}
