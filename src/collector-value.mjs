// @ts-check
// „Wartość półki w czasie” (Kolekcja, 2026-11-29, free hand, no owner input): one point a day of the
// shelf — its value (valuations of the owned volumes), how many volumes the owner has, what was paid
// and what finishing every collection costs now — written when the shelf is opened, kept for 400
// days in one app_preferences row (no migration). The shelf shows the change of value over 30 days,
// „Historia” the line of the last year. Valuations move with the market, so the line is the market's
// view of the shelf, not a price the owner would get.

/** @typedef {{ database: import('node:sqlite').DatabaseSync }} Repo */
/** @typedef {{ day: string, value: number, owned: number, spent: number, finish: number }} ValuePoint */

export const VALUE_KEY = 'collector_value_days';
export const VALUE_DAYS = 400;
const DAY = 24 * 60 * 60 * 1000;
const WARSAW = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw' });

/** The calendar day in Poland (YYYY-MM-DD): a visit at 00:30 belongs to the new day. Pure. */
export function warsawDay(/** @type {Date} */ date) {
  return WARSAW.format(date);
}

/** @param {Repo} repository @returns {Record<string, number[]>} */
function readDays(repository) {
  const row = /** @type {any} */ (
    repository.database.prepare('SELECT value_json FROM app_preferences WHERE key=?').get(VALUE_KEY)
  );
  if (!row) return {};
  try {
    const value = JSON.parse(String(row.value_json));
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

/** Points oldest first, the malformed ones skipped. Pure. @param {Record<string, unknown>} days */
export function valuePoints(days) {
  return Object.entries(days)
    .filter(
      ([day, row]) =>
        /^\d{4}-\d{2}-\d{2}$/.test(day) &&
        Array.isArray(row) &&
        row.length >= 4 &&
        row.every((n) => Number.isFinite(n)),
    )
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([day, row]) => {
      const [value, owned, spent, finish] = /** @type {number[]} */ (row);
      return { day, value, owned, spent, finish };
    });
}

/**
 * Today's point (replacing an earlier one of the same day), older than VALUE_DAYS dropped.
 * @param {Repo} repository @param {{ value: number, owned: number, spent: number, finish: number }} point
 */
export function recordShelfValue(repository, point, { now = () => new Date() } = {}) {
  const at = now();
  const day = warsawDay(at);
  const oldest = warsawDay(new Date(at.getTime() - VALUE_DAYS * DAY));
  // Owned volumes with no valuation at all for a moment (offers gone, a short window) is not a
  // shelf worth 0 zł: no point that day rather than a false drop.
  if (point.owned > 0 && !(point.value > 0)) return;
  const days = readDays(repository);
  const row = [point.value, point.owned, point.spent, point.finish].map((n) =>
    Math.max(0, Math.round(Number(n) || 0)),
  );
  const known = days[day];
  if (Array.isArray(known) && known.length === row.length && known.every((n, i) => n === row[i]))
    return;
  days[day] = row;
  for (const key of Object.keys(days)) if (key < oldest) delete days[key];
  repository.database
    .prepare(
      `INSERT INTO app_preferences(key, value_json, updated_at) VALUES (?,?,?)
       ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json, updated_at=excluded.updated_at`,
    )
    .run(VALUE_KEY, JSON.stringify(days), at.toISOString());
}

/**
 * The line and the change of value against the last point at least `span` days old (or the first
 * point, when the line is younger). Pure (tested).
 * @param {ValuePoint[]} points
 */
export function valueTrend(points, { span = 30 } = {}) {
  if (!points.length) return { points, change: null, since: null };
  const last = points[points.length - 1];
  const limit = new Date(Date.parse(`${last.day}T00:00:00Z`) - span * DAY)
    .toISOString()
    .slice(0, 10);
  const base = [...points].reverse().find((point) => point.day <= limit) ?? points[0];
  if (base === last) return { points, change: null, since: null };
  return { points, change: last.value - base.value, since: base.day };
}

/** The shelf's value over time, for the shelf and „Historia”. @param {Repo} repository */
export function shelfValueTrend(repository) {
  return valueTrend(valuePoints(readDays(repository)));
}
