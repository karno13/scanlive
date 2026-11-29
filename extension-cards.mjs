// Compact, read-only view for visible Vinted cards. Prices are stored grosze, not live quotes.
import { offerWorth } from './offer-worth.mjs';

export const MAX_EXTENSION_BATCH = 20;

export function extensionIds(value) {
  if (typeof value !== 'string' || value.length > MAX_EXTENSION_BATCH * 21) return null;
  const ids = value.split(',');
  if (ids.length > MAX_EXTENSION_BATCH || ids.some((id) => !/^\d{1,20}$/.test(id))) return null;
  return [...new Set(ids)];
}

export function classifyCard(row, worth, at = Date.now()) {
  const price = row.current_price;
  const seen = typeof row.last_seen_at === 'number' ? row.last_seen_at : Date.parse(row.last_seen_at);
  const recent = Number.isFinite(seen) && seen <= at && at - seen <= 86_400_000;
  const active = ['available', 'unconfirmed'].includes(row.availability);
  const estimate = worth?.worth;
  const valid = row.currency === 'PLN' && price > 0 && estimate > 0;
  if (!valid) return 'unknown';
  if (!recent || !active) return 'stale';
  if (!['medium', 'high'].includes(worth.confidence)) return 'uncertain';
  if (price <= estimate * 0.75 && estimate - price >= 1000) return 'deal';
  if (price > estimate) return 'expensive';
  return 'fair';
}

export function extensionCards(repository, ids, at = Date.now()) {
  const { database } = repository;
  const rows = database
    .prepare(
      `SELECT o.id, o.current_price, o.currency, o.last_seen_at, o.availability,
         EXISTS (SELECT 1 FROM offer_sets s WHERE s.offer_id=o.id AND s.dismissed_at IS NULL) AS isSet
       FROM offers o WHERE o.source='Vinted' AND o.id IN (SELECT value FROM json_each(?))`,
    )
    .all(JSON.stringify(ids.map((id) => 'Vinted:' + id)));
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.map((id) => {
    const row = byId.get('Vinted:' + id);
    if (!row) return { id, status: 'missing' };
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
    };
  });
}
