// @ts-check
// Pairing token of the browser extension: the only secret that lets the extension write (a few
// exact routes, see tailscale-access.mjs). The token is shown once by `npm run extension-token`;
// the database keeps only its SHA-256 (app_preferences `extension_pairing`), so a copy of the
// database does not pair anything. A new token replaces the old one at once.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const PAIRING_KEY = 'extension_pairing';

/** @typedef {{ database: import('node:sqlite').DatabaseSync }} Repo */

/** @param {string} token */
const digest = (token) => createHash('sha256').update(token, 'utf8').digest();

/**
 * A new token (32 random bytes, base64url); stores its hash and returns the token for one display.
 * @param {Repo} repository @param {{ now?: () => Date }} [options]
 */
export function createExtensionToken(repository, { now = () => new Date() } = {}) {
  const token = randomBytes(32).toString('base64url');
  repository.database
    .prepare(
      `INSERT INTO app_preferences(key,value_json,updated_at) VALUES(?,?,?)
       ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json, updated_at=excluded.updated_at`,
    )
    .run(
      PAIRING_KEY,
      JSON.stringify({ sha256: digest(token).toString('hex') }),
      now().toISOString(),
    );
  return token;
}

/**
 * Whether the token is the current one. Compares the hashes in constant time; no token is stored
 * in plain text, and a missing pairing never matches.
 * @param {Repo} repository @param {unknown} token
 */
export function extensionTokenValid(repository, token) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 200) return false;
  const row = /** @type {any} */ (
    repository.database
      .prepare('SELECT value_json FROM app_preferences WHERE key=?')
      .get(PAIRING_KEY)
  );
  if (!row) return false;
  let stored = '';
  try {
    stored = String(JSON.parse(String(row.value_json)).sha256 ?? '');
  } catch {
    return false;
  }
  if (!/^[0-9a-f]{64}$/.test(stored)) return false;
  return timingSafeEqual(digest(token), Buffer.from(stored, 'hex'));
}
