// @ts-check
// „Kolekcja” - Czytanie (migration 160, 2026-11-28, asked for by the owner): what the owner has
// read. A volume is unread (no row), being read or read, with the day it was finished, a rating of
// 1-5 stars and a short note. The reading belongs to the volume, not to a copy. „Następny do
// przeczytania” is the first volume the owner has (owned, not skipped) that is not read or being
// read, in the order of the collection (volumes without a sub-series, then the sub-series in the
// owner's order, each by number).

/** @typedef {{ database: import('node:sqlite').DatabaseSync }} Repo */
/** @typedef {{ status: 'reading'|'read', startedOn: string|null, finishedOn: string|null, rating: number|null, note: string|null }} Reading */

const STATUSES = ['read', 'reading', 'unread'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** @param {string} code @param {number} [statusCode] @returns {never} */
function fail(code, statusCode = 400) {
  throw Object.assign(Error(code), { statusCode });
}

/** A calendar day as YYYY-MM-DD, or null for an empty value. @param {unknown} value */
function dayOf(value) {
  if (value === null || value === undefined || value === '') return null;
  const text = String(value);
  if (!DAY.test(text) || Number.isNaN(Date.parse(`${text}T00:00:00Z`))) return fail('INVALID_DATE');
  if (new Date(`${text}T00:00:00Z`).toISOString().slice(0, 10) !== text)
    return fail('INVALID_DATE');
  return text;
}

/** The reading of volumes by volume id (volumes never read are absent). @param {Repo} repository @param {string[]} volumeIds */
export function readingOf(repository, volumeIds) {
  /** @type {Map<string, Reading>} */
  const byVolume = new Map();
  if (!volumeIds.length) return byVolume;
  for (const row of /** @type {any[]} */ (
    repository.database
      .prepare(
        'SELECT * FROM collector_reading WHERE volume_id IN (SELECT value FROM json_each(?))',
      )
      .all(JSON.stringify(volumeIds))
  ))
    byVolume.set(String(row.volume_id), {
      status: row.status,
      startedOn: row.started_on ?? null,
      finishedOn: row.finished_on ?? null,
      rating: row.rating == null ? null : Number(row.rating),
      note: row.note ?? null,
    });
  return byVolume;
}

/**
 * Sets what the owner read of a volume. status 'read' | 'reading' | 'unread' (unread removes the
 * row); a day defaults to today when the status changes to it; the finish day and the rating exist
 * only for a read volume (dropped otherwise); a field that is not in the input is kept. A note,
 * a day or a rating without a status needs the volume to be read or being read already.
 * @param {Repo} repository @param {string} volumeId
 * @param {{ status?: unknown, startedOn?: unknown, finishedOn?: unknown, rating?: unknown, note?: unknown }} input
 * @returns {Reading|null} the reading now (null for an unread volume)
 */
export function setReading(repository, volumeId, input = {}, { now = () => new Date() } = {}) {
  const database = repository.database;
  if (!database.prepare('SELECT 1 FROM collector_volumes WHERE id=?').get(String(volumeId)))
    return fail('VOLUME_NOT_FOUND', 404);
  const before = readingOf(repository, [String(volumeId)]).get(String(volumeId)) ?? null;
  if (input.status !== undefined && !STATUSES.includes(String(input.status)))
    return fail('INVALID_STATUS');
  const status = input.status === undefined ? before?.status : String(input.status);
  if (!status) return fail('STATUS_REQUIRED');
  if (status === 'unread') {
    database.prepare('DELETE FROM collector_reading WHERE volume_id=?').run(String(volumeId));
    return null;
  }
  const today = now().toISOString().slice(0, 10);
  const changed = before?.status !== status;
  const startedOn = input.startedOn !== undefined ? dayOf(input.startedOn) : before?.startedOn;
  const finishedOn =
    status !== 'read'
      ? null
      : input.finishedOn !== undefined
        ? dayOf(input.finishedOn)
        : changed
          ? today
          : (before?.finishedOn ?? null);
  const first =
    status === 'reading' && changed && input.startedOn === undefined ? today : startedOn;
  if (finishedOn && finishedOn > today) return fail('INVALID_DATE');
  let rating = status === 'read' ? (before?.rating ?? null) : null;
  if (input.rating !== undefined) {
    if (input.rating === null || input.rating === '') rating = null;
    else {
      const value = Number(input.rating);
      if (!Number.isInteger(value) || value < 1 || value > 5) return fail('INVALID_RATING');
      if (status !== 'read') return fail('RATING_NEEDS_READ');
      rating = value;
    }
  }
  const note =
    input.note !== undefined
      ? String(input.note ?? '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 1000) || null
      : (before?.note ?? null);
  const at = now().toISOString();
  database
    .prepare(
      `INSERT INTO collector_reading(volume_id, status, started_on, finished_on, rating, note, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?)
       ON CONFLICT(volume_id) DO UPDATE SET status=excluded.status, started_on=excluded.started_on,
         finished_on=excluded.finished_on, rating=excluded.rating, note=excluded.note, updated_at=excluded.updated_at`,
    )
    .run(String(volumeId), status, first ?? null, finishedOn, rating, note, at, at);
  return {
    status: /** @type {'read'|'reading'} */ (status),
    startedOn: first ?? null,
    finishedOn,
    rating,
    note,
  };
}

/**
 * „Seria po kolei”: runs of consecutive volumes read without a gap, in the order of the collection
 * (volumes without a sub-series, then the sub-series in the owner's order, each by number; skipped
 * volumes are not in it). The longest run, the current run (the one holding the volume finished
 * last) and the volume to read next after the current run („czytaj dalej”). Pure.
 * @param {any[]} ordered the volumes of the collection in its order (rows of collectionDetail)
 */
export function readingStreak(ordered) {
  const point = (/** @type {any} */ row) => ({
    volumeId: String(row.id),
    number: Number(row.number),
    title: String(row.title),
    section: row.section ?? null,
  });
  /** @type {{ start: number, end: number, last: string }[]} */
  const runs = [];
  ordered.forEach((row, index) => {
    if (row.reading?.status !== 'read') return;
    const day = String(row.reading.finishedOn ?? '');
    const run = runs.at(-1);
    if (run && run.end === index - 1) {
      run.end = index;
      if (day > run.last) run.last = day;
    } else runs.push({ start: index, end: index, last: day });
  });
  const shape = (/** @type {{ start: number, end: number, last: string }} */ run) => ({
    length: run.end - run.start + 1,
    from: point(ordered[run.start]),
    to: point(ordered[run.end]),
    lastFinished: run.last || null,
  });
  /** @type {{ start: number, end: number, last: string }|null} */
  let longest = null;
  /** @type {{ start: number, end: number, last: string }|null} */
  let current = null;
  for (const run of runs) {
    const size = run.end - run.start;
    if (
      !longest ||
      size > longest.end - longest.start ||
      (size === longest.end - longest.start && run.last >= longest.last)
    )
      longest = run;
    if (!current || run.last >= current.last) current = run;
  }
  const after = current ? ordered[current.end + 1] : null;
  return {
    longest: longest ? shape(longest) : null,
    current: current ? shape(current) : null,
    next: after
      ? {
          ...point(after),
          owned: after.state === 'owned',
          state: after.state,
          reading: after.reading?.status === 'reading',
          cover: after.cover ?? null,
          // „Szukaj oferty” for a volume the owner does not have: the cheapest offer now.
          offer: after.cheapest
            ? {
                price: Number(after.cheapest.price),
                url: after.cheapest.url ?? null,
                source: after.cheapest.source ?? null,
              }
            : null,
        }
      : null,
    finished: Boolean(current && !after),
  };
}

/**
 * The best streaks across collections for the history: the longest run ever and the current run
 * that is longest (ties: the one finished last), each with its collection. Pure.
 * @param {{ id: string, name: string, streak: ReturnType<typeof readingStreak> }[]} collections
 */
export function bestStreaks(collections) {
  /** @type {any} */
  let longest = null;
  /** @type {any} */
  let current = null;
  for (const item of collections) {
    const mine = { collectionId: item.id, collection: item.name };
    const top = item.streak.longest;
    if (top && (!longest || top.length > longest.length)) longest = { ...top, ...mine };
    const now = item.streak.current;
    if (
      now &&
      (!current ||
        now.length > current.length ||
        (now.length === current.length && (now.lastFinished ?? '') > (current.lastFinished ?? '')))
    )
      current = { ...now, ...mine, next: item.streak.next, finished: item.streak.finished };
  }
  return { longest, current };
}

/**
 * „Przeczytane od A do Z”: every volume (all but the skipped) is read, with the first and the last
 * day of reading (the earliest start day, else finish day; the latest finish day). Two volumes at
 * least, a single book is no series. Null when not complete. Pure.
 * @param {any[]} rows
 */
export function readThrough(rows) {
  const counted = rows.filter((row) => row.state !== 'skipped');
  if (counted.length < 2 || !counted.every((row) => row.reading?.status === 'read')) return null;
  const starts = counted
    .map((row) => row.reading.startedOn ?? row.reading.finishedOn)
    .filter(Boolean)
    .sort();
  const ends = counted
    .map((row) => row.reading.finishedOn)
    .filter(Boolean)
    .sort();
  return { volumes: counted.length, firstOn: starts[0] ?? null, lastOn: ends.at(-1) ?? null };
}

/**
 * The reading of one collection's volumes (the rows of collectionDetail: state, skipped, section,
 * number, title, cover, reading) in the order of the collection. Pure.
 * @param {any[]} rows @param {string[]} [sections]
 */
export function readingSummary(rows, sections = []) {
  const counted = rows.filter((row) => row.state !== 'skipped');
  const read = counted.filter((row) => row.reading?.status === 'read');
  const base = counted.filter((row) => row.state === 'owned' || row.reading?.status === 'read');
  const byNumber = (/** @type {any} */ a, /** @type {any} */ b) => a.number - b.number;
  const ordered = [
    ...counted.filter((row) => !row.section || !sections.includes(row.section)).sort(byNumber),
    ...sections.flatMap((name) => counted.filter((row) => row.section === name).sort(byNumber)),
  ];
  const brief = (/** @type {any} */ row) => ({
    volumeId: row.id,
    number: row.number,
    title: row.title,
    section: row.section ?? null,
    cover: row.cover ?? null,
    startedOn: row.reading?.startedOn ?? null,
  });
  const rated = read.filter((row) => row.reading.rating != null);
  const next = ordered.find((row) => row.state === 'owned' && !row.reading);
  return {
    read: read.length,
    base: base.length,
    percent: base.length ? Math.round((read.length / base.length) * 100) : 0,
    allRead: base.length > 0 && read.length === base.length,
    reading: ordered.filter((row) => row.reading?.status === 'reading').map(brief),
    next: next ? brief(next) : null,
    streak: readingStreak(ordered),
    through: readThrough(counted),
    sectionsThrough: sections.flatMap((name) => {
      const through = readThrough(counted.filter((row) => row.section === name));
      return through ? [{ section: name, ...through }] : [];
    }),
    unread: base.length - read.length,
    rated: rated.length,
    average: rated.length
      ? Math.round((rated.reduce((sum, row) => sum + row.reading.rating, 0) / rated.length) * 10) /
        10
      : null,
  };
}

/**
 * The reading across the whole shelf for the shelf's top: what is being read, the next book of
 * every collection that has one, and the total progress. Pure.
 * @param {{ id: string, name: string, reading: ReturnType<typeof readingSummary> }[]} collections
 */
export function shelfReading(collections) {
  const tag = (/** @type {any} */ item, /** @type {any} */ collection) => ({
    ...item,
    collectionId: collection.id,
    collection: collection.name,
  });
  return {
    read: collections.reduce((sum, item) => sum + item.reading.read, 0),
    base: collections.reduce((sum, item) => sum + item.reading.base, 0),
    current: collections.flatMap((item) => item.reading.reading.map((one) => tag(one, item))),
    next: collections.flatMap((item) => (item.reading.next ? [tag(item.reading.next, item)] : [])),
    // „Seria po kolei”: the current run of every collection that has one of 2+ volumes, longest first.
    streaks: collections
      .flatMap((item) =>
        item.reading.streak.current && item.reading.streak.current.length >= 2
          ? [
              {
                ...item.reading.streak.current,
                collectionId: item.id,
                collection: item.name,
                longest: item.reading.streak.longest?.length ?? 0,
                next: item.reading.streak.next,
                finished: item.reading.streak.finished,
              },
            ]
          : [],
      )
      .sort((a, b) => b.length - a.length)
      .slice(0, 4),
  };
}

/**
 * „Historia” of reading: read this year and altogether, the average rating, the 12 months, the
 * spread of ratings and the latest read volumes. A volume without a finish day counts as read but
 * not in a month.
 * @param {Repo} repository
 */
export function readingHistory(repository, { at = Date.now(), limit = 12 } = {}) {
  const rows = /** @type {any[]} */ (
    repository.database
      .prepare(
        `SELECT r.status, r.started_on AS startedOn, r.finished_on AS finishedOn, r.rating, r.note,
                v.id AS volumeId, v.number, v.title, v.skipped, s.id AS collectionId, s.name AS collection
           FROM collector_reading r JOIN collector_volumes v ON v.id = r.volume_id JOIN collector_series s ON s.id = v.series_id
          ORDER BY r.finished_on IS NULL, r.finished_on DESC, r.updated_at DESC`,
      )
      .all()
  );
  const read = rows.filter((row) => row.status === 'read');
  const now = new Date(at);
  const year = String(now.getUTCFullYear());
  /** @type {{ month: string, read: number }[]} */
  const months = [];
  for (let back = 11; back >= 0; back -= 1)
    months.push({
      month: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1))
        .toISOString()
        .slice(0, 7),
      read: 0,
    });
  for (const row of read) {
    const month = months.find((item) => item.month === String(row.finishedOn ?? '').slice(0, 7));
    if (month) month.read += 1;
  }
  const rated = read.filter((row) => row.rating != null);
  const owned = Number(
    /** @type {any} */ (
      repository.database
        .prepare(
          `SELECT count(*) AS n FROM collector_volumes v
            WHERE v.skipped = 0 AND EXISTS (SELECT 1 FROM collector_copies c WHERE c.volume_id = v.id AND c.status = 'owned')
              AND NOT EXISTS (SELECT 1 FROM collector_reading r WHERE r.volume_id = v.id AND r.status = 'read')`,
        )
        .get()
    ).n,
  );
  return {
    read: read.length,
    reading: rows.filter((row) => row.status === 'reading').length,
    thisYear: read.filter((row) => String(row.finishedOn ?? '').startsWith(year)).length,
    average: rated.length
      ? Math.round((rated.reduce((sum, row) => sum + Number(row.rating), 0) / rated.length) * 10) /
        10
      : null,
    rated: rated.length,
    toRead: owned,
    months,
    ratings: [1, 2, 3, 4, 5].map((stars) => ({
      stars,
      count: rated.filter((row) => Number(row.rating) === stars).length,
    })),
    recent: read.slice(0, limit).map((row) => ({
      volumeId: String(row.volumeId),
      number: Number(row.number),
      title: String(row.title),
      collectionId: String(row.collectionId),
      collection: String(row.collection),
      finishedOn: row.finishedOn ?? null,
      rating: row.rating == null ? null : Number(row.rating),
      note: row.note ?? null,
    })),
  };
}
