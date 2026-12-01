// @ts-check
// Quick actions of the paired browser extension on the listing the owner is looking at: „Ustaw
// Kupuję do” and „Kupione — w drodze”. The extension names only the listing (id, title, ISBN text of
// the page) and the action; the server recomputes the volumes the listing CERTAINLY matches (the
// offer's active match or an ISBN with a valid checksum — never a title, never a non-Polish
// edition) and changes only those, through the Kolekcja's own functions. Both actions are
// idempotent: a repeated request finds nothing left to change. The route needs the pairing token
// (tailscale-access.mjs); this module never trusts the page beyond the listing id.
import { markVolumesOrdered, updateVolume } from './collector.mjs';
import { collectionContext } from './extension-collection.mjs';
import { identificationInput } from './extension-identification.mjs';

/** @typedef {{ database: import('node:sqlite').DatabaseSync, transaction: (work: () => any) => any }} Repo */

/** @param {string} code @param {number} [statusCode] */
function fail(code, statusCode = 400) {
  throw Object.assign(Error(code), { statusCode });
}

/**
 * @param {Repo} repository @param {any} body
 * @returns {{ action: string, changed: number, status: 'done'|'nothing' }}
 */
export function extensionAction(repository, body) {
  const input = identificationInput(body);
  if (!input) fail('INVALID_IDENTIFICATION_INPUT');
  const action = body?.action;
  if (action !== 'ordered' && action !== 'limit') fail('INVALID_ACTION');
  let price = 0;
  if (action === 'limit') {
    price = Number(body.price);
    if (!Number.isInteger(price) || price < 1 || price > 999999) fail('INVALID_PRICE');
  }
  const context = /** @type {any} */ (collectionContext(repository, /** @type {any} */ (input)));
  // A title-only match is a suggestion, a foreign edition fills no volume: neither is written.
  if (context.status !== 'ok' || context.suggestion || context.foreign)
    fail('MATCH_NOT_CERTAIN', 409);
  const missing = /** @type {any[]} */ (context.volumes).filter((v) => v.state === 'missing');
  let changed = 0;
  if (action === 'ordered') {
    if (missing.length)
      changed = markVolumesOrdered(
        repository,
        missing.map((v) => v.volumeId),
      ).ordered;
  } else {
    // Never overwrites a limit the owner already set.
    for (const volume of missing.filter((v) => v.maxPrice == null)) {
      updateVolume(repository, volume.volumeId, { maxPrice: price });
      changed++;
    }
  }
  return { action, changed, status: changed ? 'done' : 'nothing' };
}
