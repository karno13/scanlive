// @ts-check
// „Eksport kolekcji”: every volume of the owner's collections (or of one) as a CSV for a
// spreadsheet: what the owner has, the copies (condition, price paid, date, where from), the reading
// and the catalogue books linked to the volume. Read only; the collections stay the owner's own data
// even outside the app.
import { collectionDetail } from './collector.mjs';
import { toCsv } from './exports.mjs';

/** @typedef {{ database: import('node:sqlite').DatabaseSync, transaction: (work: () => any) => any }} Repo */

const STATE = { owned: 'mam', ordered: 'w drodze', missing: 'brakuje', skipped: 'nie zbieram' };
const CONDITION = {
  new: 'nowa',
  very_good: 'bardzo dobry',
  good: 'dobry',
  satisfactory: 'dostateczny',
  poor: 'słaby',
};
const READING = { read: 'przeczytany', reading: 'czytam' };

/** @type {import('./exports.mjs').CsvColumn[]} */
export const COLLECTOR_COLUMNS = [
  { key: 'collection', label: 'Kolekcja' },
  { key: 'section', label: 'Podseria' },
  { key: 'number', label: 'Tom', kind: 'number' },
  { key: 'title', label: 'Tytuł' },
  { key: 'originalTitle', label: 'Tytuł oryginalny' },
  { key: 'state', label: 'Stan kolekcji' },
  { key: 'priority', label: 'Najbardziej chcę', kind: 'flag' },
  { key: 'maxPrice', label: 'Kupuję do (zł)', kind: 'price' },
  { key: 'copies', label: 'Egzemplarze', kind: 'number' },
  { key: 'condition', label: 'Stan egzemplarza' },
  { key: 'pricePaid', label: 'Zapłacono (zł)', kind: 'money' },
  { key: 'acquiredOn', label: 'Data nabycia' },
  { key: 'source', label: 'Skąd' },
  { key: 'edition', label: 'Wydanie' },
  { key: 'worth', label: 'Wycena (zł)', kind: 'price' },
  { key: 'reading', label: 'Czytanie' },
  { key: 'rating', label: 'Ocena', kind: 'number' },
  { key: 'finishedOn', label: 'Przeczytany' },
  { key: 'readingNote', label: 'Notatka z lektury' },
  { key: 'note', label: 'Notatka' },
  { key: 'books', label: 'Książki w katalogu' },
];

const joined = (/** @type {unknown[]} */ values) =>
  [...new Set(values.filter((value) => value != null && value !== ''))].join(' | ');

/**
 * One row per volume, collections in the shelf order. collectionId narrows it to one collection.
 * @param {Repo} repository
 */
export function collectorRows(repository, { collectionId = null, at = Date.now() } = {}) {
  const ids = collectionId
    ? [String(collectionId)]
    : repository.database
        .prepare('SELECT id FROM collector_series ORDER BY position, name')
        .all()
        .map((/** @type {any} */ row) => String(row.id));
  const rows = [];
  for (const id of ids) {
    const detail = /** @type {any} */ (
      collectionDetail(repository, id, { at, withUnassigned: false })
    );
    for (const volume of detail.volumes) {
      const copies = /** @type {any[]} */ (volume.copies ?? []);
      const paid = copies.filter((copy) => copy.pricePaid != null);
      rows.push({
        collection: detail.name,
        section: volume.section,
        number: volume.number,
        title: volume.title,
        originalTitle: volume.originalTitle,
        state: STATE[/** @type {keyof typeof STATE} */ (volume.state)] ?? volume.state,
        priority: volume.priority,
        maxPrice: volume.maxPrice,
        copies: copies.length,
        condition: joined(
          copies.map((copy) => CONDITION[/** @type {keyof typeof CONDITION} */ (copy.condition)]),
        ),
        pricePaid: paid.length ? paid.reduce((sum, copy) => sum + Number(copy.pricePaid), 0) : null,
        acquiredOn: joined(copies.map((copy) => copy.acquiredOn)),
        source: joined(copies.map((copy) => copy.source)),
        edition: joined(copies.map((copy) => copy.edition)),
        worth: volume.worth,
        reading: volume.reading
          ? (READING[/** @type {keyof typeof READING} */ (volume.reading.status)] ?? '')
          : '',
        rating: volume.reading?.rating ?? null,
        finishedOn: volume.reading?.finishedOn ?? null,
        readingNote: volume.reading?.note ?? null,
        note: volume.note,
        books: joined(
          /** @type {any[]} */ (volume.works)
            .filter((work) => work.by !== 'excluded')
            .map((work) => work.title),
        ),
      });
    }
  }
  return rows;
}

/** The CSV of collectorRows (BOM, „;”, Polish numbers: opens in a Polish spreadsheet). */
export function collectorCsv(/** @type {Repo} */ repository, options = {}) {
  return toCsv(collectorRows(repository, options), COLLECTOR_COLUMNS);
}

/** The file name: „bookflip-kolekcja-herezja-horusa.csv” or „bookflip-kolekcje.csv”. Pure. */
export function collectorCsvName(/** @type {string|null} */ name) {
  if (!name) return 'bookflip-kolekcje.csv';
  const base = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[łŁ]/g, 'l')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return `bookflip-kolekcja-${base || 'kolekcja'}.csv`;
}
