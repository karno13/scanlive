// @ts-check
// Tryb „Mój” as a collection (2026-11-28, asked for by the owner): what the owner has of each book
// in their series (migration 153). 'owned' = on the shelf, 'ordered' = bought, on its way,
// 'skipped' = not collected (does not count as missing); no row = missing. The collected books
// (any status) leave „Okazje”, the alerts and the sniper of „my series”: the owner looks for what is
// missing. Organisation only, never ISBN evidence.

export const COLLECTION_STATUSES = /** @type {const} */ (['owned', 'ordered', 'skipped']);
const MAX_BULK = 500;

/** @typedef {{ database: import('node:sqlite').DatabaseSync }} Repo */
/** @typedef {'owned'|'ordered'|'skipped'} CollectionStatus */

/** @param {string} code @param {number} [statusCode] */
function fail(code, statusCode = 400) {
  throw Object.assign(Error(code), { statusCode });
}

/**
 * Status and note of each given work that has one.
 * @param {Repo} repository @param {string[]} workIds
 * @returns {Map<string, { status: CollectionStatus, note: string|null, updatedAt: string }>}
 */
export function collectionStatuses(repository, workIds) {
  if (!workIds.length) return new Map();
  return new Map(
    repository.database
      .prepare(
        `SELECT work_id AS workId, status, note, updated_at AS updatedAt FROM collection_items
          WHERE work_id IN (SELECT value FROM json_each(?))`,
      )
      .all(JSON.stringify(workIds))
      .map((row) => [
        String(row.workId),
        {
          status: /** @type {CollectionStatus} */ (String(row.status)),
          note: row.note == null ? null : String(row.note),
          updatedAt: String(row.updatedAt),
        },
      ]),
  );
}

/**
 * Ids of every work with a collection status (owned, ordered or skipped).
 * @param {Repo} repository
 * @returns {Set<string>}
 */
export function collectedWorkIds(repository) {
  return new Set(
    repository.database
      .prepare('SELECT work_id AS id FROM collection_items')
      .all()
      .map((row) => String(row.id)),
  );
}

/**
 * Sets the status of books: null makes them missing again. With `onlyMissing`, books that already
 * have a status keep it (marking a whole series does not overwrite „w drodze” or „pomiń”). The note
 * is kept unless one is given ('' clears it). Unknown works are an error, nothing is written then.
 * @param {Repo} repository
 * @param {{ workIds?: unknown, status?: unknown, note?: unknown, onlyMissing?: unknown }} input
 */
export function setCollectionStatus(repository, input = {}, { now = () => new Date() } = {}) {
  const workIds = Array.isArray(input.workIds) ? [...new Set(input.workIds.map(String))] : [];
  if (!workIds.length || workIds.length > MAX_BULK) fail('INVALID_COLLECTION');
  const status = input.status ?? null;
  if (status !== null && !COLLECTION_STATUSES.includes(/** @type {any} */ (status)))
    fail('INVALID_COLLECTION_STATUS');
  if (input.note !== undefined && typeof input.note !== 'string') fail('INVALID_COLLECTION');
  const note = typeof input.note === 'string' ? input.note.trim().slice(0, 200) || null : undefined;
  const database = repository.database;
  const known = database
    .prepare('SELECT count(*) AS n FROM works WHERE id IN (SELECT value FROM json_each(?))')
    .get(JSON.stringify(workIds));
  if (Number(known?.n) !== workIds.length) fail('WORK_NOT_FOUND', 404);
  const at = now().toISOString();
  const existing = collectionStatuses(repository, workIds);
  const upsert = database.prepare(
    `INSERT INTO collection_items(work_id, status, note, updated_at) VALUES (?,?,?,?)
     ON CONFLICT(work_id) DO UPDATE SET status=excluded.status, note=excluded.note, updated_at=excluded.updated_at`,
  );
  const remove = database.prepare('DELETE FROM collection_items WHERE work_id=?');
  let changed = 0;
  const write = () => {
    for (const workId of workIds) {
      const before = existing.get(workId);
      if (input.onlyMissing === true && before) continue;
      if (status === null) {
        if (before) changed += Number(remove.run(workId).changes);
        continue;
      }
      upsert.run(workId, String(status), note === undefined ? (before?.note ?? null) : note, at);
      changed += 1;
    }
  };
  // Inside a caller's transaction (series-canon.mjs applyCanon) the repository nests a savepoint.
  const tx = /** @type {any} */ (repository).transaction;
  if (typeof tx === 'function') tx.call(repository, write);
  else {
    database.exec('BEGIN');
    try {
      write();
      database.exec('COMMIT');
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }
  }
  return { changed, items: Object.fromEntries(collectionStatuses(repository, workIds)) };
}

/**
 * Progress of one series from its books (each with `status` and `cheapest`). Skipped books do not
 * count; the cost of finishing is the sum of the cheapest offers of the missing books. Pure.
 * @param {{ status?: string|null, cheapest?: { price: number }|null }[]} books
 */
export function seriesProgress(books) {
  const counted = books.filter((book) => book.status !== 'skipped');
  const owned = counted.filter((book) => book.status === 'owned').length;
  const ordered = counted.filter((book) => book.status === 'ordered').length;
  const missing = counted.filter((book) => !book.status);
  const priced = missing.filter((book) => book.cheapest);
  return {
    total: counted.length,
    owned,
    ordered,
    skipped: books.length - counted.length,
    missing: missing.length,
    // On the shelf or on the way, of the books counted.
    percent: counted.length ? Math.round(((owned + ordered) / counted.length) * 100) : 0,
    finishCost: priced.reduce((sum, book) => sum + Number(book.cheapest?.price ?? 0), 0),
    missingWithOffer: priced.length,
    missingWithoutOffer: missing.length - priced.length,
  };
}
