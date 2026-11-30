// @ts-check
// „Szukam lepszego egzemplarza”: a volume the owner has, but in a condition they want to replace.
// The owner names the least condition worth buying again („co najmniej bardzo dobry”); the offers of
// the volume's books (through their editions, as everywhere in „Kolekcja”) in that condition or
// better are listed in „Braki”, cheapest first. Kept in app_preferences (volume id → condition), no
// migration; a removed volume simply drops out.
import { collectionDetail, volumeOffers } from './collector.mjs';

/** @typedef {{ database: import('node:sqlite').DatabaseSync, transaction: (work: () => any) => any }} Repo */

const KEY = 'collector_upgrades';
/** Condition classes from worst to best; „unknown” never counts as better. */
export const CONDITION_RANK = { poor: 0, satisfactory: 1, good: 2, very_good: 3, new: 4 };
const WANTED = ['good', 'very_good', 'new'];

/** @param {string} code @param {number} [statusCode] */
function fail(code, statusCode = 400) {
  throw Object.assign(new Error(code), { statusCode });
}

/** volume id → the least condition wanted. @param {Repo} repository @returns {Record<string, string>} */
export function upgradeWishes(repository) {
  const row = /** @type {any} */ (
    repository.database.prepare('SELECT value_json FROM app_preferences WHERE key=?').get(KEY)
  );
  try {
    const value = row ? JSON.parse(String(row.value_json)) : {};
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

/**
 * Starts (condition „good” | „very_good” | „new”) or stops (null) looking for a better copy.
 * @param {Repo} repository @param {string} volumeId @param {{ condition?: unknown }} input
 */
export function setUpgradeWish(repository, volumeId, input = {}, { now = () => new Date() } = {}) {
  if (
    !repository.database.prepare('SELECT 1 FROM collector_volumes WHERE id=?').get(String(volumeId))
  )
    fail('VOLUME_NOT_FOUND', 404);
  const condition =
    input.condition == null || input.condition === '' ? null : String(input.condition);
  if (condition !== null && !WANTED.includes(condition)) fail('INVALID_CONDITION');
  const wishes = upgradeWishes(repository);
  if (condition) wishes[String(volumeId)] = condition;
  else delete wishes[String(volumeId)];
  repository.database
    .prepare(
      `INSERT INTO app_preferences(key, value_json, updated_at) VALUES (?,?,?)
       ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json, updated_at=excluded.updated_at`,
    )
    .run(KEY, JSON.stringify(wishes), now().toISOString());
  return { volumeId: String(volumeId), condition };
}

/**
 * The offers that would be a better copy: buyable, with a price, in the wanted condition or better.
 * Pure (tested).
 * @template {{ buyable: boolean, price: number|null, condition: string }} T
 * @param {T[]} offers @param {string} wanted
 * @returns {T[]}
 */
export function betterOffers(offers, wanted) {
  const least = CONDITION_RANK[/** @type {keyof typeof CONDITION_RANK} */ (wanted)] ?? 99;
  return offers
    .filter(
      (offer) =>
        offer.buyable &&
        offer.price != null &&
        (CONDITION_RANK[/** @type {keyof typeof CONDITION_RANK} */ (offer.condition)] ?? -1) >=
          least,
    )
    .sort((a, b) => Number(a.price) - Number(b.price));
}

/**
 * Every volume the owner looks for a better copy of, with its collection, the owner's best copy and
 * the cheapest better offer now (null when none).
 * @param {Repo} repository
 */
export function collectorUpgrades(repository, { at = Date.now() } = {}) {
  const wishes = upgradeWishes(repository);
  const ids = Object.keys(wishes);
  if (!ids.length) return { items: [], summary: { wanted: 0, withOffer: 0 } };
  const seriesIds = repository.database
    .prepare(
      'SELECT DISTINCT series_id AS id FROM collector_volumes WHERE id IN (SELECT value FROM json_each(?))',
    )
    .all(JSON.stringify(ids))
    .map((/** @type {any} */ row) => String(row.id));
  const items = [];
  for (const seriesId of seriesIds) {
    const detail = /** @type {any} */ (
      collectionDetail(repository, seriesId, { at, withUnassigned: false })
    );
    for (const volume of detail.volumes) {
      const wanted = wishes[volume.id];
      if (!wanted) continue;
      const own = /** @type {any[]} */ (volume.copies)
        .filter((copy) => copy.status === 'owned')
        .map((copy) => copy.condition)
        .filter(Boolean)
        .sort(
          (a, b) =>
            (CONDITION_RANK[/** @type {keyof typeof CONDITION_RANK} */ (b)] ?? -1) -
            (CONDITION_RANK[/** @type {keyof typeof CONDITION_RANK} */ (a)] ?? -1),
        )[0];
      const offers = betterOffers(volumeOffers(repository, volume.id).items, wanted);
      items.push({
        collectionId: detail.id,
        collection: detail.name,
        volumeId: volume.id,
        number: volume.number,
        title: volume.title,
        cover: volume.cover,
        wanted,
        own: own ?? null,
        offers: offers.length,
        best: offers[0]
          ? {
              price: offers[0].price,
              condition: offers[0].condition,
              source: offers[0].source,
              url: offers[0].url,
              offerId: offers[0].offerId,
            }
          : null,
      });
    }
  }
  items.sort(
    (a, b) =>
      Number(Boolean(b.best)) - Number(Boolean(a.best)) ||
      Number(a.best?.price ?? 0) - Number(b.best?.price ?? 0) ||
      a.number - b.number,
  );
  return {
    items,
    summary: { wanted: items.length, withOffer: items.filter((item) => item.best).length },
  };
}
