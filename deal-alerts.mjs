// @ts-check
// "Nowe okazje": a deal (deals.mjs) on an offer first seen in the last two days is announced once,
// as soon as the offer is identified (after every identification pass, background-jobs.mjs). The
// page hears of it through the live channel (/api/events, probe "deals") and shows it at the top of
// „Okazje”, with a notification. Deals on a low-confidence valuation are not announced: they are
// as often a wrong assignment as a bargain.
import { listDeals } from './deals.mjs';
import { checkOffersNow } from './offer-lifecycle.mjs';
import { sharedMarketplaceGate } from './marketplace-gate.mjs';
import { alertsOnlyMine, mySeriesWantedIds, mySeriesWorkIds } from './my-series.mjs';
import { collectorWantedWorkIds, collectorWorkIds } from './collector.mjs';
import { collectorAlarms } from './collector-alarm.mjs';

const HOUR = 3_600_000;
/** Only offers first seen this recently are news. */
export const ALERT_MAX_AGE_HOURS = 48;

/** Deal pre-check: page reads per pass, and the only source whose page tells "sold"/"reserved". */
export const PRECHECK_LIMIT = 3;
/** The whole pre-check, waiting in the gate included: it runs inside the identification pass. */
export const PRECHECK_TIMEOUT_MS = 25_000;
/** A gate that would make the first read wait longer than this: no pre-check this pass. */
const PRECHECK_MAX_WAIT_MS = 10_000;

/**
 * Deals that would be announced now (not announced yet, recent, not low-confidence).
 * @param {{ database: import('node:sqlite').DatabaseSync }} repository
 */
function announceable(repository, at) {
  const database = repository.database;
  const known = new Set(
    database
      .prepare('SELECT offer_id FROM deal_alerts')
      .all()
      .map((row) => String(row.offer_id)),
  );
  // „Tylko moje serie” (tryb „Mój”): only the missing books of my series are announced (a book the
  // owner has, has on the way or skips is not); no series chosen = everything.
  // The collection („Kolekcja”, collector.mjs) counts as „mine” too.
  const limited =
    alertsOnlyMine(repository) &&
    (mySeriesWorkIds(repository).size > 0 || collectorWorkIds(repository).size > 0);
  const wanted = limited
    ? new Set([...mySeriesWantedIds(repository), ...collectorWantedWorkIds(repository)])
    : new Set();
  return listDeals(repository, { at }).items.filter(
    (item) =>
      !known.has(item.offerId) &&
      (!limited || wanted.has(String(item.workId))) &&
      item.confidence !== 'low' &&
      !item.verdict &&
      at - Date.parse(String(item.firstSeenAt || '')) <= ALERT_MAX_AGE_HOURS * HOUR,
  );
}

/**
 * Before the announcement: reads the page of up to PRECHECK_LIMIT Vinted deals about to be announced
 * and saves what it says. A sold, reserved or removed offer then leaves the deals by itself (and is
 * not announced). A refusal or any failure changes nothing: the alert goes as it would have.
 * Off with BOOKFLIP_DEAL_PRECHECK=0.
 * @param {{ database: import('node:sqlite').DatabaseSync }} repository
 */
export async function precheckDealAlerts(
  repository,
  {
    at = Date.now(),
    fetchHtml = undefined,
    env = process.env,
    limit = PRECHECK_LIMIT,
    paused = false,
    gate = sharedMarketplaceGate,
    now = Date.now,
    timeoutMs = PRECHECK_TIMEOUT_MS,
  } = {},
) {
  const none = { checked: 0, gone: [], errors: 0, blocked: false };
  if (env.BOOKFLIP_DEAL_PRECHECK === '0' || paused) return none;
  // Vinted asked to wait (Retry-After, a slowed pace): the alerts go unchecked rather than late.
  const gateState = gate.snapshot('Vinted');
  if (Math.max(gateState.cooldownUntil, gateState.nextAt) - now() > PRECHECK_MAX_WAIT_MS)
    return none;
  const picked = announceable(repository, at)
    .filter((item) => item.source === 'Vinted')
    .slice(0, limit);
  if (!picked.length) return none;
  // The stored availability: a check that finds no change must not move availability_changed_at.
  const stored = new Map(
    repository.database
      .prepare(
        'SELECT id, availability, normalized_url AS url FROM offers WHERE id IN (SELECT value FROM json_each(?))',
      )
      .all(JSON.stringify(picked.map((item) => item.offerId)))
      .map((row) => [String(row.id), row]),
  );
  const offers = picked.map((item) => ({
    id: item.offerId,
    source: item.source,
    url: String(stored.get(item.offerId)?.url ?? item.url),
    availability: String(stored.get(item.offerId)?.availability ?? ''),
  }));
  return checkOffersNow(repository, offers, {
    signal: AbortSignal.timeout(timeoutMs),
    ...(fetchHtml ? { fetchHtml } : {}),
    now: () => new Date(at),
  });
}

/**
 * Records the deals not announced yet; returns them.
 * @param {{ database: import('node:sqlite').DatabaseSync }} repository
 */
export function recordDealAlerts(repository, { at = Date.now() } = {}) {
  const database = repository.database;
  const fresh = announceable(repository, at);
  if (!fresh.length) return [];
  const insert = database.prepare(
    `INSERT OR IGNORE INTO deal_alerts(offer_id, price, worth, saving, chance, alerted_at)
     VALUES (?,?,?,?,?,?)`,
  );
  const when = new Date(at).toISOString();
  for (const item of fresh)
    insert.run(item.offerId, item.price, item.worth, item.saving, item.liquidity.chance, when);
  return fresh;
}

/**
 * Announced deals, newest first, with the offer as it is now.
 * @param {{ database: import('node:sqlite').DatabaseSync }} repository
 */
export function listDealAlerts(repository, { limit = 20 } = {}) {
  const database = repository.database;
  const rows = database
    .prepare(
      `SELECT a.offer_id AS offerId, a.price, a.worth, a.saving, a.chance, a.alerted_at AS alertedAt,
         a.seen_at AS seenAt, o.original_title AS title, o.source, o.normalized_url AS url,
         o.current_price AS currentPrice, o.availability, e.id AS editionId, e.work_id AS workId
       FROM deal_alerts a JOIN offers o ON o.id=a.offer_id
         LEFT JOIN editions e ON e.id=(SELECT m.edition_id FROM offer_matches m
                                        WHERE m.offer_id=a.offer_id AND m.status='active' LIMIT 1)
       ORDER BY a.alerted_at DESC, a.saving DESC LIMIT ?`,
    )
    .all(Math.max(1, Math.min(100, Number(limit) || 20)));
  const alarmFor = collectorAlarms(repository);
  return {
    unseen: unseenDealAlerts(repository),
    items: rows.map((row) => ({
      // „Alarm ceny tomu”: the offer was at the owner's „Kupuję do” of a still missing volume.
      alarm: row.editionId
        ? (() => {
            const alarm = alarmFor(String(row.editionId), String(row.workId), Number(row.price));
            return alarm ? { maxPrice: alarm.maxPrice, label: alarm.label } : null;
          })()
        : null,
      offerId: String(row.offerId),
      title: String(row.title),
      source: String(row.source),
      url: String(row.url),
      price: Number(row.price),
      worth: Number(row.worth),
      saving: Number(row.saving),
      chance: row.chance == null ? null : Number(row.chance),
      alertedAt: String(row.alertedAt),
      seen: row.seenAt != null,
      // Gone or repriced since the alert: the owner should know before clicking through.
      gone: ['sold', 'unavailable', 'reserved'].includes(String(row.availability)),
      currentPrice: row.currentPrice == null ? null : Number(row.currentPrice),
    })),
  };
}

/** @param {{ database: import('node:sqlite').DatabaseSync }} repository */
export function unseenDealAlerts(repository) {
  return Number(
    repository.database.prepare('SELECT count(*) AS n FROM deal_alerts WHERE seen_at IS NULL').get()
      ?.n ?? 0,
  );
}

/**
 * Marks the unseen alerts seen and keeps the availability each offer had at that moment.
 * @param {{ database: import('node:sqlite').DatabaseSync }} repository
 */
export function markDealAlertsSeen(repository, { at = Date.now() } = {}) {
  repository.database
    .prepare(
      `UPDATE deal_alerts SET seen_at=?,
         seen_availability=(SELECT availability FROM offers WHERE offers.id=deal_alerts.offer_id)
       WHERE seen_at IS NULL`,
    )
    .run(new Date(at).toISOString());
  return listDealAlerts(repository);
}
