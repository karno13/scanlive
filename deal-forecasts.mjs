// @ts-check
// Does the deal ranking predict anything? Every announced deal (deal_alerts) stores the forecast at
// announcement time: the price, the worth and the chance that a copy sells within 30 days. Once a
// deal is older than the horizon this settles it: did the offer sell within the horizon, compared
// with the offers of the same weeks that were never announced (the control group). Read only.
// Caveat: "sold" is what the lifecycle recorded (a scan saw it sold), not a certainty; scan
// frequency differs between announced and other offers, so read the gap, not the absolute rates.

const DAY = 86_400_000;
const HORIZON_DAYS = 30;

/** @param {{ n: number, sold: number }} group */
const rate = (group) => (group.n ? Math.round((group.sold / group.n) * 1000) / 1000 : null);

/**
 * @param {{ database: any }} repository
 * @param {{ at?: number, horizonDays?: number }} [options]
 */
export function dealForecasts(repository, { at = Date.now(), horizonDays = HORIZON_DAYS } = {}) {
  const database = repository.database;
  const settledBefore = new Date(at - horizonDays * DAY).toISOString();
  /** Sold, and the sale recorded within the horizon of the given start column. */
  const soldWithin = (/** @type {string} */ start) =>
    `(o.availability='sold' AND o.availability_changed_at IS NOT NULL
      AND julianday(o.availability_changed_at) - julianday(${start}) <= ${Number(horizonDays)})`;
  const alerts = database
    .prepare(
      `SELECT a.offer_id AS offerId, a.chance, a.alerted_at AS alertedAt,
         CASE WHEN ${soldWithin('a.alerted_at')} THEN 1 ELSE 0 END AS sold
       FROM deal_alerts a JOIN offers o ON o.id=a.offer_id
       WHERE a.alerted_at <= ?`,
    )
    .all(settledBefore);
  // The control group: the same weeks, same source, never announced, old enough to be settled.
  const range = alerts.length
    ? {
        from: alerts.reduce(
          (min, row) => (row.alertedAt < min ? row.alertedAt : min),
          alerts[0].alertedAt,
        ),
        to: alerts.reduce(
          (max, row) => (row.alertedAt > max ? row.alertedAt : max),
          alerts[0].alertedAt,
        ),
      }
    : null;
  const control = range
    ? database
        .prepare(
          `SELECT count(*) AS n, sum(CASE WHEN ${soldWithin('o.first_seen_at')} THEN 1 ELSE 0 END) AS sold
           FROM offers o JOIN offer_matches m ON m.offer_id=o.id AND m.status='active'
           WHERE o.source='Vinted' AND o.first_seen_at >= ? AND o.first_seen_at <= ?
             AND o.first_seen_at <= ? AND o.id NOT IN (SELECT offer_id FROM deal_alerts)`,
        )
        .get(range.from, range.to, settledBefore)
    : { n: 0, sold: 0 };
  const announced = {
    n: alerts.length,
    sold: alerts.reduce((sum, row) => sum + Number(row.sold), 0),
  };
  const withChance = alerts.filter((row) => row.chance != null);
  // Brier score of the forecast chance against what happened (0 is perfect; always saying the
  // base rate scores base*(1-base)).
  const brier = withChance.length
    ? Math.round(
        (withChance.reduce((sum, row) => sum + (Number(row.chance) - Number(row.sold)) ** 2, 0) /
          withChance.length) *
          1000,
      ) / 1000
    : null;
  const baseRate = rate(announced);
  return {
    at: new Date(at).toISOString(),
    horizonDays,
    announced: { ...announced, soldRate: baseRate },
    control: {
      n: Number(control.n),
      sold: Number(control.sold ?? 0),
      soldRate: rate({ n: Number(control.n), sold: Number(control.sold ?? 0) }),
    },
    meanForecast: withChance.length
      ? Math.round(
          (withChance.reduce((sum, row) => sum + Number(row.chance), 0) / withChance.length) * 1000,
        ) / 1000
      : null,
    brier,
    baselineBrier: baseRate == null ? null : Math.round(baseRate * (1 - baseRate) * 1000) / 1000,
  };
}
