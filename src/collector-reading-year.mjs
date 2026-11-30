// @ts-check
// „Kolekcja” - Rok w książkach (2026-11-28, asked for by the owner): the reading goal („X tomów
// w roku”, one number per calendar year in app_preferences, no migration) with the pace and the
// forecast, and the summary of a year in the style of Letterboxd / Spotify Wrapped: the covers of
// the volumes read that year with their ratings, the best rated one, the collection read most, the
// month with the most reads. Reading never feeds buying, deals or the sniper.
import { collectionDetail } from './collector.mjs';

/** @typedef {{ database: import('node:sqlite').DatabaseSync }} Repo */

const GOALS_KEY = 'collector_reading_goals';
const MAX_GOAL = 1000;

/** @param {string} code @param {number} [statusCode] @returns {never} */
function fail(code, statusCode = 400) {
  throw Object.assign(Error(code), { statusCode });
}

/** The goals by year: { '2026': 24 }. @param {Repo} repository @returns {Record<string, number>} */
export function readingGoals(repository) {
  const row = /** @type {any} */ (
    repository.database.prepare('SELECT value_json FROM app_preferences WHERE key=?').get(GOALS_KEY)
  );
  try {
    const parsed = JSON.parse(row?.value_json ?? '{}');
    /** @type {Record<string, number>} */
    const goals = {};
    for (const [year, target] of Object.entries(parsed ?? {}))
      if (/^\d{4}$/.test(year) && Number.isInteger(target) && /** @type {number} */ (target) > 0)
        goals[year] = /** @type {number} */ (target);
    return goals;
  } catch {
    return {};
  }
}

/**
 * Sets (or, with an empty target, removes) the goal of a year.
 * @param {Repo} repository @param {unknown} year @param {unknown} target
 */
export function setReadingGoal(repository, year, target, { now = () => new Date() } = {}) {
  const key = String(year ?? '');
  if (!/^\d{4}$/.test(key)) return fail('INVALID_YEAR');
  const goals = readingGoals(repository);
  if (target === null || target === undefined || target === '' || Number(target) === 0)
    delete goals[key];
  else {
    const value = Number(target);
    if (!Number.isInteger(value) || value < 1 || value > MAX_GOAL) return fail('INVALID_GOAL');
    goals[key] = value;
  }
  repository.database
    .prepare(
      'INSERT INTO app_preferences(key,value_json,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,updated_at=excluded.updated_at',
    )
    .run(GOALS_KEY, JSON.stringify(goals), now().toISOString());
  return { year: key, goal: goals[key] ?? null };
}

/**
 * The goal against the calendar: how many should be read by today, the forecast for the end of the
 * year at the current pace and the lead or lag. Pure; null for a year that has not begun.
 * @param {number} read @param {number|null} goal @param {number} year @param {Date} now
 */
export function readingPace(read, goal, year, now) {
  const current = now.getUTCFullYear();
  if (year > current) return null;
  const start = Date.UTC(year, 0, 1);
  const days = (Date.UTC(year + 1, 0, 1) - start) / 86400000;
  if (year < current)
    return {
      finished: true,
      forecast: read,
      expected: goal,
      ahead: goal == null ? null : read - goal,
      left: goal == null ? null : Math.max(0, goal - read),
      day: days,
      days,
      daysLeft: 0,
    };
  const day = Math.floor((now.getTime() - start) / 86400000) + 1;
  const expected = goal == null ? null : Math.round((goal * day) / days);
  return {
    finished: false,
    day,
    days,
    forecast: Math.round((read / day) * days),
    expected,
    ahead: expected == null ? null : read - expected,
    left: goal == null ? null : Math.max(0, goal - read),
    daysLeft: days - day,
  };
}

/**
 * The year of reading: goal, pace, the volumes read with covers and stars, the best rated, the
 * collection read most and the busiest month.
 * @param {Repo} repository @param {unknown} [yearInput]
 */
export function readingYear(
  repository,
  yearInput,
  { now = () => new Date(), at = Date.now() } = {},
) {
  const today = now();
  const year =
    yearInput === undefined || yearInput === null || yearInput === ''
      ? today.getUTCFullYear()
      : Number(yearInput);
  if (!Number.isInteger(year) || year < 1900 || year > 2999) return fail('INVALID_YEAR');
  const database = repository.database;
  const found = /** @type {any[]} */ (
    database
      .prepare(
        `SELECT DISTINCT substr(finished_on,1,4) AS year FROM collector_reading
          WHERE status='read' AND finished_on IS NOT NULL`,
      )
      .all()
  ).map((row) => Number(row.year));
  const years = [...new Set([...found, today.getUTCFullYear()])].sort((a, b) => b - a);
  const rows = /** @type {any[]} */ (
    database
      .prepare(
        `SELECT r.finished_on AS finishedOn, r.rating, r.note, v.id AS volumeId, v.number, v.title,
                v.series_id AS collectionId, s.name AS collection
           FROM collector_reading r JOIN collector_volumes v ON v.id = r.volume_id
           JOIN collector_series s ON s.id = v.series_id
          WHERE r.status='read' AND r.finished_on LIKE ?
          ORDER BY r.finished_on, v.number`,
      )
      .all(`${year}-%`)
  );
  /** @type {Map<string, Map<string, string|null>>} */
  const covers = new Map();
  for (const id of new Set(rows.map((row) => String(row.collectionId))))
    covers.set(
      id,
      new Map(
        collectionDetail(repository, id, { at, withUnassigned: false }).volumes.map((volume) => [
          volume.id,
          volume.cover,
        ]),
      ),
    );
  const books = rows.map((row) => ({
    volumeId: String(row.volumeId),
    number: Number(row.number),
    title: String(row.title),
    collectionId: String(row.collectionId),
    collection: String(row.collection),
    finishedOn: String(row.finishedOn),
    rating: row.rating == null ? null : Number(row.rating),
    note: row.note ?? null,
    cover: covers.get(String(row.collectionId))?.get(String(row.volumeId)) ?? null,
  }));
  const months = Array.from({ length: 12 }, (_, index) => ({
    month: `${year}-${String(index + 1).padStart(2, '0')}`,
    read: books.filter((book) => Number(book.finishedOn.slice(5, 7)) === index + 1).length,
  }));
  const busiest = months.reduce((top, item) => (item.read > top.read ? item : top), months[0]);
  // Best rated: the highest stars, then the latest finished.
  /** @type {(typeof books)[number]|null} */
  let best = null;
  for (const book of books)
    if (
      book.rating != null &&
      (!best ||
        book.rating > Number(best.rating) ||
        (book.rating === best.rating && book.finishedOn >= best.finishedOn))
    )
      best = book;
  /** @type {Map<string, { id: string, name: string, read: number }>} */
  const byCollection = new Map();
  for (const book of books) {
    const item = byCollection.get(book.collectionId) ?? {
      id: book.collectionId,
      name: book.collection,
      read: 0,
    };
    item.read += 1;
    byCollection.set(book.collectionId, item);
  }
  const top =
    [...byCollection.values()].sort(
      (a, b) => b.read - a.read || a.name.localeCompare(b.name, 'pl'),
    )[0] ?? null;
  const rated = books.filter((book) => book.rating != null);
  const goal = readingGoals(repository)[String(year)] ?? null;
  return {
    year,
    years,
    goal,
    read: books.length,
    percent: goal ? Math.min(100, Math.round((books.length / goal) * 100)) : null,
    pace: readingPace(books.length, goal, year, today),
    average: rated.length
      ? Math.round(
          (rated.reduce((sum, book) => sum + Number(book.rating), 0) / rated.length) * 10,
        ) / 10
      : null,
    books,
    months,
    busiest: busiest.read ? busiest : null,
    best,
    topCollection: top,
  };
}
