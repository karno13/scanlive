// @ts-check
// „Alarm ceny tomu” (Kolekcja): „Kupuję do … zł” (`collector_volumes.max_price`) of a volume the owner
// still looks for (no copy, not skipped) is an alarm: an offer of the volume's catalogue book at or
// under that price is a deal whatever the valuation says (deals.mjs adds it, so „Nowe okazje”, Web
// Push and „Okazje” of the „Mój” mode get it), announced once through deal_alerts. The offer reaches
// the volume only through the edition (ISBN) of a linked book, never by title; as with the work
// targets of price-targets.mjs, only editions in Polish (or with no language stated) count.
// Self-contained on purpose (no import of collector.mjs, which reads deals.mjs through label-market).
import { isPolishLanguage, PRICE_LIMIT } from './price-targets.mjs';

/**
 * @typedef {{ maxPrice: number, label: string, volumeId: string }} VolumeAlarm
 * @param {{ database: import('node:sqlite').DatabaseSync }} repository
 * @returns {Map<string, VolumeAlarm[]>} work id → alarms of the missing volumes it is linked to
 */
function alarmsByWork(repository) {
  /** @type {Map<string, VolumeAlarm[]>} */
  const byWork = new Map();
  for (const row of repository.database
    .prepare(
      `SELECT l.work_id AS workId, v.id AS volumeId, v.number, v.title, v.max_price AS maxPrice, s.name AS series
         FROM collector_volume_works l
         JOIN collector_volumes v ON v.id = l.volume_id
         JOIN collector_series s ON s.id = v.series_id
        WHERE l.match_by <> 'excluded' AND v.max_price IS NOT NULL AND v.skipped = 0
          AND NOT EXISTS (SELECT 1 FROM collector_copies c WHERE c.volume_id = v.id)`,
    )
    .all()) {
    const title = String(row.title).replace(/^[.…\s]+/, '');
    const entry = {
      maxPrice: Number(row.maxPrice),
      volumeId: String(row.volumeId),
      label: `t. ${Number(row.number)} ${title} (${row.series})`,
    };
    const key = String(row.workId);
    (byWork.get(key) ?? byWork.set(key, []).get(key))?.push(entry);
  }
  return byWork;
}

/**
 * The alarm an offer meets: a function (editionId, workId, price in grosze) → the alarm with the
 * highest price among the volumes it is at or under, or null. Cheap when no volume has a price.
 * @param {{ database: import('node:sqlite').DatabaseSync }} repository
 * @returns {(editionId: string, workId: string, price: number) => VolumeAlarm | null}
 */
export function collectorAlarms(repository) {
  const byWork = alarmsByWork(repository);
  if (!byWork.size) return () => null;
  /** @type {Map<string, boolean>} */
  const polish = new Map();
  for (const row of repository.database
    .prepare('SELECT id, language FROM editions WHERE work_id IN (SELECT value FROM json_each(?))')
    .all(JSON.stringify([...byWork.keys()])))
    polish.set(String(row.id), isPolishLanguage(row.language == null ? '' : String(row.language)));
  return (editionId, workId, price) => {
    if (!(price > 0) || price >= PRICE_LIMIT || !polish.get(String(editionId))) return null;
    let best = /** @type {VolumeAlarm | null} */ (null);
    for (const alarm of byWork.get(String(workId)) ?? [])
      if (price <= alarm.maxPrice && (!best || alarm.maxPrice > best.maxPrice)) best = alarm;
    return best;
  };
}
