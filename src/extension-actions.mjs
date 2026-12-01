// @ts-check
// Quick actions of the paired browser extension on the listing the owner is looking at: „Ustaw
// Kupuję do” and „Kupione — w drodze”. The extension names only the listing (id, title, ISBN text of
// the page) and the action; the server recomputes the volumes the listing CERTAINLY matches (the
// offer's active match or an ISBN with a valid checksum — never a title, never a non-Polish
// edition) and changes only those, through the Kolekcja's own functions. Both actions are
// idempotent: a repeated request finds nothing left to change. The route needs the pairing token
// (tailscale-access.mjs); this module never trusts the page beyond the listing id.
import { adoptWork, collectorFitsOfWork, markVolumesOrdered, updateVolume } from './collector.mjs';
import {
  bookState,
  certainBook,
  collectionContext,
  offerVolumes,
  volumesOfWorks,
} from './extension-collection.mjs';
import { BUNDLE_LIMIT, BUYABLE } from './extension-seller-gaps.mjs';
import { editionMarket } from './extension-market.mjs';
import { identificationInput } from './extension-identification.mjs';
import { receive } from './extension-transit.mjs';

/** @typedef {{ database: import('node:sqlite').DatabaseSync, transaction: (work: () => any) => any }} Repo */

/** @param {string} code @param {number} [statusCode] */
function fail(code, statusCode = 400) {
  throw Object.assign(Error(code), { statusCode });
}

/**
 * „Dodaj jako tom do «X»”: the certain book of the listing becomes a volume of a collection it fits
 * (the server's own list, never the client's word). Nothing to do when it already is a volume.
 * @param {Repo} repository @param {{ id: string, title: string, isbnText: string }} input @param {unknown} collectionId
 */
function adopt(repository, input, collectionId) {
  if (typeof collectionId !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(collectionId))
    fail('INVALID_COLLECTION');
  const book = certainBook(repository, input);
  if (!book) fail('MATCH_NOT_CERTAIN', 409);
  if (repository.database.prepare('SELECT 1 FROM removed_works WHERE work_id = ?').get(book.workId))
    fail('WORK_REMOVED', 409);
  const none = {
    action: 'adopt',
    changed: 0,
    status: /** @type {const} */ ('nothing'),
    volumes: [],
  };
  if (volumesOfWorks(repository, [book.workId]).length) return none;
  const fits = collectorFitsOfWork(repository, book.workId);
  if (!fits.length) return none;
  const fit = fits.find((candidate) => candidate.collectionId === collectionId);
  if (!fit) fail('NOT_A_FIT', 409);
  const result = repository.transaction(() =>
    adoptWork(repository, fit.collectionId, { workId: book.workId, editionId: book.editionId }),
  );
  return {
    action: 'adopt',
    changed: result.added ? 1 : 0,
    status: result.added ? /** @type {const} */ ('done') : /** @type {const} */ ('nothing'),
    volumes: result.added
      ? [{ number: Number(result.number), collection: String(fit.collection) }]
      : [],
  };
}

/** Most volumes one parcel may mark (the limit of `markVolumesOrdered`). */
const BUNDLE_VOLUMES_LIMIT = 20;

/**
 * „Kupione — w drodze: cała paczka”: the offers of ONE seller named by the extension (ids from the
 * server's own `seller-gaps` answer) are each checked again — the seller of the offer is the named
 * one, the offer is active and buyable, and its book certainly (active match, Polish, no set) fills
 * only volumes that are still missing — and the volumes of the accepted ones are marked „w drodze” in
 * ONE transaction. A rejected offer changes nothing and is named with its reason; a repeated request
 * finds every volume already on its way and changes nothing (`ALREADY`).
 * @param {Repo} repository @param {any} body
 */
function orderBundle(repository, body) {
  const sellerId = body.sellerId;
  const offerIds = body.offerIds;
  if (typeof sellerId !== 'string' || !/^\d{1,20}$/.test(sellerId)) fail('INVALID_SELLER');
  if (
    !Array.isArray(offerIds) ||
    !offerIds.length ||
    offerIds.some((id) => typeof id !== 'string' || !/^\d{1,20}$/.test(id))
  )
    fail('INVALID_OFFER_IDS');
  const ids = [...new Set(/** @type {string[]} */ (offerIds))];
  if (ids.length > BUNDLE_LIMIT) fail('INVALID_OFFER_IDS');
  return repository.transaction(() => {
    const names = ids.map((id) => 'Vinted:' + id);
    // Offers that pass the seller-gaps rules for `sellerId`: one query, the same filter as the list.
    const buyable = new Set(
      /** @type {any[]} */ (
        repository.database
          .prepare(
            `SELECT o.id FROM offers o WHERE o.seller_id = ? AND ${BUYABLE}
               AND o.id IN (SELECT value FROM json_each(?))`,
          )
          .all(sellerId, JSON.stringify(names))
      ).map((row) => String(row.id)),
    );
    const known = new Map(
      /** @type {any[]} */ (
        repository.database
          .prepare(
            "SELECT id, seller_id AS sellerId FROM offers WHERE source = 'Vinted' AND id IN (SELECT value FROM json_each(?))",
          )
          .all(JSON.stringify(names))
      ).map((row) => [String(row.id), String(row.sellerId ?? '')]),
    );
    const volumes = offerVolumes(repository, names);
    /** @type {{ offerId: string, reason: string }[]} */
    const rejected = [];
    /** @type {{ offerId: string, volumes: { number: number, collection: string }[] }[]} */
    const saved = [];
    /** @type {Map<string, { number: number, collection: string }>} */
    const marked = new Map();
    for (const id of ids) {
      const name = 'Vinted:' + id;
      const reject = (/** @type {string} */ reason) => rejected.push({ offerId: id, reason });
      if (!known.has(name)) {
        reject('UNKNOWN_OFFER');
        continue;
      }
      if (known.get(name) !== sellerId) {
        reject('OTHER_SELLER');
        continue;
      }
      if (!buyable.has(name)) {
        reject('NOT_ACTIVE');
        continue;
      }
      const list = volumes.get(name);
      if (!list?.length) {
        reject('NOT_CERTAIN');
        continue;
      }
      if (bookState(list) !== 'missing') {
        reject('ALREADY');
        continue;
      }
      const missing = list.filter((volume) => volume.state === 'missing');
      // A volume already taken by an earlier offer of this parcel is not bought twice.
      if (missing.every((volume) => marked.has(volume.volumeId))) {
        reject('DUPLICATE_VOLUME');
        continue;
      }
      const fresh = missing.filter((volume) => !marked.has(volume.volumeId));
      if (marked.size + fresh.length > BUNDLE_VOLUMES_LIMIT) {
        reject('TOO_MANY');
        continue;
      }
      for (const volume of fresh)
        marked.set(volume.volumeId, { number: volume.number, collection: volume.collection });
      saved.push({
        offerId: id,
        volumes: fresh.map((volume) => ({ number: volume.number, collection: volume.collection })),
      });
    }
    const changed = marked.size ? markVolumesOrdered(repository, [...marked.keys()]).ordered : 0;
    return {
      action: 'ordered_bundle',
      changed,
      status: changed ? /** @type {const} */ ('done') : /** @type {const} */ ('nothing'),
      volumes: changed ? [...marked.values()] : [],
      saved: changed ? saved : [],
      rejected,
    };
  });
}

/**
 * @param {Repo} repository @param {any} body
 * @returns {{ action: string, changed: number, status: 'done'|'nothing', volumes: { number: number, collection: string }[], price?: number, saved?: any[], rejected?: any[] }}
 */
export function extensionAction(repository, body) {
  if (body?.action === 'ordered_bundle') return orderBundle(repository, body);
  if (body?.action === 'received') return receive(repository, body);
  const input = identificationInput(body);
  if (!input) fail('INVALID_IDENTIFICATION_INPUT');
  const action = body?.action;
  if (action !== 'ordered' && action !== 'limit' && action !== 'adopt') fail('INVALID_ACTION');
  if (action === 'adopt') return adopt(repository, /** @type {any} */ (input), body.collectionId);
  let price = 0;
  // 'median': the price is the server's own proposal, whatever the client sent.
  const proposed = action === 'limit' && body.basis === 'median';
  if (proposed) {
    const value = editionMarket(repository, /** @type {any} */ (input)).limitProposal;
    if (!Number.isInteger(value)) fail('NO_PROPOSAL', 409);
    price = /** @type {number} */ (value);
  } else if (action === 'limit') {
    price = Number(body.price);
    if (!Number.isInteger(price) || price < 1 || price > 999999) fail('INVALID_PRICE');
  }
  const context = /** @type {any} */ (collectionContext(repository, /** @type {any} */ (input)));
  // A title-only match is a suggestion, a foreign edition fills no volume: neither is written.
  if (context.status !== 'ok' || context.suggestion || context.foreign)
    fail('MATCH_NOT_CERTAIN', 409);
  const missing = /** @type {any[]} */ (context.volumes).filter((v) => v.state === 'missing');
  // One price for several books (an unmarked lot) would be wrong for each of them.
  // (or one omnibus filling several volumes of the same collection).
  const omnibus = new Set(missing.map((v) => v.collection)).size < missing.length;
  if (action === 'limit' && (Number(context.works) > 1 || omnibus)) fail('MULTIPLE_WORKS', 409);
  let changed = 0;
  /** @type {any[]} */
  let touched = [];
  if (action === 'ordered') {
    if (missing.length) {
      changed = markVolumesOrdered(
        repository,
        missing.map((v) => v.volumeId),
      ).ordered;
      touched = missing;
    }
  } else {
    // Never overwrites a limit the owner already set; all or nothing.
    touched = missing.filter((v) => v.maxPrice == null);
    repository.transaction(() => {
      for (const volume of touched) updateVolume(repository, volume.volumeId, { maxPrice: price });
    });
    changed = touched.length;
  }
  return {
    action,
    changed,
    // The amount actually written („Kupuję do”, grosze), so the panel confirms what the server saved.
    ...(action === 'limit' && changed ? { price } : {}),
    status: changed ? 'done' : 'nothing',
    // Names for the confirmation in the panel.
    volumes: changed
      ? touched.map((v) => ({ number: Number(v.number), collection: String(v.collection) }))
      : [],
  };
}
