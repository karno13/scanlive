// @ts-check
// Tryb „Mój” (2026-11-28, asked for by the owner): the labels the owner picks as „my series”. In
// that mode the app shows only data about the books of these labels: their market (cheapest Polish
// offer, gaps) and „Okazje” limited to them. The choice is one row of app_preferences (no
// migration); a label that no longer exists drops out of it. Organisation only, never ISBN evidence.
import { clean, fail, labelKey, listLabels } from './catalog-labels.mjs';
import { labelMarket } from './label-market.mjs';

const KEY = 'my_series';
const MAX_CHOSEN = 50;

/** @typedef {{ database: import('node:sqlite').DatabaseSync }} Repo */

/** Stored keys of the chosen labels (normalized), in the owner's order. */
function storedKeys(/** @type {Repo} */ repository) {
  const row = repository.database
    .prepare('SELECT value_json FROM app_preferences WHERE key=?')
    .get(KEY);
  try {
    const value = JSON.parse(String(row?.value_json ?? '[]'));
    return Array.isArray(value) ? value.map(String) : [];
  } catch {
    return [];
  }
}

/**
 * Every label with its book count and whether it is one of „my series”.
 * @param {Repo} repository
 */
export function getMySeries(repository) {
  const labels = listLabels(repository).items;
  const byKey = new Map(labels.map((item) => [labelKey(item.label), item]));
  const chosen = storedKeys(repository)
    .filter((key) => byKey.has(key))
    .map((key) => /** @type {{ label: string, works: number }} */ (byKey.get(key)).label);
  const picked = new Set(chosen.map((label) => labelKey(label)));
  return {
    chosen,
    labels: labels.map((item) => ({ ...item, chosen: picked.has(labelKey(item.label)) })),
  };
}

/**
 * Replaces the chosen labels. Unknown names are an error (the list comes from the labels shown).
 * @param {Repo} repository
 * @param {{ labels?: unknown }} input
 */
export function saveMySeries(repository, input = {}, { now = () => new Date() } = {}) {
  if (!Array.isArray(input.labels)) fail('INVALID_MY_SERIES');
  const names = /** @type {unknown[]} */ (input.labels);
  if (names.length > MAX_CHOSEN) fail('TOO_MANY_SERIES');
  const known = new Set(listLabels(repository).items.map((item) => labelKey(item.label)));
  /** @type {string[]} */
  const keys = [];
  for (const name of names) {
    const key = labelKey(clean(name));
    if (!key || !known.has(key)) fail('LABEL_NOT_FOUND', 404);
    if (!keys.includes(key)) keys.push(key);
  }
  repository.database
    .prepare(
      'INSERT INTO app_preferences(key,value_json,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,updated_at=excluded.updated_at',
    )
    .run(KEY, JSON.stringify(keys), now().toISOString());
  return getMySeries(repository);
}

/**
 * Ids of the books in „my series” (removed books left out).
 * @param {Repo} repository
 * @returns {Set<string>}
 */
export function mySeriesWorkIds(repository) {
  const keys = storedKeys(repository);
  if (!keys.length) return new Set();
  return new Set(
    repository.database
      .prepare(
        `SELECT DISTINCT work_id AS id FROM work_labels WHERE normalized_label IN (SELECT value FROM json_each(?))
           AND NOT EXISTS (SELECT 1 FROM removed_works rw WHERE rw.work_id=work_labels.work_id)`,
      )
      .all(JSON.stringify(keys))
      .map((row) => String(row.id)),
  );
}

/**
 * The market of every chosen label (label-market.mjs), in the owner's order, with a short summary.
 * @param {Repo} repository
 */
export function mySeriesOverview(repository, { at = Date.now() } = {}) {
  const { chosen } = getMySeries(repository);
  const series = chosen.map((label) => labelMarket(/** @type {any} */ (repository), label, { at }));
  const books = series.flatMap((item) => item.books);
  return {
    series,
    summary: {
      series: series.length,
      books: books.length,
      withOffer: books.filter((book) => book.cheapest).length,
      belowWorth: books.filter((book) => Number(book.cheapest?.saving) > 0).length,
    },
  };
}

/**
 * „Okazje” limited to a set of books: items and near misses of other books are left out and the
 * counts of the list are counted again. Pure; the shared cached answer is not changed.
 * @param {any} deals answer of listDeals
 * @param {Set<string>} workIds
 */
export function dealsForWorks(deals, workIds) {
  const mine = (/** @type {any} */ item) => workIds.has(String(item.workId));
  const items = (deals.items ?? []).filter(mine);
  const counts = { new: 0, snoozed: 0, seen: 0, dismissed: 0 };
  for (const item of items)
    if (!item.hidden) counts.new += 1;
    else if (item.triage?.state in counts)
      counts[/** @type {'snoozed'|'seen'|'dismissed'} */ (item.triage.state)] += 1;
  return {
    ...deals,
    items,
    near: (deals.near ?? []).filter(mine),
    triage: { ...(deals.triage ?? {}), counts },
    scope: 'mine',
  };
}
