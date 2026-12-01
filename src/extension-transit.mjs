// @ts-check
// „W drodze” in the browser extension popup (0.13.0): the books the owner marked as ordered and the
// one write that closes the loop, „Dotarło” (copy ordered → owned). Both go through the Kolekcja's
// own functions: the list reads the copies, `receive` calls `updateCopy` (the same call as the app's
// „Dotarła” button) for each copy the server finds still „w drodze”. A book that is a volume of two
// collections is one row with every copy; the amounts are never touched. Idempotent: a copy that is
// already on the shelf is `ALREADY`, nothing changes.
import { updateCopy } from './collector.mjs';

/** @typedef {{ database: import('node:sqlite').DatabaseSync, transaction: (work: () => any) => any }} Repo */

/** Days after which the popup says „czeka od N dni — sprawdź przesyłkę”. */
export const STALE_DAYS = 14;
export const TRANSIT_LIMIT = 30;
/** Most copies one request may mark (the whole list of the popup). */
export const RECEIVE_LIMIT = 60;

/** @param {string} code @param {number} [statusCode] */
function fail(code, statusCode = 400) {
  throw Object.assign(Error(code), { statusCode });
}

/**
 * The ordered copies of volumes the owner does not have yet, oldest first.
 * @param {Repo} repository
 * @param {{ at?: number, limit?: number }} [options]
 */
export function extensionTransit(repository, { at = Date.now(), limit = TRANSIT_LIMIT } = {}) {
  const rows = /** @type {any[]} */ (
    repository.database
      .prepare(
        `SELECT c.id AS copyId, v.id AS volumeId, v.number, v.title, s.name AS collection,
                coalesce(c.acquired_on, substr(c.created_at, 1, 10)) AS since, c.created_at AS createdAt,
                (SELECT min(w.work_id) FROM collector_volume_works w
                  WHERE w.volume_id = v.id AND w.match_by <> 'excluded') AS workKey
           FROM collector_copies c
           JOIN collector_volumes v ON v.id = c.volume_id
           JOIN collector_series s ON s.id = v.series_id
          WHERE c.status = 'ordered'
            AND NOT EXISTS (SELECT 1 FROM collector_copies o WHERE o.volume_id = v.id AND o.status = 'owned')
          ORDER BY since, createdAt, s.name, v.number`,
      )
      .all()
  );
  /** @type {Map<string, any>} */
  const books = new Map();
  for (const row of rows) {
    const key = row.workKey ? 'w:' + row.workKey : 'v:' + row.volumeId;
    const day = Date.parse(String(row.since) + 'T00:00:00Z');
    const days = Number.isFinite(day) ? Math.max(0, Math.floor((at - day) / 86400000)) : 0;
    const book = books.get(key);
    if (book) {
      book.copyIds.push(String(row.copyId));
      if (!book.also.includes(String(row.collection)) && book.collection !== row.collection)
        book.also.push(String(row.collection));
      continue;
    }
    books.set(key, {
      copyIds: [String(row.copyId)],
      title: String(row.title),
      number: Number(row.number),
      collection: String(row.collection),
      also: [],
      since: String(row.since),
      days,
    });
  }
  const items = [...books.values()];
  return {
    total: items.length,
    stale: items.filter((item) => item.days > STALE_DAYS).length,
    staleDays: STALE_DAYS,
    items: items.slice(0, limit),
  };
}

/**
 * „Dotarło”: every named copy that is still „w drodze” becomes „mam”, in ONE transaction. Unknown and
 * already received copies are named with their reason and change nothing. The ids are the server's
 * own (from `extensionTransit`); no condition, price or date comes from the client.
 * @param {Repo} repository @param {any} body
 */
export function receive(repository, body) {
  const ids = body?.copyIds;
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    ids.some((id) => typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(id))
  )
    fail('INVALID_COPY_IDS');
  const unique = [...new Set(/** @type {string[]} */ (ids))];
  if (unique.length > RECEIVE_LIMIT) fail('INVALID_COPY_IDS');
  return repository.transaction(() => {
    /** @type {{ copyId: string }[]} */
    const saved = [];
    /** @type {{ copyId: string, reason: string }[]} */
    const rejected = [];
    /** @type {{ number: number, collection: string }[]} */
    const volumes = [];
    for (const id of unique) {
      const row = /** @type {any} */ (
        repository.database
          .prepare(
            `SELECT c.status, v.number, s.name AS collection FROM collector_copies c
               JOIN collector_volumes v ON v.id = c.volume_id
               JOIN collector_series s ON s.id = v.series_id WHERE c.id = ?`,
          )
          .get(id)
      );
      if (!row) {
        rejected.push({ copyId: id, reason: 'UNKNOWN_COPY' });
        continue;
      }
      if (row.status !== 'ordered') {
        rejected.push({ copyId: id, reason: 'ALREADY' });
        continue;
      }
      updateCopy(repository, id, { status: 'owned' });
      saved.push({ copyId: id });
      volumes.push({ number: Number(row.number), collection: String(row.collection) });
    }
    return {
      action: 'received',
      changed: saved.length,
      status: saved.length ? /** @type {const} */ ('done') : /** @type {const} */ ('nothing'),
      volumes,
      saved,
      rejected,
    };
  });
}
