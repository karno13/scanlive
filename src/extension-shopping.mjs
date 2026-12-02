// @ts-check
// „Lista zakupowa” for the browser extension popup: the missing volumes of the owner's collections,
// the ones closest to complete first, each with its „Kupuję do” limit and the cheapest offer already
// in the catalogue. Read only. A book that is a volume of two collections (or already owned/ordered
// in another one) is listed once; a title is never ISBN evidence — the offer comes from the book's
// editions. The popup builds the Vinted search link itself and the owner clicks it.
import { collectionDetail } from './collector.mjs';

/** @typedef {{ database: import('node:sqlite').DatabaseSync }} Repo */

export const SHOPPING_LIMIT = 10;
const DEALS_LIMIT = 30;

/**
 * @param {Repo} repository
 * @param {{ at?: number, limit?: number }} [options]
 */
export function extensionShopping(repository, { at = Date.now(), limit = SHOPPING_LIMIT } = {}) {
  const series = /** @type {any[]} */ (
    repository.database.prepare('SELECT id FROM collector_series ORDER BY position, name').all()
  );
  /** @type {Set<string>} */
  const have = new Set();
  /** @type {any[]} */
  const wanted = [];
  for (const row of series) {
    const detail = collectionDetail(repository, String(row.id), {
      at,
      withUnassigned: false,
      withPulse: false,
    });
    const missing = detail.volumes.filter((/** @type {any} */ v) => v.state === 'missing');
    for (const volume of detail.volumes)
      if (volume.state === 'owned' || volume.state === 'ordered')
        for (const work of volume.works) have.add(work.workId);
    for (const volume of missing)
      wanted.push({
        volume,
        collection: detail.name,
        left: missing.length,
        total: detail.totals.volumes,
      });
  }
  // Closest to complete first, then the volumes the owner marked as wanted, then by number.
  wanted.sort(
    (a, b) =>
      a.left - b.left ||
      a.collection.localeCompare(b.collection, 'pl') ||
      Number(b.volume.priority) - Number(a.volume.priority) ||
      a.volume.number - b.volume.number,
  );
  /** @type {Set<string>} */
  const seen = new Set();
  /** @type {any[]} */
  const rows = [];
  for (const entry of wanted) {
    const works = /** @type {string[]} */ (
      entry.volume.works.map((/** @type {any} */ w) => w.workId)
    );
    if (works.some((id) => have.has(id) || seen.has(id))) continue;
    for (const id of works) seen.add(id);
    rows.push(entry);
  }
  const authors = authorsOf(
    repository,
    rows.map((entry) => entry.volume.works[0]?.workId).filter(Boolean),
  );
  const items = rows.map(({ volume, collection, left, total }) => {
    const cheapest = volume.cheapest;
    const inPrice =
      cheapest != null && volume.maxPrice != null && cheapest.price <= volume.maxPrice;
    return {
      volumeId: String(volume.id),
      collection,
      number: Number(volume.number),
      title: String(volume.title),
      author: authors.get(String(volume.works[0]?.workId ?? '')) ?? null,
      maxPrice: volume.maxPrice ?? null,
      offerPrice: cheapest ? Number(cheapest.price) : null,
      // The offer's own page (any source of the catalogue); the owner opens it with a click.
      offerUrl:
        cheapest && String(cheapest.url).startsWith('https://') ? String(cheapest.url) : null,
      offerSource: cheapest ? String(cheapest.source) : null,
      inPrice,
      left,
      total,
    };
  });
  // The notifications' input: every missing volume with an offer in the owner's price (not only the
  // first `limit` rows), each keyed by the offer's id; the price is the stored one.
  const deals = rows
    .map((entry, index) => ({ entry, item: items[index] }))
    .filter(({ item }) => item.inPrice && item.offerUrl)
    .slice(0, DEALS_LIMIT)
    .map(({ entry, item }) => ({
      offerId: String(entry.volume.cheapest.offerId),
      volumeId: item.volumeId,
      title: item.title,
      price: item.offerPrice,
      url: item.offerUrl,
      source: item.offerSource,
    }));
  return {
    total: items.length,
    inPrice: items.filter((item) => item.inPrice).length,
    items: items.slice(0, limit).map((item, index) => ({
      ...item,
      offerId: rows[index].volume.cheapest ? String(rows[index].volume.cheapest.offerId) : null,
    })),
    deals,
  };
}

/** work id → the first author, as stored. @param {Repo} repository @param {string[]} workIds */
function authorsOf(repository, workIds) {
  /** @type {Map<string, string>} */
  const map = new Map();
  if (!workIds.length) return map;
  for (const row of /** @type {any[]} */ (
    repository.database
      .prepare('SELECT id, authors_json FROM works WHERE id IN (SELECT value FROM json_each(?))')
      .all(JSON.stringify([...new Set(workIds)]))
  )) {
    try {
      const first = JSON.parse(String(row.authors_json || '[]'))[0];
      if (typeof first === 'string' && first.trim()) map.set(String(row.id), first.trim());
    } catch {
      /* unreadable authors: no author in the phrase */
    }
  }
  return map;
}
