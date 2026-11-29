// @ts-check
// „Kolekcja z etykiety”: one of the owner's labels becomes a collection in one click. The label's
// books become volumes (one volume per title: two editions or spellings of the same title share
// it), numbered by the owner's volume number in the label, else in the label's order after the
// numbered ones; sub-labels become sub-series. Every book is linked to its volume by hand („manual”),
// so matching never moves it; the label stays as it is.
import { randomUUID } from 'node:crypto';

import { createCollection, matchCollection } from './collector.mjs';
import { listLabels } from './catalog-labels.mjs';
import { labelBooks } from './label-collections.mjs';
import { fold } from './title-proposals.mjs';

/** @typedef {{ database: import('node:sqlite').DatabaseSync, transaction: (work: () => any) => any }} Repo */

/**
 * The title of a volume without the catalogue's subtitle: „Galaktyka w ogniu : herezja odsłania
 * oblicze” → „Galaktyka w ogniu” (the „ : ” of library records; „Mroczne Imperium: Boska Śnieć” is
 * one title and stays). Pure (tested).
 */
export function mainTitle(title) {
  return (
    String(title ?? '')
      .split(/\s+:\s+/)[0]
      .trim() || String(title ?? '').trim()
  );
}

/**
 * The volumes a label gives, in order. Pure (tested).
 * @param {{ works: { id: string, title: string, volume: number|null, groupId: number|null }[], groups: { id: number, name: string }[] }} books
 */
export function labelVolumes(books) {
  const groupName = new Map(books.groups.map((group) => [group.id, group.name]));
  /** @type {Map<string, { title: string, works: string[], wanted: number|null, section: string|null, number?: number }>} */
  const byTitle = new Map();
  for (const work of books.works) {
    const title = mainTitle(work.title);
    const key = fold(title);
    const known = byTitle.get(key);
    if (known) {
      known.works.push(work.id);
      known.wanted ??= work.volume;
      continue;
    }
    byTitle.set(key, {
      title: title.slice(0, 300),
      works: [work.id],
      wanted: work.volume,
      section: work.groupId == null ? null : (groupName.get(work.groupId) ?? null),
    });
  }
  const volumes = [...byTitle.values()];
  const used = new Set();
  for (const volume of volumes)
    if (volume.wanted != null && !used.has(volume.wanted)) {
      volume.number = volume.wanted;
      used.add(volume.wanted);
    }
  let next = Math.max(0, ...used) + 1;
  for (const volume of volumes) if (volume.number == null) volume.number = next++;
  return volumes
    .map(({ title, works, section, number }) => ({ number: Number(number), title, works, section }))
    .sort((a, b) => a.number - b.number);
}

/**
 * Creates the collection of a label; the label's name is its name and where the catalogue is
 * searched for more of its books.
 * @param {Repo} repository @param {string} label
 */
export function collectionFromLabel(repository, label, { now = () => new Date() } = {}) {
  const books = labelBooks(repository, String(label ?? ''));
  const volumes = labelVolumes(books);
  if (!volumes.length) throw Object.assign(new Error('NO_VOLUMES'), { statusCode: 400 });
  if (volumes.length > 500) throw Object.assign(new Error('TOO_MANY_VOLUMES'), { statusCode: 400 });
  const made = createCollection(
    repository,
    { name: books.label, universes: [books.label] },
    { now },
  );
  const at = now().toISOString();
  const database = repository.database;
  const work = () => {
    database
      .prepare('UPDATE collector_series SET source=? WHERE id=?')
      .run(`label:${books.label}`.slice(0, 120), made.id);
    const insert = database.prepare(
      `INSERT INTO collector_volumes(id, series_id, number, title, original_title, aliases_json, isbns_json, section, created_at, updated_at)
       VALUES (?,?,?,?,NULL,'[]','[]',?,?,?)`,
    );
    const link = database.prepare(
      "INSERT OR IGNORE INTO collector_volume_works(volume_id, work_id, match_by, created_at) VALUES (?,?,'manual',?)",
    );
    for (const volume of volumes) {
      const id = randomUUID();
      insert.run(id, made.id, volume.number, volume.title, volume.section, at, at);
      for (const workId of volume.works) link.run(id, workId, at);
    }
    const sections = [...new Set(volumes.map((volume) => volume.section).filter(Boolean))];
    const addSection = database.prepare(
      'INSERT OR IGNORE INTO collector_sections(series_id, name, position, created_at) VALUES (?,?,?,?)',
    );
    sections.forEach((section, index) => addSection.run(made.id, section, index + 1, at));
  };
  repository.transaction(work);
  const matched = matchCollection(repository, made.id, { now });
  return {
    id: made.id,
    name: books.label,
    volumes: volumes.length,
    books: volumes.reduce((sum, volume) => sum + volume.works.length, 0),
    matched,
  };
}

/**
 * The owner's labels that can become a collection: with books, and no collection of that name yet.
 * @param {Repo} repository
 */
export function labelsForCollections(repository) {
  const taken = new Set(
    repository.database
      .prepare('SELECT normalized_name AS key FROM collector_series')
      .all()
      .map((/** @type {any} */ row) => String(row.key)),
  );
  return listLabels(repository)
    .items.filter((item) => item.works > 0 && !taken.has(fold(item.label)))
    .slice(0, 40);
}
