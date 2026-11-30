// @ts-check
// „Zdjęcia egzemplarzy”: the owner's own photo of a copy of a collection volume (migration 161).
// The browser makes it smaller and sends it as a data URL in JSON (every write of the app is JSON);
// the type is checked from the bytes, never from what the client says. A volume with a photo of an
// owned copy shows it on the wall instead of a cover from an offer.

/** @typedef {{ database: import('node:sqlite').DatabaseSync }} Repo */

export const MAX_PHOTO_BYTES = 2_000_000;
/** The JSON body of an upload: the base64 of MAX_PHOTO_BYTES plus the rest. */
export const PHOTO_BODY_LIMIT = Math.ceil((MAX_PHOTO_BYTES * 4) / 3) + 4096;

/** @param {string} code @param {number} [statusCode] */
function fail(code, statusCode = 400) {
  throw Object.assign(new Error(code), { statusCode });
}

/** The image type from the first bytes: JPEG, PNG or WebP; null otherwise. Pure (tested). */
export function imageType(/** @type {Uint8Array} */ bytes) {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return 'image/jpeg';
  if (
    bytes.length >= 8 &&
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((value, index) => bytes[index] === value)
  )
    return 'image/png';
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF' &&
    String.fromCharCode(...bytes.subarray(8, 12)) === 'WEBP'
  )
    return 'image/webp';
  return null;
}

/**
 * Saves (replaces) the photo of a copy from { dataUrl, width?, height? }.
 * @param {Repo} repository @param {string} copyId @param {any} input
 */
export function setCopyPhoto(repository, copyId, input = {}, { now = () => new Date() } = {}) {
  const copy = repository.database
    .prepare('SELECT id FROM collector_copies WHERE id=?')
    .get(String(copyId));
  if (!copy) fail('COPY_NOT_FOUND', 404);
  const match = /^data:image\/[a-z+.-]+;base64,([A-Za-z0-9+/=\s]+)$/.exec(
    String(input?.dataUrl ?? ''),
  );
  if (!match) fail('INVALID_PHOTO');
  const body = Buffer.from(String(match?.[1]), 'base64');
  if (body.length < 100) fail('INVALID_PHOTO');
  if (body.length > MAX_PHOTO_BYTES) fail('PHOTO_TOO_LARGE', 413);
  const type = imageType(body);
  if (!type) fail('INVALID_PHOTO');
  const size = (/** @type {unknown} */ value) =>
    Number.isInteger(Number(value)) && Number(value) >= 1 && Number(value) <= 10000
      ? Number(value)
      : null;
  const at = now().toISOString();
  repository.database
    .prepare(
      `INSERT INTO collector_photos(copy_id, content_type, body, width, height, created_at) VALUES (?,?,?,?,?,?)
       ON CONFLICT(copy_id) DO UPDATE SET content_type=excluded.content_type, body=excluded.body,
         width=excluded.width, height=excluded.height, created_at=excluded.created_at`,
    )
    .run(String(copyId), String(type), body, size(input?.width), size(input?.height), at);
  return { copyId: String(copyId), photo: photoUrl(String(copyId), at), bytes: body.length };
}

/** The photo of a copy as { type, body, createdAt } or null. @param {Repo} repository */
export function copyPhoto(repository, /** @type {string} */ copyId) {
  const row = /** @type {any} */ (
    repository.database
      .prepare('SELECT content_type, body, created_at FROM collector_photos WHERE copy_id=?')
      .get(String(copyId))
  );
  return row
    ? {
        type: String(row.content_type),
        body: Buffer.from(row.body),
        createdAt: String(row.created_at),
      }
    : null;
}

/** @param {Repo} repository @param {string} copyId */
export function deleteCopyPhoto(repository, copyId) {
  const result = repository.database
    .prepare('DELETE FROM collector_photos WHERE copy_id=?')
    .run(String(copyId));
  return { deleted: Number(result.changes) > 0 };
}

/** The address of a photo; the time of the photo makes a new one a new address (cached forever). */
export function photoUrl(/** @type {string} */ copyId, /** @type {string} */ createdAt) {
  return `/api/collector/copies/${encodeURIComponent(copyId)}/photo?v=${encodeURIComponent(createdAt)}`;
}

/**
 * copy id → photo address of the copies that have a photo.
 * @param {Repo} repository @param {string[]} copyIds
 */
export function photosOfCopies(repository, copyIds) {
  /** @type {Map<string, string>} */
  const photos = new Map();
  if (!copyIds.length) return photos;
  for (const row of /** @type {any[]} */ (
    repository.database
      .prepare(
        'SELECT copy_id, created_at FROM collector_photos WHERE copy_id IN (SELECT value FROM json_each(?))',
      )
      .all(JSON.stringify(copyIds))
  ))
    photos.set(String(row.copy_id), photoUrl(String(row.copy_id), String(row.created_at)));
  return photos;
}
