// Compact, read-only view for visible Vinted cards. Prices are stored grosze, not live quotes.
import { offerWorth } from './offer-worth.mjs';
import { identifyListing } from './extension-identification.mjs';
import { collectionCards } from './extension-collection.mjs';
import { cardFinishers } from './extension-seller-gaps.mjs';

export const MAX_EXTENSION_BATCH = 20;

export function extensionIds(value) {
  if (typeof value !== 'string' || value.length > MAX_EXTENSION_BATCH * 21) return null;
  const ids = value.split(',');
  if (ids.length > MAX_EXTENSION_BATCH || ids.some((id) => !/^\d{1,20}$/.test(id))) return null;
  return [...new Set(ids)];
}

// No age criterion (owner, 2026-12-01): an old observation is still the best stored price, and the
// card re-judges it against the price visible on Vinted (card-state.js). Only a sold or withdrawn
// offer is 'stale'. `at` stays in the signature for callers.
export function classifyCard(row, worth, at = Date.now()) {
  const price = row.current_price;
  const active = ['available', 'unconfirmed'].includes(row.availability);
  const estimate = worth?.worth;
  const valid = row.currency === 'PLN' && price > 0 && estimate > 0;
  if (!valid) return 'unknown';
  if (!active) return 'stale';
  if (!['medium', 'high'].includes(worth.confidence)) return 'uncertain';
  if (price <= estimate * 0.75 && estimate - price >= 1000) return 'deal';
  if (price > estimate) return 'expensive';
  return 'fair';
}

export function extensionTitles(raw, ids) {
  if (raw == null) return new Map();
  if (typeof raw !== 'string' || raw.length > 2000) return null;
  try {
    const entries = JSON.parse(raw);
    if (!Array.isArray(entries) || entries.length > 8) return null;
    const out = new Map();
    for (const pair of entries) {
      if (
        !Array.isArray(pair) ||
        pair.length !== 2 ||
        !ids.includes(pair[0]) ||
        typeof pair[1] !== 'string' ||
        pair[1].length > 120 ||
        out.has(pair[0])
      )
        return null;
      out.set(pair[0], pair[1].trim());
    }
    return out;
  } catch {
    return null;
  }
}

export function extensionCards(repository, ids, at = Date.now(), titles = new Map()) {
  const { database } = repository;
  const rows = database
    .prepare(
      `SELECT o.id, o.current_price, o.currency, o.last_seen_at, o.availability, o.seller_id,
         EXISTS (SELECT 1 FROM offer_sets s WHERE s.offer_id=o.id AND s.dismissed_at IS NULL) AS isSet
       FROM offers o WHERE o.source='Vinted' AND o.id IN (SELECT value FROM json_each(?))`,
    )
    .all(JSON.stringify(ids.map((id) => 'Vinted:' + id)));
  const byId = new Map(rows.map((row) => [row.id, row]));
  // Collection state only for offers with an active edition match (certain), one batch query.
  const collection = collectionCards(
    repository,
    rows.map((row) => row.id),
  );
  // „kończy «X»”: only for active, certainly missing books of a seller the card names (seller_id).
  const finishers = cardFinishers(
    repository,
    rows
      .filter(
        (row) =>
          !row.isSet &&
          row.currency === 'PLN' &&
          ['available', 'unconfirmed'].includes(row.availability) &&
          row.seller_id &&
          collection.get(row.id)?.state === 'missing',
      )
      .map((row) => ({ offerId: String(row.id), sellerId: String(row.seller_id) })),
  );
  return ids.map((id) => {
    const row = byId.get('Vinted:' + id);
    if (!row) {
      const title = titles.get(id);
      if (!title) return { id, status: 'missing' };
      const result = identifyListing(repository, { id, title, isbnText: '' }, at);
      const match =
        result.candidates?.length === 1 && result.status === 'title_suggestion'
          ? result.candidates[0]
          : null;
      return {
        id,
        status: match
          ? 'suggestion'
          : result.status === 'bundle'
            ? 'bundle'
            : result.status === 'ambiguous'
              ? 'ambiguous'
              : 'missing',
        suggestedTitle: match?.title ?? null,
        estimate: match?.value?.estimate ?? null,
      };
    }
    const worth = row.isSet ? null : offerWorth(repository, row.id, { at });
    return {
      id,
      status: classifyCard(row, worth, at),
      price: row.currency === 'PLN' ? row.current_price : null,
      estimate: worth?.worth ?? null,
      low: worth?.worthLow ?? null,
      high: worth?.worthHigh ?? null,
      confidence: worth?.confidence ?? null,
      lastSeenAt: row.last_seen_at ?? null,
      isSet: Boolean(row.isSet),
      collection: collection.get(row.id)?.state ?? null,
      collectionMax: collection.get(row.id)?.maxPrice ?? null,
      finishes: finishers.get(row.id) ?? [],
    };
  });
}
