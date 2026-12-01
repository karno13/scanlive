// @ts-check
// „Ten sprzedawca ma jeszcze N Twoich braków” for the browser extension: the active Vinted offers of
// one seller whose book is certainly (active offer match) a missing volume of the owner's collections.
// Polish editions only, never sets, sold or unavailable offers, prices of 10 000 zł and more left out.
// A book that fills volumes of two collections counts once, and so does a volume offered twice (the
// cheaper offer stays). Read only, no request to any service. „Kupuję do” is the volume's own limit.
import { volumeState } from './collector.mjs';
import { bookState, offerVolumes } from './extension-collection.mjs';

/** @typedef {{ database: import('node:sqlite').DatabaseSync, transaction: (work: () => any) => any }} Repo */

export const GAP_LIST_LIMIT = 5;
export const TOP_SELLERS = 3;
export const MIN_GAPS_FOR_TOP = 2;
const PRICE_LIMIT = 1_000_000; // grosze; 10 000 zł and more is unknown (CLAUDE.md)
const SELLER_OFFERS_LIMIT = 500;
const TOP_OFFERS_LIMIT = 5000;

const BUYABLE = `o.source = 'Vinted' AND o.seller_id IS NOT NULL AND o.seller_id <> ''
  AND o.availability IN ('available', 'unconfirmed') AND o.currency = 'PLN'
  AND o.current_price > 0 AND o.current_price < ${PRICE_LIMIT}
  AND NOT EXISTS (SELECT 1 FROM deal_verdicts v WHERE v.offer_id = o.id AND v.verdict = 'wrong_match')`;

/**
 * The seller of a listing: the stored one when the offer is known, else the profile id the page showed
 * (a hint, digits only). Null when neither exists.
 * @param {Repo} repository @param {string|null} listingId @param {string|null} hint
 */
export function resolveSeller(repository, listingId, hint) {
  if (listingId) {
    const known = /** @type {any} */ (
      repository.database
        .prepare("SELECT seller_id AS sellerId FROM offers WHERE id = ? AND source = 'Vinted'")
        .get('Vinted:' + listingId)
    );
    if (known?.sellerId && /^\d{1,20}$/.test(String(known.sellerId))) return String(known.sellerId);
  }
  return hint && /^\d{1,20}$/.test(hint) ? hint : null;
}

/**
 * Every missing volume of the given collections, collection id → volume ids: what a seller must cover
 * to finish a collection. A volume without a book, or one that is on its way, is counted as it is.
 * @param {Repo} repository @param {string[]} collectionIds
 * @returns {Map<string, Set<string>>}
 */
function missingOfCollections(repository, collectionIds) {
  /** @type {Map<string, Set<string>>} */
  const map = new Map();
  if (!collectionIds.length) return map;
  for (const row of /** @type {any[]} */ (
    repository.database
      .prepare(
        `SELECT v.id, v.series_id AS seriesId, v.skipped,
                (SELECT group_concat(c.status) FROM collector_copies c WHERE c.volume_id = v.id) AS copies
           FROM collector_volumes v WHERE v.series_id IN (SELECT value FROM json_each(?))`,
      )
      .all(JSON.stringify(collectionIds))
  )) {
    const copies = String(row.copies ?? '')
      .split(',')
      .filter(Boolean)
      .map((status) => ({ status }));
    if (volumeState(row, copies) !== 'missing') continue;
    const set = map.get(String(row.seriesId)) ?? new Set();
    set.add(String(row.id));
    map.set(String(row.seriesId), set);
  }
  return map;
}

/**
 * @typedef {{ offerId: string, sellerId: string, url: string, title: string, price: number }} OfferRow
 * Gaps per seller from candidate offers. `exclude` (a listing the owner is looking at) is not listed,
 * but the volumes it fills are not offered again by another copy of the same seller.
 * @param {Repo} repository @param {OfferRow[]} rows @param {string|null} exclude
 */
function gapsBySeller(repository, rows, exclude) {
  const books = offerVolumes(
    repository,
    rows.map((row) => row.offerId),
  );
  /** @type {Map<string, OfferRow[]>} */
  const bySeller = new Map();
  for (const row of rows) {
    const list = bySeller.get(row.sellerId) ?? [];
    list.push(row);
    bySeller.set(row.sellerId, list);
  }
  return [...bySeller].map(([sellerId, offers]) => {
    /** @type {Set<string>} */
    const covered = new Set();
    /** @type {Map<string, { collection: string, ids: Set<string> }>} */
    const byCollection = new Map();
    const sorted = [...offers].sort(
      (a, b) =>
        Number(b.offerId === exclude) - Number(a.offerId === exclude) ||
        a.price - b.price ||
        a.offerId.localeCompare(b.offerId),
    );
    /** @type {any[]} */
    const gaps = [];
    for (const row of sorted) {
      const volumes = books.get(row.offerId) ?? [];
      if (bookState(volumes) !== 'missing') continue;
      const missing = volumes
        .filter((volume) => volume.state === 'missing')
        .sort((a, b) => a.collection.localeCompare(b.collection) || a.number - b.number);
      const fresh = missing.filter((volume) => !covered.has(volume.volumeId));
      for (const volume of missing) {
        covered.add(volume.volumeId);
        const entry = byCollection.get(volume.collectionId) ?? {
          collection: volume.collection,
          ids: new Set(),
        };
        entry.ids.add(volume.volumeId);
        byCollection.set(volume.collectionId, entry);
      }
      if (row.offerId === exclude || !fresh.length || !row.url.startsWith('https://')) continue;
      const limits = missing.filter((volume) => volume.maxPrice != null).map((v) => v.maxPrice);
      const maxPrice = limits.length ? Math.max(...limits.map(Number)) : null;
      gaps.push({
        offerId: row.offerId,
        url: row.url,
        offerTitle: row.title.slice(0, 120),
        price: row.price,
        collection: missing[0].collection,
        number: missing[0].number,
        volumeTitle: missing[0].title,
        // A lot (one book filling several volumes) is shown as one set naming all of them.
        volumes: missing.map((volume) => ({
          number: volume.number,
          collection: volume.collection,
        })),
        maxPrice,
        inPrice: maxPrice != null && row.price <= maxPrice,
      });
    }
    // The ones in the owner's price first, then the cheapest.
    gaps.sort((a, b) => Number(b.inPrice) - Number(a.inPrice) || a.price - b.price);
    // Collections this seller's gaps finish: every missing volume of the collection is among them.
    const missingAll = missingOfCollections(repository, [...byCollection.keys()]);
    const completes = [...byCollection]
      .filter(([id, entry]) => {
        const all = missingAll.get(id);
        return all && all.size > 0 && [...all].every((volumeId) => entry.ids.has(volumeId));
      })
      .map(([, entry]) => ({ collection: entry.collection, count: entry.ids.size }))
      .sort((a, b) => b.count - a.count || a.collection.localeCompare(b.collection));
    return {
      sellerId,
      completes,
      count: gaps.length,
      totalPrice: gaps.reduce((sum, gap) => sum + gap.price, 0),
      inPrice: gaps.filter((gap) => gap.inPrice).length,
      gaps,
    };
  });
}

/** @param {any[]} rows @returns {OfferRow[]} */
const offerRows = (rows) =>
  rows.map((row) => ({
    offerId: String(row.offerId),
    sellerId: String(row.sellerId),
    url: String(row.url ?? ''),
    title: String(row.title ?? ''),
    price: Number(row.price),
  }));

/**
 * Missing volumes the seller of a listing (or a profile) still offers.
 * @param {Repo} repository @param {{ sellerId: string, listingId?: string|null }} input
 */
export function sellerGaps(repository, { sellerId, listingId = null }) {
  const rows = offerRows(
    /** @type {any[]} */ (
      repository.database
        .prepare(
          `SELECT o.id AS offerId, o.seller_id AS sellerId, o.normalized_url AS url,
                  o.original_title AS title, o.current_price AS price
             FROM offers o
            WHERE o.seller_id = ? AND ${BUYABLE}
              AND EXISTS (SELECT 1 FROM offer_matches m WHERE m.offer_id = o.id AND m.status = 'active')
            ORDER BY o.last_seen_at DESC, o.id LIMIT ${SELLER_OFFERS_LIMIT}`,
        )
        .all(sellerId)
    ),
  );
  const found = gapsBySeller(repository, rows, listingId ? 'Vinted:' + listingId : null)[0];
  const gaps = found?.gaps ?? [];
  return {
    status: 'ok',
    sellerId,
    count: gaps.length,
    totalPrice: found?.totalPrice ?? 0,
    inPrice: found?.inPrice ?? 0,
    completes: found?.completes ?? [],
    items: gaps.slice(0, GAP_LIST_LIMIT),
    more: Math.max(0, gaps.length - GAP_LIST_LIMIT),
  };
}

/**
 * Sellers with the most of the owner's missing volumes on offer (at least two), for the popup.
 * @param {Repo} repository
 */
export function gapSellers(repository) {
  const rows = offerRows(
    /** @type {any[]} */ (
      repository.database
        .prepare(
          `WITH wanted AS MATERIALIZED (
             SELECT DISTINCT work_id FROM collector_volume_works WHERE match_by <> 'excluded')
           SELECT DISTINCT o.id AS offerId, o.seller_id AS sellerId, o.normalized_url AS url,
                  o.original_title AS title, o.current_price AS price, o.last_seen_at AS seen
             FROM wanted CROSS JOIN editions e ON e.work_id = wanted.work_id
             CROSS JOIN offer_matches m ON m.edition_id = e.id AND m.status = 'active'
             CROSS JOIN offers o ON o.id = m.offer_id
            WHERE e.is_unknown = 0 AND ${BUYABLE}
            ORDER BY o.last_seen_at DESC, o.id
            LIMIT ${TOP_OFFERS_LIMIT}`,
        )
        .all()
    ),
  );
  const sellers = gapsBySeller(repository, rows, null)
    .filter((seller) => seller.count >= MIN_GAPS_FOR_TOP)
    .sort(
      (a, b) =>
        b.count - a.count ||
        b.inPrice - a.inPrice ||
        a.totalPrice - b.totalPrice ||
        a.sellerId.localeCompare(b.sellerId),
    );
  return {
    status: 'ok',
    total: sellers.length,
    sellers: sellers.slice(0, TOP_SELLERS).map((seller) => ({
      sellerId: seller.sellerId,
      count: seller.count,
      totalPrice: seller.totalPrice,
      inPrice: seller.inPrice,
      completes: seller.completes,
      volumes: seller.gaps
        .slice(0, 3)
        .map((gap) => gap.volumeTitle + ' (tom ' + gap.number + ', ' + gap.collection + ')'),
    })),
  };
}
