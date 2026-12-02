// @ts-check
// „Rzadkość tomu” (2026-11-29, free hand, no owner input): how often a volume shows up on the
// market, from the offers the app has already seen. An appearance is an offer of an edition of a
// book linked to the volume (ISBN evidence only, as everywhere in „Kolekcja”), counted once on the
// day the app first saw it. The window is the last 365 days, but never longer than the app has been
// seeing offers at all, so a young database does not call everything rare. No migration, read only.

/** @typedef {{ database: import('node:sqlite').DatabaseSync }} Repo */
/** @typedef {{ level: 'rare'|'uncommon'|'common'|'unseen'|null, listings: number, windowDays: number, everyDays: number|null, lastDays: number|null, median: number|null, buyable: number }} Pulse */

const DAY_MS = 86_400_000;
export const WINDOW_DAYS = 365;
/** Below this many days of observation the app does not name a level. */
export const MIN_WINDOW_DAYS = 21;
/**
 * A volume that shows up once in this many days or less often is rare; so is one listed only once
 * in the whole window (at least MIN_WINDOW_DAYS long), which matters while the database is young.
 */
export const RARE_EVERY_DAYS = 60;
export const UNCOMMON_EVERY_DAYS = 10;

/** @param {number[]} values */
function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

/**
 * The market pulse of one volume from its appearances. Pure (tested).
 * @param {{ seenAt: number, price: number|null, buyable: boolean }[]} appearances
 * @param {{ at: number, since: number|null, linked?: boolean }} options since = when the app first
 *   saw any offer; linked = false for a volume without a catalogue book (nothing is known of it)
 * @returns {Pulse}
 */
export function pulseOf(appearances, { at, since, linked = true }) {
  // From the very moment the app first saw an offer (offers imported then count), a year at most.
  const from = since == null ? at : Math.max(since, at - WINDOW_DAYS * DAY_MS);
  const windowDays = Math.max(0, Math.floor((at - from) / DAY_MS));
  const inWindow = appearances.filter((item) => item.seenAt >= from && item.seenAt <= at);
  const listings = inWindow.length;
  const last = appearances.reduce((max, item) => Math.max(max, item.seenAt), -Infinity);
  const everyDays = listings && windowDays ? Math.max(1, Math.round(windowDays / listings)) : null;
  /** @type {Pulse['level']} */
  let level = null;
  if (linked && windowDays >= MIN_WINDOW_DAYS)
    level =
      listings === 0
        ? 'unseen'
        : listings === 1 || Number(everyDays) >= RARE_EVERY_DAYS
          ? 'rare'
          : Number(everyDays) >= UNCOMMON_EVERY_DAYS
            ? 'uncommon'
            : 'common';
  return {
    level,
    listings,
    windowDays,
    everyDays,
    lastDays: Number.isFinite(last) ? Math.max(0, Math.floor((at - last) / DAY_MS)) : null,
    median: median(
      inWindow.map((item) => item.price).filter((price) => price != null && price < 1_000_000),
    ),
    buyable: appearances.filter((item) => item.buyable).length,
  };
}

/** When the app first saw an offer at all (ms), or null for an empty database. @param {Repo} repository */
export function observedSince(repository) {
  const row = /** @type {any} */ (
    repository.database
      .prepare('SELECT min(first_seen_at) AS since FROM offers WHERE first_seen_at IS NOT NULL')
      .get()
  );
  const value = row?.since == null ? NaN : Date.parse(String(row.since));
  return Number.isFinite(value) ? value : null;
}

/**
 * The pulse of every given volume (by volume id), from the offers of the editions of its linked
 * books (links the owner removed do not count). One query for all of them.
 * @param {Repo} repository @param {string[]} volumeIds
 * @returns {Map<string, Pulse>}
 */
export function volumePulses(repository, volumeIds, { at = Date.now(), since = undefined } = {}) {
  /** @type {Map<string, Pulse>} */
  const pulses = new Map();
  if (!volumeIds.length) return pulses;
  const start = since === undefined ? observedSince(repository) : since;
  /** @type {Map<string, { seenAt: number, price: number|null, buyable: boolean }[]>} */
  const byVolume = new Map(volumeIds.map((id) => [id, []]));
  const linked = new Set(
    repository.database
      .prepare(
        `SELECT DISTINCT volume_id AS id FROM collector_volume_works
          WHERE volume_id IN (SELECT value FROM json_each(?)) AND match_by <> 'excluded'`,
      )
      .all(JSON.stringify(volumeIds))
      .map((/** @type {any} */ row) => String(row.id)),
  );
  for (const row of /** @type {any[]} */ (
    repository.database
      .prepare(
        `SELECT l.volume_id AS volumeId, o.id, o.first_seen_at AS seenAt, o.current_price AS price,
                o.availability IN ('available','unconfirmed') AS buyable
           FROM (SELECT DISTINCT value FROM json_each(?)) selected
           CROSS JOIN collector_volume_works l ON l.volume_id = selected.value
           CROSS JOIN editions e ON e.work_id = l.work_id AND e.is_unknown = 0
           CROSS JOIN offer_matches m ON m.edition_id = e.id AND m.status = 'active'
           CROSS JOIN offers o ON o.id = m.offer_id
          WHERE l.match_by <> 'excluded'
            AND o.first_seen_at IS NOT NULL`,
      )
      .all(JSON.stringify(volumeIds))
  )) {
    const seenAt = Date.parse(String(row.seenAt));
    if (!Number.isFinite(seenAt)) continue;
    byVolume.get(String(row.volumeId))?.push({
      seenAt,
      price: row.price == null ? null : Number(row.price),
      buyable: Boolean(row.buyable),
    });
  }
  for (const [id, appearances] of byVolume)
    pulses.set(id, pulseOf(appearances, { at, since: start, linked: linked.has(id) }));
  return pulses;
}
