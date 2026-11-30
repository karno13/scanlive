// @ts-check
// „Od ostatniej wizyty” (Kolekcja, 2026-11-29, free hand, no owner input): what the rest of the app
// brought to the collections since the owner last looked — new offers of missing volumes, price drops
// on offers already known, catalogue books the matching linked to volumes, and copies added elsewhere
// (Łowca, „Kupiłem”). The moment of the last look is one app_preferences row (shared by the computer
// and the phone), set by „Przejrzane”. An offer reaches a volume only through the edition (ISBN) of a
// linked book, never by title; as in the price alarm, only editions in Polish (or with no language
// stated) count. Read only apart from that row, no migration.
import { isPolishLanguage, PRICE_LIMIT } from './price-targets.mjs';

/** @typedef {{ database: import('node:sqlite').DatabaseSync }} Repo */

export const SEEN_KEY = 'collector_seen_at';
const DAY = 24 * 60 * 60 * 1000;
/** Without a saved look, and never further back than this. */
export const DIGEST_DEFAULT_DAYS = 7;
export const DIGEST_MAX_DAYS = 60;
export const DIGEST_ROWS = 6;

/** When the owner last marked the digest as seen (ISO), or null. */
export function digestSeenAt(/** @type {Repo} */ repository) {
  const row = /** @type {any} */ (
    repository.database.prepare('SELECT value_json FROM app_preferences WHERE key=?').get(SEEN_KEY)
  );
  if (!row) return null;
  try {
    const value = JSON.parse(String(row.value_json));
    return typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : null;
  } catch {
    return null;
  }
}

/** „Przejrzane”: the digest starts again from now. */
export function markDigestSeen(/** @type {Repo} */ repository, { now = () => new Date() } = {}) {
  const at = now().toISOString();
  repository.database
    .prepare(
      `INSERT INTO app_preferences(key, value_json, updated_at) VALUES (?,?,?)
       ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json, updated_at=excluded.updated_at`,
    )
    .run(SEEN_KEY, JSON.stringify(at), at);
  return { seenAt: at };
}

/** The start of the window: the saved look, else 7 days back, never more than 60 days. Pure. */
export function digestSince(/** @type {string|null} */ seenAt, /** @type {number} */ at) {
  const floor = at - DIGEST_MAX_DAYS * DAY;
  const seen = seenAt ? Date.parse(seenAt) : NaN;
  const start = Number.isNaN(seen) ? at - DIGEST_DEFAULT_DAYS * DAY : Math.min(seen, at);
  return new Date(Math.max(start, floor)).toISOString();
}

/**
 * Per volume the cheapest of its rows, the volumes in the order of the rows' price. Pure (tested).
 * @template {{ volumeId: string, price: number }} T @param {T[]} rows @returns {T[]}
 */
export function cheapestPerVolume(rows) {
  /** @type {Map<string, T>} */
  const best = new Map();
  for (const row of rows) {
    const known = best.get(row.volumeId);
    if (!known || row.price < known.price) best.set(row.volumeId, row);
  }
  return [...best.values()].sort((a, b) => a.price - b.price);
}

/**
 * One row per offer: a book that is a volume of two collections is one book; its other collections
 * join the first row (`also`), a priority or in-budget volume makes the row so. Pure (tested).
 * @template {{ offerId: string, priority: boolean, inBudget: boolean, collection: string, number: number }} T
 * @param {T[]} items @returns {(T & { also: string[] })[]}
 */
export function onePerOffer(items) {
  /** @type {Map<string, T & { also: string[] }>} */
  const rows = new Map();
  for (const item of items) {
    const known = rows.get(item.offerId);
    if (!known) {
      rows.set(item.offerId, { ...item, also: [] });
      continue;
    }
    known.also.push(`${item.collection} t. ${item.number}`);
    known.priority ||= item.priority;
    known.inBudget ||= item.inBudget;
  }
  return [...rows.values()];
}

/** @param {Repo} repository */
function missingVolumes(repository) {
  return repository.database
    .prepare(
      `SELECT v.id AS volumeId, v.number, v.title, v.priority, v.max_price AS maxPrice,
              s.id AS collectionId, s.name AS collection, l.work_id AS workId
         FROM collector_volumes v
         JOIN collector_series s ON s.id = v.series_id
         JOIN collector_volume_works l ON l.volume_id = v.id AND l.match_by <> 'excluded'
        WHERE v.skipped = 0 AND NOT EXISTS (SELECT 1 FROM collector_copies c WHERE c.volume_id = v.id)`,
    )
    .all()
    .map((/** @type {any} */ row) => ({
      volumeId: String(row.volumeId),
      number: Number(row.number),
      title: String(row.title),
      priority: Boolean(row.priority),
      maxPrice: row.maxPrice == null ? null : Number(row.maxPrice),
      collectionId: String(row.collectionId),
      collection: String(row.collection),
      workId: String(row.workId),
    }));
}

/**
 * Offers of the missing volumes' linked books (ISBN), buyable, Polish: new since the start, or
 * known before it and cheaper now than their last price before it.
 * @param {Repo} repository @param {ReturnType<typeof missingVolumes>} links @param {string} since
 */
function offerRows(repository, links, since) {
  if (!links.length) return [];
  const pairs = links.map((link) => ({ v: link.volumeId, w: link.workId }));
  return repository.database
    .prepare(
      // MATERIALIZED + CROSS JOIN: the few linked books first, then editions, matches and offers by
      // index (the same plan as collector-sellers.mjs).
      `WITH p(v, w) AS MATERIALIZED (
         SELECT json_extract(value, '$.v'), json_extract(value, '$.w') FROM json_each(?))
       SELECT * FROM (
         SELECT DISTINCT p.v AS volumeId, o.id AS offerId, o.source, o.normalized_url AS url,
                o.current_price AS price, o.first_seen_at AS firstSeen, o.condition_class AS condition,
                o.image_url AS image, e.language,
                (SELECT h.price FROM offer_price_history h
                  WHERE h.offer_id = o.id AND h.observed_at < ?2
                  ORDER BY h.observed_at DESC LIMIT 1) AS before
           FROM p
           CROSS JOIN editions e ON e.work_id = p.w AND e.is_unknown = 0
           CROSS JOIN offer_matches m ON m.edition_id = e.id AND m.status = 'active'
           CROSS JOIN offers o ON o.id = m.offer_id
          WHERE o.availability IN ('available', 'unconfirmed')
            AND o.current_price > 0 AND o.current_price < ?3)
        WHERE firstSeen >= ?2 OR (before IS NOT NULL AND price < before)`,
    )
    .all(JSON.stringify(pairs), since, PRICE_LIMIT)
    .filter((/** @type {any} */ row) =>
      isPolishLanguage(row.language == null ? '' : String(row.language)),
    );
}

/**
 * „Od ostatniej wizyty” for the shelf.
 * @param {Repo} repository
 */
export function collectorDigest(repository, { at = Date.now() } = {}) {
  const seenAt = digestSeenAt(repository);
  const since = digestSince(seenAt, at);
  const links = missingVolumes(repository);
  /** @type {Map<string, (typeof links)[number]>} */
  const volumes = new Map(links.map((link) => [link.volumeId, link]));
  const volumeOf = (/** @type {string} */ id) => {
    const volume = /** @type {(typeof links)[number]} */ (volumes.get(id));
    return {
      volumeId: volume.volumeId,
      collectionId: volume.collectionId,
      collection: volume.collection,
      number: volume.number,
      title: volume.title,
      priority: volume.priority,
      maxPrice: volume.maxPrice,
    };
  };
  const rows = offerRows(repository, links, since).map((/** @type {any} */ row) => ({
    volumeId: String(row.volumeId),
    offerId: String(row.offerId),
    source: String(row.source),
    url: String(row.url),
    price: Number(row.price),
    condition: row.condition == null ? null : String(row.condition),
    image: row.image == null ? null : String(row.image),
    isNew: row.firstSeen != null && String(row.firstSeen) >= since,
    before: row.before == null ? null : Number(row.before),
  }));
  const toItem = (/** @type {(typeof rows)[number]} */ row) => ({
    ...volumeOf(row.volumeId),
    offerId: row.offerId,
    source: row.source,
    url: row.url,
    price: row.price,
    before: row.isNew ? null : row.before,
    condition: row.condition,
    image: row.image,
    inBudget:
      volumes.get(row.volumeId)?.maxPrice != null
        ? row.price <= Number(volumes.get(row.volumeId)?.maxPrice)
        : false,
  });
  const fresh = rows.filter((row) => row.isNew);
  const drops = rows.filter((row) => !row.isNew);
  const newOffers = onePerOffer(cheapestPerVolume(fresh).map(toItem));
  const priceDrops = onePerOffer(cheapestPerVolume(drops).map(toItem));
  // „Na górze”: the priority and in-budget volumes first, then the cheapest.
  const rank = (
    /** @type {ReturnType<typeof toItem>} */ a,
    /** @type {ReturnType<typeof toItem>} */ b,
  ) =>
    Number(b.priority) - Number(a.priority) ||
    Number(b.inBudget) - Number(a.inBudget) ||
    a.price - b.price;
  newOffers.sort(rank);
  priceDrops.sort(rank);

  const linked = repository.database
    .prepare(
      `SELECT l.volume_id AS volumeId, v.number, v.title, s.id AS collectionId, s.name AS collection,
              w.title AS work
         FROM collector_volume_works l
         JOIN collector_volumes v ON v.id = l.volume_id
         JOIN collector_series s ON s.id = v.series_id
         JOIN works w ON w.id = l.work_id
        WHERE l.match_by IN ('isbn', 'original', 'title') AND l.created_at >= ?
          AND l.created_at > s.created_at
        ORDER BY s.position, v.number`,
    )
    .all(since)
    .map((/** @type {any} */ row) => ({
      volumeId: String(row.volumeId),
      collectionId: String(row.collectionId),
      collection: String(row.collection),
      number: Number(row.number),
      title: String(row.title),
      work: String(row.work),
    }));
  // Every copy counts, also the ones added by hand: the line is a tally of the shelf since the last
  // look (Łowca, „Kupiłem” and the phone add copies too), not an alert.
  const copies = repository.database
    .prepare(
      `SELECT c.status, count(*) AS n FROM collector_copies c WHERE c.created_at >= ? GROUP BY c.status`,
    )
    .all(since)
    .reduce(
      (/** @type {{ owned: number, ordered: number }} */ sum, /** @type {any} */ row) => {
        if (row.status === 'owned' || row.status === 'ordered') sum[row.status] += Number(row.n);
        return sum;
      },
      { owned: 0, ordered: 0 },
    );
  return {
    seenAt,
    since,
    newOffers: newOffers.slice(0, DIGEST_ROWS),
    priceDrops: priceDrops.slice(0, DIGEST_ROWS),
    linked: linked.slice(0, DIGEST_ROWS),
    copies,
    counts: {
      newOffers: newOffers.length,
      priceDrops: priceDrops.length,
      linked: linked.length,
      inBudget: [...newOffers, ...priceDrops].filter((item) => item.inBudget).length,
    },
  };
}
