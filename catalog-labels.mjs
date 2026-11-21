// @ts-check
// Etykiety: the owner's own marks on a book ("Gaunt", "do sprawdzenia", "komplet"). Any text, up to
// 20 per book; one label is one mark whatever the case or accents ("Gaunt" = "gaunt"). The works
// list filters by a label (catalog-api.mjs) and a label can become a series (work-series-api.mjs).
// Display and organisation only: never identification evidence.
import { fold } from './title-proposals.mjs';

const MAX_LABELS = 20;
const MAX_LENGTH = 60;
const fail = (code, statusCode = 400) => {
  throw Object.assign(Error(code), { statusCode });
};

/** "  Duchy   Gaunta " → "Duchy Gaunta"; the key ignores case and accents. */
export const labelKey = (label) => fold(label).slice(0, MAX_LENGTH);
const clean = (label) =>
  String(label ?? '')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Every label with its number of books, most used first.
 * @param {{ database: import('node:sqlite').DatabaseSync }} repository
 */
export function listLabels(repository) {
  const rows = repository.database
    .prepare(
      `SELECT normalized_label AS key, label, count(*) AS works FROM work_labels l
       WHERE NOT EXISTS (SELECT 1 FROM removed_works rw WHERE rw.work_id=l.work_id)
       GROUP BY normalized_label ORDER BY works DESC, label`,
    )
    .all();
  return {
    items: rows.map((row) => ({ label: String(row.label), works: Number(row.works) })),
  };
}

/**
 * The labels of one book, in the order they were added.
 * @param {{ database: import('node:sqlite').DatabaseSync }} repository
 * @param {string} workId
 */
export function workLabels(repository, workId) {
  return repository.database
    .prepare('SELECT label FROM work_labels WHERE work_id=? ORDER BY created_at, label')
    .all(workId)
    .map((row) => String(row.label));
}

/**
 * Replaces the labels of a book. A label already used elsewhere keeps its first spelling.
 * @param {{ database: import('node:sqlite').DatabaseSync, transaction: Function }} repository
 * @param {string} workId
 * @param {unknown} labels
 */
export function setWorkLabels(repository, workId, labels, { now = () => new Date() } = {}) {
  const database = repository.database;
  if (!database.prepare('SELECT 1 FROM works WHERE id=?').get(workId)) fail('WORK_NOT_FOUND', 404);
  if (!Array.isArray(labels)) return fail('INVALID_LABELS');
  const wanted = new Map();
  for (const raw of /** @type {unknown[]} */ (labels)) {
    const label = clean(raw);
    if (!label) continue;
    if (label.length > MAX_LENGTH) fail('LABEL_TOO_LONG');
    if (!wanted.has(labelKey(label))) wanted.set(labelKey(label), label);
  }
  if (wanted.size > MAX_LABELS) fail('TOO_MANY_LABELS');
  const spelling = database.prepare(
    'SELECT label FROM work_labels WHERE normalized_label=? LIMIT 1',
  );
  const at = now().toISOString();
  repository.transaction(() => {
    const kept = new Set(
      database
        .prepare('SELECT normalized_label AS key FROM work_labels WHERE work_id=?')
        .all(workId)
        .map((row) => String(row.key)),
    );
    for (const key of kept)
      if (!wanted.has(key))
        database
          .prepare('DELETE FROM work_labels WHERE work_id=? AND normalized_label=?')
          .run(workId, key);
    const insert = database.prepare(
      'INSERT INTO work_labels(work_id, label, normalized_label, created_at) VALUES (?,?,?,?)',
    );
    for (const [key, label] of wanted)
      if (!kept.has(key)) insert.run(workId, String(spelling.get(key)?.label ?? label), key, at);
  });
  return { workId, labels: workLabels(repository, workId) };
}

/**
 * Ids of the books that carry a label (any spelling).
 * @param {{ database: import('node:sqlite').DatabaseSync }} repository
 * @param {string} label
 */
/** The filter value for books without any label („Bez etykiety”). */
export const NO_LABEL = '__none__';

export function labelWorkIds(repository, label) {
  const key = labelKey(clean(label));
  if (!key) return [];
  return repository.database
    .prepare('SELECT work_id FROM work_labels WHERE normalized_label=?')
    .all(key)
    .map((row) => String(row.work_id));
}

/**
 * Labels of many books at once (a list page): Map work id → labels.
 * @param {import('node:sqlite').DatabaseSync} database
 * @param {string[]} workIds
 */
export function labelsOfWorks(database, workIds) {
  const result = new Map();
  if (!workIds.length) return result;
  for (const row of database
    .prepare(
      'SELECT work_id, label FROM work_labels WHERE work_id IN (SELECT value FROM json_each(?)) ORDER BY created_at, label',
    )
    .all(JSON.stringify(workIds))) {
    const id = String(row.work_id);
    result.set(id, [...(result.get(id) ?? []), String(row.label)]);
  }
  return result;
}
