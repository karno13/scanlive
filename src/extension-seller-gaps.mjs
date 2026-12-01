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
/** Most offers of one seller a „cała paczka” may name (and the server accepts). */
export const BUNDLE_LIMIT = 10;
/** „Dokup do mety”: a collection that one seller finishes with at most this many volumes. */
export const FINISH_MAX_VOLUMES = 2;
export const FINISH_LIST_LIMIT = 3;
const PRICE_LIMIT = 1_000_000; // grosze; 10 000 zł and more is unknown (CLAUDE.md)
const SELLER_OFFERS_LIMIT = 500;
const TOP_OFFERS_LIMIT = 5000;

export const BUYABLE = `o.source = 'Vinted' AND o.seller_id IS NOT NULL AND o.seller_id <> ''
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
    // The whole parcel: every offer that brings a volume not yet brought by a cheaper one, the open
    // listing first (it is part of the parcel the owner is looking at).
    /** @type {string[]} */
    const bundleOffers = [];
    /** @type {Set<string>} */
    const bundleVolumes = new Set();
    /** Volumes the open listing itself fills. @type {Set<string>} */
    const openVolumes = new Set();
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
      if (!fresh.length || !row.url.startsWith('https://')) continue;
      if (row.offerId === exclude) for (const volume of fresh) openVolumes.add(volume.volumeId);
      if (bundleOffers.length < BUNDLE_LIMIT) {
        bundleOffers.push(row.offerId);
        for (const volume of fresh) bundleVolumes.add(volume.volumeId);
      }
      if (row.offerId === exclude) continue;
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
    const finishing = [...byCollection].filter(([id, entry]) => {
      const all = missingAll.get(id);
      return all && all.size > 0 && [...all].every((volumeId) => entry.ids.has(volumeId));
    });
    const completes = finishing
      .map(([, entry]) => {
        // `open`: how many of them the listing the owner is looking at brings itself.
        const open = [...entry.ids].filter((id) => openVolumes.has(id)).length;
        return {
          collection: entry.collection,
          count: entry.ids.size,
          ...(open ? { open } : {}),
        };
      })
      .sort((a, b) => b.count - a.count || a.collection.localeCompare(b.collection));
    return {
      sellerId,
      completes,
      // For list cards: a card whose volume is in one of these finishes that collection.
      finishing: finishing.map(([, entry]) => entry),
      bundle: {
        offerIds: bundleOffers.map((id) => id.replace(/^Vinted:/, '')),
        volumes: bundleVolumes.size,
      },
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
 * The active offers of one seller that have an active match (candidates for gaps).
 * @param {Repo} repository @param {string} sellerId
 */
function sellerOfferRows(repository, sellerId) {
  return offerRows(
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
}

/**
 * Missing volumes the seller of a listing (or a profile) still offers.
 * @param {Repo} repository @param {{ sellerId: string, listingId?: string|null }} input
 */
export function sellerGaps(repository, { sellerId, listingId = null }) {
  const rows = sellerOfferRows(repository, sellerId);
  const found = gapsBySeller(repository, rows, listingId ? 'Vinted:' + listingId : null)[0];
  const gaps = found?.gaps ?? [];
  return {
    status: 'ok',
    sellerId,
    count: gaps.length,
    totalPrice: found?.totalPrice ?? 0,
    inPrice: found?.inPrice ?? 0,
    completes: found?.completes ?? [],
    // „Kupione — w drodze: cała paczka”: only worth a button with at least two offers.
    bundle:
      found && found.bundle.offerIds.length >= 2
        ? {
            offerIds: found.bundle.offerIds,
            offers: found.bundle.offerIds.length,
            volumes: found.bundle.volumes,
          }
        : null,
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
  const all = gapsBySeller(repository, rows, null);
  // „Dokup do mety”: 1–2 volumes of a collection, all of them offered by one seller.
  const finish = all
    .flatMap((seller) =>
      seller.completes
        .filter((entry) => entry.count <= FINISH_MAX_VOLUMES)
        .map((entry) => ({
          sellerId: seller.sellerId,
          collection: entry.collection,
          count: entry.count,
          // The offers that bring those volumes (a lot counts for each collection it fills).
          totalPrice: seller.gaps
            .filter((gap) => gap.volumes.some((v) => v.collection === entry.collection))
            .reduce((sum, gap) => sum + gap.price, 0),
        })),
    )
    .sort(
      (a, b) =>
        a.count - b.count ||
        a.totalPrice - b.totalPrice ||
        a.collection.localeCompare(b.collection) ||
        a.sellerId.localeCompare(b.sellerId),
    );
  // Sellers who finish a collection come first (even with one gap), then the ones with most gaps.
  const sellers = all
    .filter((seller) => seller.count >= MIN_GAPS_FOR_TOP || seller.completes.length > 0)
    .sort(
      (a, b) =>
        Number(b.completes.length > 0) - Number(a.completes.length > 0) ||
        b.count - a.count ||
        b.inPrice - a.inPrice ||
        a.totalPrice - b.totalPrice ||
        a.sellerId.localeCompare(b.sellerId),
    );
  return {
    status: 'ok',
    total: sellers.length,
    finish: finish.slice(0, FINISH_LIST_LIMIT),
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

export const CARD_SELLERS = 20;
/** How long the finishing collections of one seller stay cached (new offers show up after this). */
export const FINISHER_TTL_MS = 60_000;
const FINISHER_CACHE_LIMIT = 200;
/** @type {WeakMap<object, Map<string, { at: number, stamp: string, offerIds: Set<string>, finishing: any[] }>>} */
const finisherCache = new WeakMap();

/**
 * What the finishing collections depend on besides the offers: copies, volumes, volume-book links and
 * offer matches. A change of any of them (an order saved, a link made) drops the cached sellers.
 * @param {Repo} repository
 */
function collectionStamp(repository) {
  const row = /** @type {any} */ (
    repository.database
      .prepare(
        `SELECT (SELECT count(*) || '/' || ifnull(max(updated_at), '') FROM collector_copies) AS c,
                (SELECT count(*) || '/' || ifnull(max(updated_at), '') FROM collector_volumes) AS v,
                (SELECT count(*) || '/' || total(rowid) || '/' || total(match_by = 'excluded')
                   FROM collector_volume_works) AS w,
                (SELECT count(*) || '/' || total(rowid) || '/' || total(status = 'active')
                   FROM offer_matches) AS m,
                (SELECT count(*) || '/' || ifnull(max(rowid), 0) || '/' || ifnull(max(created_at), '')
                   FROM deal_verdicts) AS d,
                (SELECT count(*) || '/' || ifnull(max(updated_at), '') FROM collector_series) AS s`,
      )
      .get()
  );
  return [row.c, row.v, row.w, row.m, row.d, row.s].join('|');
}

/** @param {Repo} repository @param {string} sellerId @param {string} stamp @param {number} now */
function sellerFinishing(repository, sellerId, stamp, now) {
  let cache = finisherCache.get(repository);
  if (!cache) finisherCache.set(repository, (cache = new Map()));
  // Another state of the collection drops every cached seller; the map never holds more than 200.
  if (cache.size && cache.values().next().value?.stamp !== stamp) cache.clear();
  if (cache.size >= FINISHER_CACHE_LIMIT && !cache.has(sellerId)) cache.clear();
  const hit = cache.get(sellerId);
  if (hit && hit.stamp === stamp && now - hit.at < FINISHER_TTL_MS) return hit;
  const rows = sellerOfferRows(repository, sellerId);
  const found = gapsBySeller(repository, rows, null)[0];
  const entry = {
    at: now,
    stamp,
    offerIds: new Set(rows.map((row) => row.offerId)),
    finishing: found?.finishing ?? [],
  };
  cache.set(sellerId, entry);
  return entry;
}

/**
 * „kończy «X»” for list cards: card offer id → names of the collections the card's volume is in and
 * that the card's seller can finish with the offers they have (see `completes`). Only for the given
 * offers (missing, active, certain), one seller at a time (at most `CARD_SELLERS` per call).
 * @param {Repo} repository @param {{ offerId: string, sellerId: string }[]} cards
 * @param {{ now?: () => number }} [options]
 * @returns {Map<string, string[]>}
 */
export function cardFinishers(repository, cards, { now = Date.now } = {}) {
  /** @type {Map<string, string[]>} */
  const result = new Map();
  const sellers = [...new Set(cards.map((card) => card.sellerId))]
    .filter((id) => /^\d{1,20}$/.test(id))
    .slice(0, CARD_SELLERS);
  if (!sellers.length) return result;
  const own = offerVolumes(
    repository,
    cards.map((card) => card.offerId),
  );
  const stamp = collectionStamp(repository);
  for (const sellerId of sellers) {
    const seller = sellerFinishing(repository, sellerId, stamp, now());
    if (!seller.finishing.length) continue;
    for (const card of cards.filter((item) => item.sellerId === sellerId)) {
      // Only a card the seller's own list holds (buyable, not marked a wrong match) can finish.
      if (!seller.offerIds.has(card.offerId)) continue;
      const mine = (own.get(card.offerId) ?? []).filter((volume) => volume.state === 'missing');
      const names = seller.finishing
        .filter((entry) => mine.some((volume) => entry.ids.has(volume.volumeId)))
        .map((entry) => entry.collection);
      if (names.length) result.set(card.offerId, [...new Set(names)].slice(0, 2));
    }
  }
  return result;
}
