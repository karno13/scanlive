// @ts-check
// Sniper ISBN rotation: every Polish edition with an ISBN-13 and no buyable offer is searched on
// Vinted by its ISBN, one per sniper run, the longest-unsearched first. Vinted matches the ISBN in
// a listing's description, so a new listing of a title we hold no offer for is found without its
// name being guessed. An ISBN that gave nothing returns after a growing gap (BACKOFF_DAYS), one
// that gave something starts over. What was searched, when and with what result is kept in
// app_preferences (no table); the counts come from the scan's own record (scan_runs context.results).
// Proof of assignment is unchanged: only the ISBN on the listing page, never this search phrase.
import { isPolishLanguage } from './price-targets.mjs';

const DAY = 86_400_000;
const KEY = 'sniper_isbn_memory_v1';
const STATUS_KEY = 'sniper_isbn_rotation_status_v1';
/** Entries not searched for this long are dropped (the longest gap is 30 days). */
const FORGET_DAYS = 60;
const ISBN_13 = /^97[89]\d{10}$/;
/** Gap before an ISBN that found nothing is searched again, by the number of misses in a row. */
export const BACKOFF_DAYS = [3, 7, 14, 30];
/** An offer not seen for this long no longer counts as buyable (as deals.mjs STALE_DAYS). */
const STALE_DAYS = 14;
const BUYABLE = "'available','unconfirmed'";

/** @typedef {{ at: string, count: number | null, misses: number }} IsbnMemory */

/** @param {number} misses */
export const backoffDays = (misses) =>
  misses > 0 ? BACKOFF_DAYS[Math.min(misses, BACKOFF_DAYS.length) - 1] : 0;

/** What was searched: ISBN → when, how many offers it gave, misses in a row. @param {{ database: any }} repository */
export function readIsbnMemory(repository) {
  try {
    const row = repository.database
      .prepare('SELECT value_json FROM app_preferences WHERE key=?')
      .get(KEY);
    const saved = row ? JSON.parse(String(row.value_json)) : {};
    /** @type {Map<string, IsbnMemory>} */
    const memory = new Map();
    for (const [isbn, entry] of Object.entries(saved ?? {})) {
      const item = /** @type {any} */ (entry);
      if (!ISBN_13.test(isbn) || !Number.isFinite(Date.parse(item?.at))) continue;
      memory.set(isbn, {
        at: String(item.at),
        count: Number.isFinite(item.count) ? Number(item.count) : null,
        misses: Number.isInteger(item.misses) && item.misses > 0 ? item.misses : 0,
      });
    }
    return memory;
  } catch {
    return new Map();
  }
}

/** @param {{ database: any }} repository @param {Map<string, IsbnMemory>} memory @param {number} at */
function writeIsbnMemory(repository, memory, at) {
  repository.database
    .prepare(
      'INSERT INTO app_preferences(key,value_json,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,updated_at=excluded.updated_at',
    )
    .run(KEY, JSON.stringify(Object.fromEntries(memory)), new Date(at).toISOString());
}

/**
 * Notes that the ISBNs were searched by the scan saved at or after `since`. The count is what the
 * scan recorded for that phrase on Vinted; a phrase it has no finished result for (not searched,
 * source failed) only moves the search time, so the rotation goes on and a failure is no "miss".
 * @param {{ database: any }} repository
 * @param {string[]} isbns
 * @param {{ since: string, at?: number }} options
 */
export function recordIsbnSearches(repository, isbns, { since, at = Date.now() }) {
  const wanted = new Set(isbns.filter((isbn) => ISBN_13.test(isbn)));
  if (!wanted.size) return;
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const row of repository.database
    .prepare('SELECT summary_json FROM scan_runs WHERE scanned_at>=? ORDER BY scanned_at')
    .all(since)) {
    let results = [];
    try {
      results = JSON.parse(String(row.summary_json))?.context?.results ?? [];
    } catch {}
    for (const result of results)
      if (result?.source === 'Vinted' && result.status === 'ok' && wanted.has(result.query))
        counts.set(result.query, Number(result.count) || 0);
  }
  const memory = readIsbnMemory(repository);
  for (const [isbn, entry] of memory)
    if (at - Date.parse(entry.at) > FORGET_DAYS * DAY) memory.delete(isbn);
  for (const isbn of wanted) {
    const before = memory.get(isbn);
    const count = counts.get(isbn);
    memory.set(isbn, {
      at: new Date(at).toISOString(),
      count: count ?? before?.count ?? null,
      misses:
        count === undefined ? (before?.misses ?? 0) : count > 0 ? 0 : (before?.misses ?? 0) + 1,
    });
  }
  writeIsbnMemory(repository, memory, at);
}

/**
 * ISBN-13 of Polish editions of kept works with no buyable offer (an edition with no language
 * stated counts as Polish, as everywhere else).
 * @param {{ database: any }} repository
 * @param {{ at?: number }} [options]
 */
export function editionsWithoutOffer(repository, { at = Date.now() } = {}) {
  const rows = repository.database
    .prepare(
      `SELECT DISTINCT i.normalized_value AS isbn, e.language AS language
       FROM edition_identifiers i JOIN editions e ON e.id=i.edition_id
       WHERE i.scheme='isbn13' AND e.is_unknown=0
         AND NOT EXISTS (SELECT 1 FROM removed_works r WHERE r.work_id=e.work_id)
         AND NOT EXISTS (
           SELECT 1 FROM offer_matches m JOIN offers o ON o.id=m.offer_id
           WHERE m.edition_id=e.id AND m.status='active' AND o.availability IN (${BUYABLE})
             AND (o.last_seen_at IS NULL OR o.last_seen_at >= ?))
       ORDER BY i.normalized_value`,
    )
    .all(new Date(at - STALE_DAYS * DAY).toISOString());
  return [
    ...new Set(
      rows
        .filter((row) => ISBN_13.test(String(row.isbn)) && isPolishLanguage(row.language))
        .map((row) => String(row.isbn)),
    ),
  ];
}

/**
 * The queue as the last sniper run saw it (with the valuable ISBNs and switched-off phrases left
 * out, as there): for the sniper panel, without recomputing the valuable targets on each refresh.
 * @param {{ database: any }} repository
 * @param {{ total: number, due: unknown[], waiting: number }} queue
 * @param {number} at
 */
export function saveIsbnRotationStatus(repository, queue, at) {
  const status = { inRotation: queue.total, due: queue.due.length, waiting: queue.waiting };
  repository.database
    .prepare(
      'INSERT INTO app_preferences(key,value_json,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,updated_at=excluded.updated_at',
    )
    .run(STATUS_KEY, JSON.stringify(status), new Date(at).toISOString());
}

/** @param {{ database: any }} repository @returns {{ inRotation: number, due: number, waiting: number } | null} */
export function readIsbnRotationStatus(repository) {
  try {
    const row = repository.database
      .prepare('SELECT value_json FROM app_preferences WHERE key=?')
      .get(STATUS_KEY);
    const saved = row ? JSON.parse(String(row.value_json)) : null;
    if (!saved || !Number.isFinite(saved.inRotation)) return null;
    return {
      inRotation: Number(saved.inRotation),
      due: Number(saved.due) || 0,
      waiting: Number(saved.waiting) || 0,
    };
  } catch {
    return null;
  }
}

/**
 * The rotation queue: ISBNs due now, the longest-unsearched first (never searched before any),
 * and how many wait out a backoff.
 * @param {{ database: any }} repository
 * @param {{ at?: number, exclude?: Iterable<string>, allow?: (isbns: string[]) => string[] }} [options]
 *   `exclude`: ISBNs asked elsewhere (the valuable ones); `allow`: drops switched-off phrases.
 */
export function isbnRotation(repository, { at = Date.now(), exclude = [], allow } = {}) {
  const skip = new Set(exclude);
  let isbns = editionsWithoutOffer(repository, { at }).filter((isbn) => !skip.has(isbn));
  if (allow) isbns = allow(isbns);
  const memory = readIsbnMemory(repository);
  /** @type {{ phrase: string, at: number }[]} */
  const due = [];
  let waiting = 0;
  let nextAt = Infinity;
  for (const isbn of isbns) {
    const entry = memory.get(isbn);
    const last = entry ? Date.parse(entry.at) : -Infinity;
    // After a search that found something but left no buyable offer, at least a day's gap.
    const gap = entry ? (entry.misses > 0 ? backoffDays(entry.misses) : entry.count ? 1 : 0) : 0;
    const returns = entry ? last + gap * DAY : -Infinity;
    if (returns > at) {
      waiting++;
      nextAt = Math.min(nextAt, returns);
    } else due.push({ phrase: isbn, at: last });
  }
  due.sort((a, b) => a.at - b.at || a.phrase.localeCompare(b.phrase));
  return {
    total: isbns.length,
    due: due.map((item) => ({ phrase: item.phrase })),
    waiting,
    nextAt: Number.isFinite(nextAt) ? nextAt : null,
  };
}
