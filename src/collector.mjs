// @ts-check
// „Kolekcja” (2026-11-28, asked for by the owner): the collector module, apart from the labels
// (migration 157). A collection is a series with its volumes (from a ready or pasted list); each
// volume is linked to the catalogue books that are that volume (ISBN, original title, Polish title
// among the books of the collection's universes; the owner's own links win and a removed link never
// comes back); the owner's copies say what is on the shelf. Covers, offers and valuations come from
// the catalogue through the linked books (worksMarket, the same rules as „Okazje”).
import { randomUUID } from 'node:crypto';
import { editionCovers } from './catalog-api.mjs';
import { proxiedImage } from './offer-images.mjs';
import { isbnKeys } from './isbn-normalization.mjs';
import { worksMarket } from './label-market.mjs';
import { parseCanon, polishMatch, titleKey, titleRank } from './series-canon.mjs';
import { PRESET_LIST } from './series-canon-presets.mjs';
import { fold } from './title-proposals.mjs';
import { sniperPhrase } from './market-index.mjs';
import {
  bestStreaks,
  readingHistory,
  readingOf,
  readingSummary,
  shelfReading,
} from './collector-reading.mjs';
import { photosOfCopies } from './collector-photos.mjs';
import { volumePulses } from './collector-rarity.mjs';
import { collectorSellers } from './collector-sellers.mjs';
import { recordShelfValue, shelfValueTrend } from './collector-value.mjs';
import { collectorBudget } from './collector-budget.mjs';

/** @typedef {{ database: import('node:sqlite').DatabaseSync, transaction?: (work: () => any) => any }} Repo */

const MAX_VOLUMES = 500;
const CONDITIONS = ['new', 'very_good', 'good', 'satisfactory', 'poor'];
const COPY_STATUSES = ['owned', 'ordered'];
const STRENGTH = { isbn: 3, original: 2, title: 1 };
/**
 * The version of the matching rules: when it changes, every collection is matched again the next
 * time the shelf is opened (2: exact long titles anywhere in the catalogue, 2026-11-28).
 */
export const MATCH_VERSION = 2;
const MATCH_KEY = 'collector_match_version';

/**
 * What the matching reads of the catalogue, in one short text: books, editions (and their original
 * titles), ISBNs, series metadata, labels and removals. Cheap: a few aggregates. A table the
 * matching starts to read must join it (test/collector.test.mjs pins the cases).
 * @param {Repo} repository
 */
function catalogueStamp(repository) {
  const row = /** @type {any} */ (
    repository.database
      .prepare(
        // Sums of row ids catch a row swapped for another (same count); lengths catch a renamed
        // label and an original title filled in without a new updated_at (a manual edition).
        `SELECT (SELECT count(*) || '/' || ifnull(max(updated_at), '') FROM works) AS w,
                (SELECT count(*) || '/' || ifnull(max(updated_at), '') || '/' ||
                        total(length(original_title)) FROM editions) AS e,
                (SELECT count(*) || '/' || ifnull(sum(id), 0) FROM edition_identifiers) AS i,
                (SELECT count(*) || '/' || ifnull(sum(rowid), 0) FROM edition_series) AS s,
                (SELECT count(*) || '/' || ifnull(sum(rowid), 0) || '/' ||
                        total(length(normalized_label)) FROM work_labels) AS l,
                (SELECT count(*) || '/' || ifnull(sum(rowid), 0) FROM removed_works) AS r`,
      )
      .get()
  );
  return `${MATCH_VERSION}|${row.w}|${row.e}|${row.i}|${row.s}|${row.l}|${row.r}`;
}

/**
 * Matches every collection again when the rules or the catalogue changed since the last time: a
 * book the sniper found and identified by ISBN joins its missing volume without the owner's click.
 * Called when the shelf is opened and after every identification pass (background-jobs.mjs).
 * Returns how many collections were matched.
 * @param {Repo} repository
 */
export function refreshCollectorLinks(repository, { now = () => new Date() } = {}) {
  const stamp = catalogueStamp(repository);
  const row = /** @type {any} */ (
    repository.database.prepare('SELECT value_json FROM app_preferences WHERE key=?').get(MATCH_KEY)
  );
  let known = null;
  try {
    known = row ? JSON.parse(String(row.value_json)) : null;
  } catch {}
  if (known === stamp) return 0;
  const ids = repository.database
    .prepare('SELECT id FROM collector_series')
    .all()
    .map((/** @type {any} */ item) => String(item.id));
  for (const id of ids) matchCollection(repository, id, { now });
  repository.database
    .prepare(
      'INSERT INTO app_preferences(key,value_json,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,updated_at=excluded.updated_at',
    )
    .run(MATCH_KEY, JSON.stringify(stamp), nowIso(now));
  return ids.length;
}

/** @param {string} code @param {number} [statusCode] */
function fail(code, statusCode = 400) {
  throw Object.assign(Error(code), { statusCode });
}
const clean = (/** @type {unknown} */ value) =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();
const nowIso = (/** @type {() => Date} */ now) => now().toISOString();

/** @param {Repo} repository @param {() => any} work */
function atomic(repository, work) {
  return typeof repository.transaction === 'function' ? repository.transaction(work) : work();
}

/** Universe names a ready list searches the catalogue in, besides the collection's own name. */
const PRESET_UNIVERSES = {
  'herezja-horusa': [
    'Herezja Horusa',
    'Horus Heresy',
    'Warhammer 40.000',
    'Warhammer 40,000',
    'Warhammer 40000',
  ],
  'warhammer-fantasy': ['Warhammer', 'Warhammer Fantasy', 'Warhammer Age of Sigmar'],
  'age-of-sigmar': ['Warhammer', 'Warhammer Age of Sigmar', 'Warhammer Fantasy', 'Age of Sigmar'],
  prymarchowie: ['Herezja Horusa', 'Warhammer 40.000', 'Warhammer 40,000', 'Primarchs'],
  'warhammer-40k': ['Warhammer 40.000', 'Warhammer 40,000', 'Warhammer 40000', 'Warhammer'],
  'warhammer-bibliografia': [
    'Warhammer',
    'Warhammer Fantasy',
    'Warhammer 40.000',
    'Herezja Horusa',
    'Prymarchowie',
  ],
};

/** The ready lists a collection can start from. */
export function collectorPresets() {
  return PRESET_LIST.map((item) => ({
    id: item.id,
    name: item.name,
    source: item.source,
    volumes: parseCanon(item.text).volumes.length,
  }));
}

/**
 * A new collection from a ready list (presetId) or a pasted list (text), then matched to the
 * catalogue. The name must be new.
 * @param {Repo} repository
 * @param {{ name?: unknown, presetId?: unknown, text?: unknown, description?: unknown, universes?: unknown }} input
 */
export function createCollection(repository, input = {}, { now = () => new Date() } = {}) {
  const preset = input.presetId
    ? PRESET_LIST.find((item) => item.id === String(input.presetId))
    : null;
  if (input.presetId && !preset) fail('PRESET_NOT_FOUND', 404);
  const name = clean(input.name) || preset?.name.replace(/\s*\(.*\)\s*$/, '') || '';
  if (!name || name.length > 120) fail('INVALID_NAME');
  const key = fold(name);
  if (
    repository.database.prepare('SELECT 1 FROM collector_series WHERE normalized_name=?').get(key)
  )
    fail('COLLECTION_EXISTS', 409);
  const text = preset ? preset.text : typeof input.text === 'string' ? input.text : '';
  const { volumes, skipped } = parseCanon(text);
  // An empty collection (a name only) is built by hand in „Układaj kolekcję”.
  if (!volumes.length && (preset || clean(text))) fail('NO_VOLUMES');
  if (volumes.length > MAX_VOLUMES) fail('TOO_MANY_VOLUMES');
  const universes = [
    ...new Set(
      [
        name,
        ...(Array.isArray(input.universes) ? input.universes.map(String) : []),
        ...(preset ? (PRESET_UNIVERSES[preset.id] ?? []) : []),
      ]
        .map(clean)
        .filter(Boolean),
    ),
  ];
  const id = randomUUID();
  const at = nowIso(now);
  const database = repository.database;
  atomic(repository, () => {
    const position = Number(
      database.prepare('SELECT coalesce(max(position), 0) + 1 AS n FROM collector_series').get()
        ?.n ?? 1,
    );
    database
      .prepare(
        `INSERT INTO collector_series(id, name, normalized_name, description, universes_json, source, position, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?)`,
      )
      .run(
        id,
        name,
        key,
        clean(input.description).slice(0, 300) || null,
        JSON.stringify(universes),
        preset ? `preset:${preset.id}` : volumes.length ? 'paste' : 'builder',
        position,
        at,
        at,
      );
    const insert = database.prepare(
      `INSERT INTO collector_volumes(id, series_id, number, title, original_title, aliases_json, isbns_json, section, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
    );
    for (const item of volumes)
      insert.run(
        randomUUID(),
        id,
        item.volume,
        item.title,
        item.originalTitle,
        JSON.stringify(item.aliases),
        JSON.stringify(item.isbns),
        item.section ?? null,
        at,
        at,
      );
    // The sub-series of the list in the order they come.
    const sections = [...new Set(volumes.map((item) => item.section).filter(Boolean))];
    const addSection = database.prepare(
      'INSERT OR IGNORE INTO collector_sections(series_id, name, position, created_at) VALUES (?,?,?,?)',
    );
    sections.forEach((section, index) => addSection.run(id, section, index + 1, at));
  });
  const matched = volumes.length ? matchCollection(repository, id, { now }) : 0;
  return { id, name, volumes: volumes.length, skipped, matched };
}

/** @param {Repo} repository @param {string} id */
function needSeries(repository, id) {
  const row = repository.database
    .prepare('SELECT * FROM collector_series WHERE id=?')
    .get(String(id));
  if (!row) fail('COLLECTION_NOT_FOUND', 404);
  return /** @type {any} */ (row);
}

/** @param {Repo} repository @param {string} seriesId */
function volumesOf(repository, seriesId) {
  return repository.database
    .prepare('SELECT * FROM collector_volumes WHERE series_id=? ORDER BY number')
    .all(seriesId)
    .map((/** @type {any} */ row) => ({
      ...row,
      aliases: JSON.parse(String(row.aliases_json)),
      isbns: JSON.parse(String(row.isbns_json)),
    }));
}

/**
 * Links the volumes of a collection to catalogue books: by an ISBN of the volume (any book), the
 * original title (unless two volumes share it) or a Polish title among the books of the
 * collection's universes (edition metadata) and of a label of the same name. The owner's links
 * ('manual') and removals ('excluded') are never changed; automatic links that no longer match go.
 * Returns how many volumes have a book.
 * @param {Repo} repository @param {string} seriesId
 */
export function matchCollection(repository, seriesId, { now = () => new Date() } = {}) {
  const series = needSeries(repository, seriesId);
  const database = repository.database;
  const volumes = volumesOf(repository, series.id);
  const universes = JSON.parse(String(series.universes_json)).map((name) => fold(name));
  const own = fold(series.name);
  // Every catalogue book. The books of the collection's universes (edition metadata) and of the
  // labels named like them are „near” and matched as before; any other book is matched only by an
  // exact title of two words or more (or such an original title): „Zabójca Ghuli. Przygody Gotreka
  // Gurnissona” has no series in its metadata and sits only in the label „Warhammer Fantasy”, yet is
  // volume 1 of „Age of Sigmar”. One-word titles („Legion”, „Rota”) stay with the near books.
  const pool = database
    .prepare(
      `SELECT w.id, w.title,
              (SELECT group_concat(DISTINCT e.original_title) FROM editions e
                WHERE e.work_id = w.id AND e.original_title IS NOT NULL AND e.is_unknown = 0) AS originals,
              (w.id IN (SELECT e.work_id FROM edition_series es JOIN editions e ON e.id = es.edition_id
                         WHERE es.normalized_name IN (SELECT value FROM json_each(?1)))
               OR w.id IN (SELECT work_id FROM work_labels WHERE normalized_label IN (SELECT value FROM json_each(?1)))) AS near
         FROM works w
        WHERE NOT EXISTS (SELECT 1 FROM removed_works r WHERE r.work_id = w.id)`,
    )
    .all(JSON.stringify(universes))
    .map((/** @type {any} */ row) => ({
      id: String(row.id),
      title: String(row.title),
      near: Boolean(row.near),
      full: fold(row.title),
      key: titleKey(row.title, own),
      segments: String(row.title)
        .split(/\s*:\s+|\.\s|\s[-–—]\s/)
        .map((part) =>
          fold(part)
            .replace(/^(the|a|an) /, '')
            .trim(),
        )
        .filter(Boolean),
      originals: String(row.originals ?? '')
        .split(',')
        .map((title) => titleKey(title))
        .filter(Boolean),
    }));
  const byIsbn = database.prepare(
    `SELECT DISTINCT e.work_id AS id FROM edition_identifiers i JOIN editions e ON e.id = i.edition_id
      WHERE i.normalized_value IN (SELECT value FROM json_each(?)) AND e.is_unknown = 0
        AND NOT EXISTS (SELECT 1 FROM removed_works r WHERE r.work_id = e.work_id)`,
  );
  /** @type {Map<string, number>} */
  const originalCount = new Map();
  for (const volume of volumes) {
    const key = volume.original_title ? titleKey(volume.original_title) : '';
    if (key) originalCount.set(key, (originalCount.get(key) ?? 0) + 1);
  }
  /** @type {Map<string, { volumeId: string, number: number, by: 'isbn'|'original'|'title', rank: number }>} */
  const best = new Map();
  const offer = (
    /** @type {string} */ workId,
    /** @type {any} */ volume,
    /** @type {'isbn'|'original'|'title'} */ by,
    rank = 0,
  ) => {
    const current = best.get(workId);
    if (
      !current ||
      STRENGTH[by] > STRENGTH[current.by] ||
      (STRENGTH[by] === STRENGTH[current.by] &&
        (rank > current.rank || (rank === current.rank && volume.number < current.number)))
    )
      best.set(workId, { volumeId: volume.id, number: volume.number, by, rank });
  };
  /** @type {[string, any, 'original'|'title'][]} matches outside the universes */
  const wide = [];
  for (const volume of volumes) {
    if (volume.isbns.length)
      for (const row of byIsbn.all(JSON.stringify(volume.isbns.flatMap((isbn) => isbnKeys(isbn)))))
        offer(String(row.id), volume, 'isbn');
    const originalKey = volume.original_title ? titleKey(volume.original_title) : '';
    const original = originalKey && originalCount.get(originalKey) === 1 ? originalKey : '';
    const polish = [volume.title, ...volume.aliases].map((title) => titleKey(title, own));
    const longOriginal = original.includes(' ') ? original : '';
    const longPolish = polish.filter((key) => key.includes(' '));
    for (const work of pool) {
      if (work.near) {
        if (original && work.originals.includes(original)) offer(work.id, volume, 'original');
        else {
          const rank = titleRank(work, polish, original);
          if (rank > 0) offer(work.id, volume, 'title', rank);
        }
        continue;
      }
      // Outside the universes: exact titles of two words or more only, kept aside for now.
      if (longOriginal && work.originals.includes(longOriginal))
        wide.push([work.id, volume, 'original']);
      else if (longPolish.some((key) => work.key === key || work.segments.includes(key)))
        wide.push([work.id, volume, 'title']);
    }
  }
  // A book from outside the universes only fills a volume no near book matched: another „Zabójca
  // demonów” (a Sláine comic) must not join the Warhammer one, an unseen Ulrika book may.
  const filled = new Set([...best.values()].map((match) => match.volumeId));
  for (const [workId, volume, by] of wide)
    if (!filled.has(volume.id) && !best.has(workId)) offer(workId, volume, by, 5);
  const at = nowIso(now);
  atomic(repository, () => {
    const ids = JSON.stringify(volumes.map((volume) => volume.id));
    // When each automatic link was first made survives the rematch (the shelf's „Od ostatniej
    // wizyty” reads it as „the catalogue linked this book”).
    /** @type {Map<string, string>} */
    const since = new Map(
      database
        .prepare(
          `SELECT volume_id, work_id, created_at FROM collector_volume_works
            WHERE volume_id IN (SELECT value FROM json_each(?)) AND match_by IN ('isbn','original','title')`,
        )
        .all(ids)
        .map((/** @type {any} */ row) => [
          `${row.volume_id}|${row.work_id}`,
          String(row.created_at),
        ]),
    );
    // The owner's links and removals stay; every automatic link is worked out again.
    database
      .prepare(
        `DELETE FROM collector_volume_works WHERE volume_id IN (SELECT value FROM json_each(?))
           AND match_by IN ('isbn','original','title')`,
      )
      .run(ids);
    const fixed = new Set(
      database
        .prepare(
          'SELECT work_id FROM collector_volume_works WHERE volume_id IN (SELECT value FROM json_each(?))',
        )
        .all(ids)
        .map((/** @type {any} */ row) => String(row.work_id)),
    );
    const insert = database.prepare(
      'INSERT OR IGNORE INTO collector_volume_works(volume_id, work_id, match_by, created_at) VALUES (?,?,?,?)',
    );
    for (const [workId, match] of best)
      if (!fixed.has(workId))
        insert.run(
          match.volumeId,
          workId,
          match.by,
          since.get(`${match.volumeId}|${workId}`) ?? at,
        );
  });
  return Number(
    database
      .prepare(
        `SELECT count(DISTINCT v.id) AS n FROM collector_volumes v JOIN collector_volume_works l ON l.volume_id = v.id
          WHERE v.series_id = ? AND l.match_by <> 'excluded'`,
      )
      .get(series.id)?.n ?? 0,
  );
}

/** Every collection's volumes with their linked books (not excluded), for the views. */
function linkedWorks(/** @type {Repo} */ repository, /** @type {string[]} */ volumeIds) {
  /** @type {Map<string, { workId: string, title: string, by: string }[]>} */
  const byVolume = new Map();
  if (!volumeIds.length) return byVolume;
  for (const row of repository.database
    .prepare(
      `SELECT l.volume_id, l.work_id, l.match_by, w.title FROM collector_volume_works l JOIN works w ON w.id = l.work_id
        WHERE l.volume_id IN (SELECT value FROM json_each(?)) AND l.match_by <> 'excluded'
        ORDER BY l.match_by = 'manual' DESC, w.title`,
    )
    .all(JSON.stringify(volumeIds))) {
    const list = byVolume.get(String(row.volume_id)) ?? [];
    list.push({ workId: String(row.work_id), title: String(row.title), by: String(row.match_by) });
    byVolume.set(String(row.volume_id), list);
  }
  return byVolume;
}

/** The owner's copies by volume. */
function copiesOf(/** @type {Repo} */ repository, /** @type {string[]} */ volumeIds) {
  /** @type {Map<string, any[]>} */
  const byVolume = new Map();
  if (!volumeIds.length) return byVolume;
  for (const row of repository.database
    .prepare(
      `SELECT c.*, e.title AS edition_title, e.publisher FROM collector_copies c LEFT JOIN editions e ON e.id = c.edition_id
        WHERE c.volume_id IN (SELECT value FROM json_each(?)) ORDER BY c.created_at`,
    )
    .all(JSON.stringify(volumeIds))) {
    const list = byVolume.get(String(row.volume_id)) ?? [];
    list.push({
      id: String(row.id),
      status: String(row.status),
      editionId: row.edition_id == null ? null : String(row.edition_id),
      edition:
        row.edition_title == null
          ? null
          : `${row.edition_title}${row.publisher ? ` (${row.publisher})` : ''}`,
      condition: row.condition == null ? null : String(row.condition),
      pricePaid: row.price_paid == null ? null : Number(row.price_paid),
      acquiredOn: row.acquired_on == null ? null : String(row.acquired_on),
      source: row.source == null ? null : String(row.source),
      note: row.note == null ? null : String(row.note),
    });
    byVolume.set(String(row.volume_id), list);
  }
  const photos = photosOfCopies(
    repository,
    [...byVolume.values()].flat().map((copy) => copy.id),
  );
  for (const list of byVolume.values())
    for (const copy of list) copy.photo = photos.get(copy.id) ?? null;
  return byVolume;
}

/** A cover per work: the first edition of the work that has one. */
function workCovers(/** @type {Repo} */ repository, /** @type {string[]} */ workIds) {
  /** @type {Map<string, string>} */
  const covers = new Map();
  if (!workIds.length) return covers;
  const editions = repository.database
    .prepare(
      'SELECT id, work_id FROM editions WHERE work_id IN (SELECT value FROM json_each(?)) AND is_unknown = 0',
    )
    .all(JSON.stringify(workIds))
    .map((/** @type {any} */ row) => ({ id: String(row.id), workId: String(row.work_id) }));
  const byEdition = editionCovers(
    repository.database,
    editions.map((edition) => edition.id),
  );
  for (const edition of editions) {
    const cover = byEdition.get(edition.id);
    if (cover && !covers.has(edition.workId)) covers.set(edition.workId, cover);
  }
  return covers;
}

/** What a volume is for the owner: owned, ordered, skipped or missing. Pure. */
export function volumeState(
  /** @type {{ skipped?: number|boolean }} */ volume,
  /** @type {{ status: string }[]} */ copies,
) {
  if (copies.some((copy) => copy.status === 'owned')) return 'owned';
  if (copies.some((copy) => copy.status === 'ordered')) return 'ordered';
  return volume.skipped ? 'skipped' : 'missing';
}

/**
 * A collection with every volume: its books, cover, copies, state and the cheapest offer of its
 * books with worth and saving; and the totals (progress, cost to finish, value of the shelf).
 * @param {Repo} repository @param {string} id
 */
export function collectionDetail(
  repository,
  id,
  { at = Date.now(), withUnassigned = true, withPulse = true } = {},
) {
  const series = needSeries(repository, id);
  const volumes = volumesOf(repository, series.id);
  const ids = volumes.map((volume) => volume.id);
  const links = linkedWorks(repository, ids);
  const copies = copiesOf(repository, ids);
  const reading = readingOf(repository, ids);
  const pulses = withPulse ? volumePulses(repository, ids, { at }) : null;
  const allWorks = [
    ...new Map([...links.values()].flat().map((work) => [work.workId, work])).values(),
  ];
  const market = new Map(
    worksMarket(
      repository,
      allWorks.map((work) => ({ id: work.workId, title: work.title })),
      { at },
    ).map((book) => [String(book.workId), book]),
  );
  const covers = workCovers(
    repository,
    allWorks.map((work) => work.workId),
  );
  // The owner's cover of a volume: the photo of an offer they picked (the offer may be gone).
  const chosen = new Map(
    repository.database
      .prepare(
        `SELECT v.id, o.image_url FROM collector_volumes v JOIN offers o ON o.id = v.cover_offer_id
          WHERE v.series_id = ? AND o.image_url IS NOT NULL`,
      )
      .all(series.id)
      .map((/** @type {any} */ row) => [String(row.id), proxiedImage(row.image_url)]),
  );
  const rows = volumes.map((volume) => {
    const works = links.get(volume.id) ?? [];
    const own = copies.get(volume.id) ?? [];
    const offers = works.map((work) => market.get(work.workId)).filter((book) => book?.cheapest);
    const best = offers.reduce(
      (low, book) => (!low || book.cheapest.price < low.cheapest.price ? book : low),
      null,
    );
    const worth =
      works
        .map((work) => market.get(work.workId)?.cheapest?.worth)
        .find((value) => value != null) ?? null;
    return {
      id: volume.id,
      number: volume.number,
      title: volume.title,
      originalTitle: volume.original_title,
      aliases: volume.aliases,
      section: volume.section,
      state: volumeState(volume, own),
      priority: Boolean(volume.priority),
      skipped: Boolean(volume.skipped),
      maxPrice: volume.max_price == null ? null : Number(volume.max_price),
      note: volume.note,
      works,
      cover:
        // The owner's own photo of a copy on the shelf first, then the photo picked from an offer.
        own.find((copy) => copy.status === 'owned' && copy.photo)?.photo ??
        chosen.get(volume.id) ??
        works.map((work) => covers.get(work.workId)).find(Boolean) ??
        null,
      coverChosen: chosen.has(volume.id),
      ownPhoto: own.some((copy) => copy.status === 'owned' && copy.photo),
      copies: own,
      reading: reading.get(volume.id) ?? null,
      cheapest: best ? { ...best.cheapest, workId: best.workId } : null,
      liveOffers: offers.reduce((sum, book) => sum + Number(book.liveOffers ?? 0), 0),
      worth,
      pulse: pulses?.get(volume.id) ?? null,
    };
  });
  const sections = sectionsOf(repository, series.id, rows);
  return {
    ...seriesHead(series),
    volumes: rows,
    totals: totals(rows),
    reading: readingSummary(rows, sections),
    // „Z etykiety, bez tomu” is for the collection view only; the shelf, „Braki”, „Historia” and
    // the fair list skip it (it was half of their time).
    unassigned: withUnassigned ? unassignedLabelBooks(repository, series) : [],
    sections,
  };
}

/**
 * „Z etykiety, bez tomu”: books of the owner's labels named like the collection or one of its
 * universes that no volume has (a book unpinned from a volume counts too), apart from the ones the
 * owner marked as not belonging. With a cover and the cheapest offer, so the owner can tell them
 * apart. Read only.
 * @param {Repo} repository @param {any} series
 */
export function unassignedLabelBooks(repository, series, { at = Date.now() } = {}) {
  const keys = [series.name, ...JSON.parse(String(series.universes_json))].map((name) =>
    fold(name),
  );
  const rows = repository.database
    .prepare(
      `SELECT DISTINCT w.id, w.title, wl.label FROM work_labels wl JOIN works w ON w.id = wl.work_id
        WHERE wl.normalized_label IN (SELECT value FROM json_each(?1))
          AND NOT EXISTS (SELECT 1 FROM removed_works r WHERE r.work_id = w.id)
          AND NOT EXISTS (SELECT 1 FROM collector_ignored i WHERE i.series_id = ?2 AND i.work_id = w.id)
          AND NOT EXISTS (SELECT 1 FROM collector_volume_works l JOIN collector_volumes v ON v.id = l.volume_id
                           WHERE v.series_id = ?2 AND l.work_id = w.id AND l.match_by <> 'excluded')
        ORDER BY w.title`,
    )
    .all(JSON.stringify(keys), series.id)
    .map((/** @type {any} */ row) => ({
      workId: String(row.id),
      title: String(row.title),
      label: String(row.label),
    }));
  const unique = [...new Map(rows.map((row) => [row.workId, row])).values()];
  const market = new Map(
    worksMarket(
      repository,
      unique.map((row) => ({ id: row.workId, title: row.title })),
      { at },
    ).map((book) => [String(book.workId), book]),
  );
  const covers = workCovers(
    repository,
    unique.map((row) => row.workId),
  );
  return unique.map((row) => ({
    ...row,
    cover: covers.get(row.workId) ?? null,
    cheapest: market.get(row.workId)?.cheapest ?? null,
    liveOffers: Number(market.get(row.workId)?.liveOffers ?? 0),
  }));
}

/** The owner: this label book does not belong to the collection (it leaves „Z etykiety, bez tomu”). */
export function ignoreWork(
  /** @type {Repo} */ repository,
  /** @type {string} */ seriesId,
  /** @type {{ workId?: unknown }} */ input = {},
  { now = () => new Date() } = {},
) {
  const series = needSeries(repository, seriesId);
  const workId = String(input.workId ?? '');
  if (!repository.database.prepare('SELECT 1 FROM works WHERE id=?').get(workId))
    fail('WORK_NOT_FOUND', 404);
  repository.database
    .prepare(
      'INSERT OR IGNORE INTO collector_ignored(series_id, work_id, created_at) VALUES (?,?,?)',
    )
    .run(series.id, workId, nowIso(now));
  return { seriesId: series.id, workId, ignored: true };
}

/**
 * Every offer assigned to the catalogue books of a volume, for the owner to check them: the listing
 * title, price, condition, availability, edition, photo, and whether it is the volume's cover.
 * Buyable ones first, cheapest first. Read only.
 * @param {Repo} repository @param {string} volumeId
 */
export function volumeOffers(repository, volumeId, { limit = 150 } = {}) {
  const volume = /** @type {any} */ (
    repository.database.prepare('SELECT * FROM collector_volumes WHERE id=?').get(String(volumeId))
  );
  if (!volume) fail('VOLUME_NOT_FOUND', 404);
  const workIds = repository.database
    .prepare(
      "SELECT work_id FROM collector_volume_works WHERE volume_id=? AND match_by <> 'excluded'",
    )
    .all(volume.id)
    .map((/** @type {any} */ row) => String(row.work_id));
  return {
    volumeId: volume.id,
    coverOfferId: volume.cover_offer_id == null ? null : String(volume.cover_offer_id),
    items: offersOfWorks(repository, workIds, { limit }).map((item) => ({
      ...item,
      cover: volume.cover_offer_id === item.offerId,
    })),
  };
}

/**
 * The offers of one catalogue book, to check what it is before assigning it to a volume.
 * @param {Repo} repository @param {string} workId
 */
export function workOffers(repository, workId) {
  if (!repository.database.prepare('SELECT 1 FROM works WHERE id=?').get(String(workId)))
    fail('WORK_NOT_FOUND', 404);
  return {
    workId: String(workId),
    coverOfferId: null,
    items: offersOfWorks(repository, [String(workId)]),
  };
}

/**
 * Every offer assigned to the given catalogue books: buyable ones first, cheapest first.
 * @param {Repo} repository @param {string[]} workIds
 */
function offersOfWorks(repository, workIds, { limit = 150 } = {}) {
  if (!workIds.length) return [];
  const rows = repository.database
    .prepare(
      `SELECT o.id, o.source, o.original_title AS title, o.normalized_url AS url, o.current_price AS price,
              o.availability, coalesce(o.condition_class, 'unknown') AS condition, o.image_url, o.first_seen_at AS firstSeenAt,
              e.title AS editionTitle, e.publisher, w.title AS workTitle
         FROM editions e
         JOIN offer_matches m ON m.edition_id = e.id AND m.status = 'active'
         JOIN offers o ON o.id = m.offer_id
         JOIN works w ON w.id = e.work_id
        WHERE e.work_id IN (SELECT value FROM json_each(?)) AND e.is_unknown = 0
        ORDER BY o.availability IN ('available','unconfirmed') DESC, o.current_price IS NULL, o.current_price
        LIMIT ?`,
    )
    .all(JSON.stringify(workIds), limit);
  return rows.map((/** @type {any} */ row) => ({
    offerId: String(row.id),
    source: String(row.source),
    title: String(row.title),
    url: String(row.url),
    price: row.price == null || Number(row.price) >= 1_000_000 ? null : Number(row.price),
    availability: String(row.availability),
    buyable: ['available', 'unconfirmed'].includes(String(row.availability)),
    condition: String(row.condition),
    image: row.image_url ? proxiedImage(row.image_url, 'thumb') : null,
    firstSeenAt: row.firstSeenAt == null ? null : String(row.firstSeenAt),
    edition: `${row.editionTitle}${row.publisher ? ` (${row.publisher})` : ''}`,
    work: String(row.workTitle),
    cover: false,
  }));
}

/** @param {any} series */
function seriesHead(series) {
  return {
    id: String(series.id),
    name: String(series.name),
    description: series.description == null ? null : String(series.description),
    universes: JSON.parse(String(series.universes_json)),
    source: series.source == null ? null : String(series.source),
  };
}

/** Progress and money of a collection's volumes. Pure. */
export function totals(/** @type {any[]} */ rows) {
  const counted = rows.filter((row) => row.state !== 'skipped');
  const owned = counted.filter((row) => row.state === 'owned').length;
  const ordered = counted.filter((row) => row.state === 'ordered').length;
  const missing = counted.filter((row) => row.state === 'missing');
  const priced = missing.filter((row) => row.cheapest);
  const copies = rows.flatMap((row) => row.copies);
  return {
    volumes: counted.length,
    owned,
    ordered,
    missing: missing.length,
    skipped: rows.length - counted.length,
    percent: counted.length ? Math.round(((owned + ordered) / counted.length) * 100) : 0,
    complete: counted.length > 0 && owned === counted.length,
    finishCost: priced.reduce((sum, row) => sum + Number(row.cheapest.price), 0),
    missingWithOffer: priced.length,
    missingNotInCatalogue: missing.filter((row) => !row.works.length).length,
    // What the shelf is worth now (the market valuation of each owned volume) and what it cost.
    shelfValue: counted
      .filter((row) => row.state === 'owned' && row.worth != null)
      .reduce((sum, row) => sum + Number(row.worth), 0),
    spent: copies.reduce((sum, copy) => sum + Number(copy.pricePaid ?? 0), 0),
    copies: copies.length,
  };
}

/**
 * „Regał”: one spine per volume of a collection, in the collection order (volumes without a
 * sub-series first, then each sub-series, by number); skipped volumes are left out. A missing
 * volume carries the cheapest offer (an edition reached by ISBN) and whether it is under the
 * valuation or the owner's price.
 * @param {any} detail
 */
export function shelfSpines(detail) {
  const sections = detail.sections ?? [];
  const rank = (/** @type {any} */ volume) => {
    const at = volume.section ? sections.indexOf(volume.section) : -1;
    return at < 0 ? -1 : at;
  };
  return detail.volumes
    .filter((/** @type {any} */ volume) => volume.state !== 'skipped')
    .sort((/** @type {any} */ a, /** @type {any} */ b) => rank(a) - rank(b) || a.number - b.number)
    .map((/** @type {any} */ volume) => ({
      id: volume.id,
      number: volume.number,
      title: volume.title,
      section: volume.section ?? null,
      state: volume.state,
      cover: volume.cover ?? null,
      read: volume.reading?.status ?? null,
      priority: Boolean(volume.priority),
      price: volume.state === 'missing' && volume.cheapest ? volume.cheapest.price : null,
      deal:
        volume.state === 'missing' &&
        Boolean(volume.cheapest) &&
        (Number(volume.cheapest.saving) > 0 ||
          (volume.maxPrice != null && volume.cheapest.price <= volume.maxPrice)),
    }));
}

/**
 * The shelf: every collection with its totals, up to 4 covers (owned volumes first) and the best
 * offer on a missing volume now.
 * @param {Repo} repository
 */
export function collectorShelf(repository, { at = Date.now() } = {}) {
  refreshCollectorLinks(repository);
  const series = repository.database
    .prepare('SELECT * FROM collector_series ORDER BY position, name')
    .all();
  // „Dokończenie wszystkich”: each book once, though it fills a volume in two collections.
  /** @type {Map<string, number>} */
  const finishOffers = new Map();
  const collections = series.map((row) => {
    const detail = collectionDetail(repository, String(/** @type {any} */ (row).id), {
      at,
      withUnassigned: false,
      withPulse: false,
    });
    const covers = [
      ...detail.volumes.filter((volume) => volume.state === 'owned' && volume.cover),
      ...detail.volumes.filter((volume) => volume.state !== 'owned' && volume.cover),
    ]
      .slice(0, 4)
      .map((volume) => volume.cover);
    const deals = detail.volumes
      .filter((volume) => volume.state === 'missing' && volume.cheapest)
      .sort(
        (a, b) =>
          Number(b.priority) - Number(a.priority) ||
          Number(b.cheapest.saving ?? -Infinity) - Number(a.cheapest.saving ?? -Infinity) ||
          a.cheapest.price - b.cheapest.price,
      );
    for (const volume of deals) finishOffers.set(volume.cheapest.offerId, volume.cheapest.price);
    const next = deals[0];
    return {
      spines: shelfSpines(detail),
      hunt: deals.length,
      id: detail.id,
      name: detail.name,
      description: detail.description,
      totals: detail.totals,
      reading: detail.reading,
      covers,
      next: next
        ? {
            number: next.number,
            title: next.title,
            price: next.cheapest.price,
            saving: next.cheapest.saving ?? null,
            url: next.cheapest.url,
            source: next.cheapest.source,
          }
        : null,
    };
  });
  let finishAll = 0;
  for (const price of finishOffers.values()) finishAll += price;
  // „Wartość półki w czasie”: one point a day, written when the shelf is opened. The value is the
  // sum of the collections, as „Wartość półki” above it (an owned book in two collections is two
  // volumes the owner marked). A failed write never breaks the shelf.
  if (collections.length)
    try {
      recordShelfValue(
        repository,
        {
          value: collections.reduce((sum, item) => sum + Number(item.totals.shelfValue ?? 0), 0),
          owned: collections.reduce((sum, item) => sum + Number(item.totals.owned ?? 0), 0),
          spent: collections.reduce((sum, item) => sum + Number(item.totals.spent ?? 0), 0),
          finish: finishAll,
        },
        { now: () => new Date(at) },
      );
    } catch {}
  return {
    collections,
    finishAll,
    valueTrend: shelfValueTrend(repository),
    reading: shelfReading(collections),
    presets: collectorPresets(),
  };
}

/**
 * The owner's settings of a volume: wanted most, not collected, the highest price, a note.
 * @param {Repo} repository @param {string} id
 * @param {{ priority?: unknown, skipped?: unknown, maxPrice?: unknown, note?: unknown, coverOfferId?: unknown }} input
 */
export function updateVolume(repository, id, input = {}, { now = () => new Date() } = {}) {
  const row = repository.database
    .prepare('SELECT * FROM collector_volumes WHERE id=?')
    .get(String(id));
  if (!row) fail('VOLUME_NOT_FOUND', 404);
  const next = /** @type {any} */ ({ ...row });
  if (input.priority !== undefined) next.priority = input.priority === true ? 1 : 0;
  if (input.skipped !== undefined) next.skipped = input.skipped === true ? 1 : 0;
  if (input.maxPrice !== undefined) {
    const value = input.maxPrice === null || input.maxPrice === '' ? null : Number(input.maxPrice);
    if (value !== null && (!Number.isInteger(value) || value < 1 || value > 999999))
      fail('INVALID_PRICE');
    next.max_price = value;
  }
  if (input.note !== undefined) next.note = clean(input.note).slice(0, 500) || null;
  if (input.coverOfferId !== undefined) {
    const offerId =
      input.coverOfferId === null || input.coverOfferId === '' ? null : String(input.coverOfferId);
    if (
      offerId &&
      !repository.database
        .prepare('SELECT 1 FROM offers WHERE id=? AND image_url IS NOT NULL')
        .get(offerId)
    )
      fail('OFFER_NOT_FOUND', 404);
    next.cover_offer_id = offerId;
  }
  repository.database
    .prepare(
      'UPDATE collector_volumes SET priority=?, skipped=?, max_price=?, note=?, cover_offer_id=?, updated_at=? WHERE id=?',
    )
    .run(
      next.priority,
      next.skipped,
      next.max_price,
      next.note,
      next.cover_offer_id ?? null,
      nowIso(now),
      next.id,
    );
  return {
    id: next.id,
    priority: Boolean(next.priority),
    skipped: Boolean(next.skipped),
    maxPrice: next.max_price,
    note: next.note,
  };
}

/**
 * A copy on the owner's shelf (or on its way): condition, price paid in grosze, date, where from.
 * @param {Repo} repository @param {string} volumeId
 * @param {{ status?: unknown, editionId?: unknown, condition?: unknown, pricePaid?: unknown, acquiredOn?: unknown, source?: unknown, note?: unknown }} input
 */
export function addCopy(repository, volumeId, input = {}, { now = () => new Date() } = {}) {
  if (
    !repository.database.prepare('SELECT 1 FROM collector_volumes WHERE id=?').get(String(volumeId))
  )
    fail('VOLUME_NOT_FOUND', 404);
  const copy = copyFields(repository, input);
  const id = randomUUID();
  const at = nowIso(now);
  repository.database
    .prepare(
      `INSERT INTO collector_copies(id, volume_id, status, edition_id, condition, price_paid, acquired_on, source, note, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(
      id,
      String(volumeId),
      copy.status,
      copy.editionId,
      copy.condition,
      copy.pricePaid,
      copy.acquiredOn ?? at.slice(0, 10),
      copy.source,
      copy.note,
      at,
      at,
    );
  return {
    id,
    volumeId: String(volumeId),
    ...copy,
    acquiredOn: copy.acquiredOn ?? at.slice(0, 10),
  };
}

/** @param {Repo} repository @param {any} input */
function copyFields(repository, input) {
  const status = input.status === undefined ? 'owned' : String(input.status);
  if (!COPY_STATUSES.includes(status)) fail('INVALID_COPY_STATUS');
  const condition =
    input.condition == null || input.condition === '' ? null : String(input.condition);
  if (condition && !CONDITIONS.includes(condition)) fail('INVALID_CONDITION');
  const pricePaid =
    input.pricePaid == null || input.pricePaid === '' ? null : Number(input.pricePaid);
  if (pricePaid !== null && (!Number.isInteger(pricePaid) || pricePaid < 0 || pricePaid > 9999999))
    fail('INVALID_PRICE');
  const acquiredOn =
    input.acquiredOn == null || input.acquiredOn === '' ? null : String(input.acquiredOn);
  if (acquiredOn && !/^\d{4}-\d{2}-\d{2}$/.test(acquiredOn)) fail('INVALID_DATE');
  const editionId = input.editionId ? String(input.editionId) : null;
  if (editionId && !repository.database.prepare('SELECT 1 FROM editions WHERE id=?').get(editionId))
    fail('EDITION_NOT_FOUND', 404);
  return {
    status,
    editionId,
    condition,
    pricePaid,
    acquiredOn,
    source: clean(input.source).slice(0, 120) || null,
    note: clean(input.note).slice(0, 500) || null,
  };
}

/** Changes a copy (e.g. „w drodze” → „mam”). */
export function updateCopy(
  /** @type {Repo} */ repository,
  /** @type {string} */ id,
  /** @type {any} */ input = {},
  { now = () => new Date() } = {},
) {
  const row = /** @type {any} */ (
    repository.database.prepare('SELECT * FROM collector_copies WHERE id=?').get(String(id))
  );
  if (!row) fail('COPY_NOT_FOUND', 404);
  const merged = copyFields(repository, {
    status: input.status ?? row.status,
    editionId: input.editionId === undefined ? row.edition_id : input.editionId,
    condition: input.condition === undefined ? row.condition : input.condition,
    pricePaid: input.pricePaid === undefined ? row.price_paid : input.pricePaid,
    acquiredOn: input.acquiredOn === undefined ? row.acquired_on : input.acquiredOn,
    source: input.source === undefined ? row.source : input.source,
    note: input.note === undefined ? row.note : input.note,
  });
  repository.database
    .prepare(
      'UPDATE collector_copies SET status=?, edition_id=?, condition=?, price_paid=?, acquired_on=?, source=?, note=?, updated_at=? WHERE id=?',
    )
    .run(
      merged.status,
      merged.editionId,
      merged.condition,
      merged.pricePaid,
      merged.acquiredOn,
      merged.source,
      merged.note,
      nowIso(now),
      row.id,
    );
  return { id: row.id, ...merged };
}

export function deleteCopy(/** @type {Repo} */ repository, /** @type {string} */ id) {
  const result = repository.database
    .prepare('DELETE FROM collector_copies WHERE id=?')
    .run(String(id));
  if (!result.changes) fail('COPY_NOT_FOUND', 404);
  return { deleted: true };
}

/**
 * The owner links a catalogue book to a volume by hand, or removes a link for good (exclude).
 * @param {Repo} repository @param {string} volumeId @param {{ workId?: unknown, exclude?: unknown }} input
 */
export function linkWork(repository, volumeId, input = {}, { now = () => new Date() } = {}) {
  const volume = /** @type {any} */ (
    repository.database.prepare('SELECT * FROM collector_volumes WHERE id=?').get(String(volumeId))
  );
  if (!volume) fail('VOLUME_NOT_FOUND', 404);
  const workId = String(input.workId ?? '');
  if (!repository.database.prepare('SELECT 1 FROM works WHERE id=?').get(workId))
    fail('WORK_NOT_FOUND', 404);
  const at = nowIso(now);
  atomic(repository, () => {
    if (input.exclude !== true)
      // A book is one volume of a collection: a manual link moves it away from any other volume.
      repository.database
        .prepare(
          `DELETE FROM collector_volume_works WHERE work_id=? AND volume_id IN
             (SELECT id FROM collector_volumes WHERE series_id=?)`,
        )
        .run(workId, volume.series_id);
    repository.database
      .prepare(
        `INSERT INTO collector_volume_works(volume_id, work_id, match_by, created_at) VALUES (?,?,?,?)
         ON CONFLICT(volume_id, work_id) DO UPDATE SET match_by=excluded.match_by, created_at=excluded.created_at`,
      )
      .run(volume.id, workId, input.exclude === true ? 'excluded' : 'manual', at);
  });
  return { volumeId: volume.id, workId, by: input.exclude === true ? 'excluded' : 'manual' };
}

export function deleteCollection(/** @type {Repo} */ repository, /** @type {string} */ id) {
  const series = needSeries(repository, id);
  repository.database.prepare('DELETE FROM collector_series WHERE id=?').run(series.id);
  return { deleted: true };
}

/** Catalogue books that may be a volume: for the owner's own link (search by title). */
export function searchWorks(
  /** @type {Repo} */ repository,
  /** @type {string} */ text,
  { limit = 12 } = {},
) {
  const needle = fold(text);
  if (needle.length < 2) return [];
  return repository.database
    .prepare(
      `SELECT w.id, w.title, w.authors_json FROM works w
        WHERE NOT EXISTS (SELECT 1 FROM removed_works r WHERE r.work_id = w.id)
        ORDER BY w.title`,
    )
    .all()
    .filter(
      (/** @type {any} */ row) =>
        polishMatch(fold(row.title), needle) || fold(row.title).includes(needle),
    )
    .slice(0, limit)
    .map((/** @type {any} */ row) => ({ workId: String(row.id), title: String(row.title) }));
}

// ---- „Układaj kolekcję”: the builder of a collection -------------------------------------------

/**
 * The sub-series of a collection in the owner's order: the saved ones, then any a volume names
 * that is not saved (a list pasted before sub-series were kept). Read only.
 * @param {Repo} repository @param {string} seriesId @param {{ section: string|null }[]} volumes
 */
export function sectionsOf(repository, seriesId, volumes) {
  const saved = repository.database
    .prepare('SELECT name FROM collector_sections WHERE series_id=? ORDER BY position, name')
    .all(seriesId)
    .map((/** @type {any} */ row) => String(row.name));
  const named = volumes
    .map((volume) => volume.section)
    .filter((name) => name && !saved.includes(name));
  return [...saved, ...new Set(named)];
}

/** @param {unknown} value */
function sectionName(value) {
  const name = clean(value);
  if (!name || name.length > 120) fail('INVALID_SECTION');
  return name;
}

/** Renames a collection, its description and where its books are looked for in the catalogue. */
export function renameCollection(
  /** @type {Repo} */ repository,
  /** @type {string} */ id,
  /** @type {{ name?: unknown, description?: unknown, universes?: unknown }} */ input = {},
  { now = () => new Date() } = {},
) {
  const series = needSeries(repository, id);
  const name = input.name === undefined ? series.name : clean(input.name);
  if (!name || name.length > 120) fail('INVALID_NAME');
  const key = fold(name);
  const other = repository.database
    .prepare('SELECT id FROM collector_series WHERE normalized_name=?')
    .get(key);
  if (other && String(/** @type {any} */ (other).id) !== series.id) fail('COLLECTION_EXISTS', 409);
  const description =
    input.description === undefined
      ? series.description
      : clean(input.description).slice(0, 300) || null;
  // Where the books are looked for: the names the owner gives (or the saved ones), and the name.
  const given =
    input.universes === undefined
      ? JSON.parse(String(series.universes_json))
      : (Array.isArray(input.universes)
          ? input.universes
          : String(input.universes).split(/\s*[/;,]\s*/)
        )
          .map(clean)
          .filter(Boolean);
  const universes = [...new Set([...given, name])].slice(0, 20);
  repository.database
    .prepare(
      'UPDATE collector_series SET name=?, normalized_name=?, description=?, universes_json=?, updated_at=? WHERE id=?',
    )
    .run(name, key, description, JSON.stringify(universes), nowIso(now), series.id);
  if (input.universes !== undefined) matchCollection(repository, series.id, { now });
  return { id: series.id, name, description, universes };
}

/**
 * Sub-series: add (at the end), rename (its volumes follow), move up or down, delete (its volumes
 * stay, without a sub-series).
 * @param {Repo} repository @param {string} seriesId
 * @param {{ action?: unknown, name?: unknown, to?: unknown, direction?: unknown }} input
 */
export function editSection(repository, seriesId, input = {}, { now = () => new Date() } = {}) {
  const series = needSeries(repository, seriesId);
  const database = repository.database;
  const current = sectionsOf(repository, series.id, volumesOf(repository, series.id));
  const name = sectionName(input.name);
  const save = (/** @type {string[]} */ order) =>
    atomic(repository, () => {
      database.prepare('DELETE FROM collector_sections WHERE series_id=?').run(series.id);
      const insert = database.prepare(
        'INSERT INTO collector_sections(series_id, name, position, created_at) VALUES (?,?,?,?)',
      );
      order.forEach((section, index) => insert.run(series.id, section, index + 1, nowIso(now)));
    });
  if (input.action === 'add') {
    if (current.includes(name)) fail('SECTION_EXISTS', 409);
    save([...current, name]);
  } else if (!current.includes(name)) fail('SECTION_NOT_FOUND', 404);
  else if (input.action === 'rename') {
    const to = sectionName(input.to);
    if (to !== name && current.includes(to)) fail('SECTION_EXISTS', 409);
    atomic(repository, () => {
      database
        .prepare('UPDATE collector_volumes SET section=? WHERE series_id=? AND section=?')
        .run(to, series.id, name);
      save(current.map((section) => (section === name ? to : section)));
    });
  } else if (input.action === 'move') {
    const index = current.indexOf(name);
    const target = index + (input.direction === 'up' ? -1 : 1);
    if (target < 0 || target >= current.length) return { sections: current };
    const order = [...current];
    [order[index], order[target]] = [order[target], order[index]];
    save(order);
  } else if (input.action === 'delete') {
    atomic(repository, () => {
      database
        .prepare('UPDATE collector_volumes SET section=NULL WHERE series_id=? AND section=?')
        .run(series.id, name);
      save(current.filter((section) => section !== name));
    });
  } else fail('INVALID_ACTION');
  return { sections: sectionsOf(repository, series.id, volumesOf(repository, series.id)) };
}

/** Volume fields from the builder form: number, titles, original title, ISBNs, sub-series. */
function volumeFields(
  /** @type {Repo} */ repository,
  /** @type {string} */ seriesId,
  /** @type {any} */ input,
  /** @type {string|null} */ selfId,
) {
  const title = clean(input.title);
  if (!title || title.length > 300) fail('INVALID_TITLE');
  const number = Number(input.number);
  if (!Number.isInteger(number) || number < 1 || number > 10000) fail('INVALID_NUMBER');
  const taken = repository.database
    .prepare('SELECT id FROM collector_volumes WHERE series_id=? AND number=?')
    .get(seriesId, number);
  if (taken && String(/** @type {any} */ (taken).id) !== selfId) fail('NUMBER_TAKEN', 409);
  const list = (/** @type {unknown} */ value) =>
    (Array.isArray(value) ? value : String(value ?? '').split(/\s*[/;\n]\s*/))
      .map(clean)
      .filter(Boolean);
  const isbns = list(input.isbns)
    .map((value) => isbnKeys(value).find((key) => /^97[89]\d{10}$/.test(key)) ?? '')
    .filter(Boolean);
  if (list(input.isbns).length !== isbns.length) fail('INVALID_ISBN');
  const section =
    input.section == null || clean(input.section) === '' ? null : sectionName(input.section);
  return {
    number,
    title,
    originalTitle: clean(input.originalTitle).slice(0, 300) || null,
    aliases: list(input.aliases).map((alias) => alias.slice(0, 300)),
    isbns: [...new Set(isbns)],
    section,
  };
}

/** The next free number of a collection. */
function nextNumber(/** @type {Repo} */ repository, /** @type {string} */ seriesId) {
  return Number(
    repository.database
      .prepare('SELECT coalesce(max(number), 0) + 1 AS n FROM collector_volumes WHERE series_id=?')
      .get(seriesId)?.n ?? 1,
  );
}

/**
 * Adds a volume by hand (the next free number unless one is given) and matches it to the catalogue.
 * A new sub-series it names is added at the end.
 * @param {Repo} repository @param {string} seriesId @param {any} input
 */
export function addVolume(repository, seriesId, input = {}, { now = () => new Date() } = {}) {
  const series = needSeries(repository, seriesId);
  const fields = volumeFields(
    repository,
    series.id,
    { ...input, number: input.number ?? nextNumber(repository, series.id) },
    null,
  );
  const id = randomUUID();
  const at = nowIso(now);
  atomic(repository, () => {
    repository.database
      .prepare(
        `INSERT INTO collector_volumes(id, series_id, number, title, original_title, aliases_json, isbns_json, section, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(
        id,
        series.id,
        fields.number,
        fields.title,
        fields.originalTitle,
        JSON.stringify(fields.aliases),
        JSON.stringify(fields.isbns),
        fields.section,
        at,
        at,
      );
    if (fields.section && !sectionsOf(repository, series.id, []).includes(fields.section))
      repository.database
        .prepare(
          'INSERT OR IGNORE INTO collector_sections(series_id, name, position, created_at) VALUES (?, ?, (SELECT coalesce(max(position), 0) + 1 FROM collector_sections WHERE series_id = ?), ?)',
        )
        .run(series.id, fields.section, series.id, at);
  });
  matchCollection(repository, series.id, { now });
  return { id, ...fields };
}

/** Changes a volume's number, titles, ISBNs or sub-series, then matches the collection again. */
export function editVolume(
  /** @type {Repo} */ repository,
  /** @type {string} */ volumeId,
  /** @type {any} */ input = {},
  { now = () => new Date() } = {},
) {
  const row = /** @type {any} */ (
    repository.database.prepare('SELECT * FROM collector_volumes WHERE id=?').get(String(volumeId))
  );
  if (!row) fail('VOLUME_NOT_FOUND', 404);
  const fields = volumeFields(
    repository,
    row.series_id,
    {
      number: input.number ?? row.number,
      title: input.title ?? row.title,
      originalTitle: input.originalTitle === undefined ? row.original_title : input.originalTitle,
      aliases: input.aliases === undefined ? JSON.parse(String(row.aliases_json)) : input.aliases,
      isbns: input.isbns === undefined ? JSON.parse(String(row.isbns_json)) : input.isbns,
      section: input.section === undefined ? row.section : input.section,
    },
    row.id,
  );
  const at = nowIso(now);
  atomic(repository, () => {
    repository.database
      .prepare(
        'UPDATE collector_volumes SET number=?, title=?, original_title=?, aliases_json=?, isbns_json=?, section=?, updated_at=? WHERE id=?',
      )
      .run(
        fields.number,
        fields.title,
        fields.originalTitle,
        JSON.stringify(fields.aliases),
        JSON.stringify(fields.isbns),
        fields.section,
        at,
        row.id,
      );
    if (fields.section && !sectionsOf(repository, row.series_id, []).includes(fields.section))
      repository.database
        .prepare(
          'INSERT OR IGNORE INTO collector_sections(series_id, name, position, created_at) VALUES (?, ?, (SELECT coalesce(max(position), 0) + 1 FROM collector_sections WHERE series_id = ?), ?)',
        )
        .run(row.series_id, fields.section, row.series_id, at);
  });
  matchCollection(repository, row.series_id, { now });
  return { id: row.id, ...fields };
}

/** Removes a volume with its copies and links. */
export function deleteVolume(/** @type {Repo} */ repository, /** @type {string} */ volumeId) {
  const result = repository.database
    .prepare('DELETE FROM collector_volumes WHERE id=?')
    .run(String(volumeId));
  if (!result.changes) fail('VOLUME_NOT_FOUND', 404);
  return { deleted: true };
}

// ---- The collection feeds the rest of the app: „Okazje” of the „Mój” mode, alerts, sniper, „Kupiłem”

/** Every catalogue book linked to a volume of any collection (not removed by the owner). */
export function collectorWorkIds(/** @type {Repo} */ repository) {
  return new Set(
    repository.database
      .prepare(
        "SELECT DISTINCT work_id AS id FROM collector_volume_works WHERE match_by <> 'excluded'",
      )
      .all()
      .map((/** @type {any} */ row) => String(row.id)),
  );
}

/** SQL: volumes the owner still looks for (no copy, not skipped). */
const MISSING = `v.skipped = 0 AND NOT EXISTS (SELECT 1 FROM collector_copies c WHERE c.volume_id = v.id)`;

/** Catalogue books of the missing volumes: what „Okazje”, the alerts and the sniper look for. */
export function collectorWantedWorkIds(/** @type {Repo} */ repository) {
  return new Set(
    repository.database
      .prepare(
        `SELECT DISTINCT l.work_id AS id FROM collector_volume_works l JOIN collector_volumes v ON v.id = l.volume_id
          WHERE l.match_by <> 'excluded' AND ${MISSING}`,
      )
      .all()
      .map((/** @type {any} */ row) => String(row.id)),
  );
}

/** Book → the collections it is a volume of (for „★ Brakuje w …” in „Okazje”), and whether wanted most. */
export function collectorWorkSeries(/** @type {Repo} */ repository) {
  /** @type {Map<string, { series: string[], priority: boolean }>} */
  const map = new Map();
  for (const row of repository.database
    .prepare(
      `SELECT l.work_id, s.name, v.number, v.priority FROM collector_volume_works l
         JOIN collector_volumes v ON v.id = l.volume_id JOIN collector_series s ON s.id = v.series_id
        WHERE l.match_by <> 'excluded' ORDER BY s.position, v.number`,
    )
    .all()) {
    const entry = map.get(String(row.work_id)) ?? { series: [], priority: false };
    entry.series.push(`${row.name} t. ${row.number}`);
    entry.priority = entry.priority || Boolean(row.priority);
    map.set(String(row.work_id), entry);
  }
  return map;
}

/**
 * Sniper phrases of the missing volumes: the words sellers write for its catalogue book, or the
 * volume's title when it has no book yet (with the collection's name when it is one word). Wanted
 * most first, then the volumes with a „Kupuję do” price (the price alarm), then the rest.
 * @param {Repo} repository
 */
export function collectorPhrases(repository) {
  const rows = repository.database
    .prepare(
      `SELECT v.id, v.title, v.priority, s.name AS series,
              (SELECT w.title FROM collector_volume_works l JOIN works w ON w.id = l.work_id
                WHERE l.volume_id = v.id AND l.match_by <> 'excluded' LIMIT 1) AS workTitle,
              (SELECT w.authors_json FROM collector_volume_works l JOIN works w ON w.id = l.work_id
                WHERE l.volume_id = v.id AND l.match_by <> 'excluded' LIMIT 1) AS authors
         FROM collector_volumes v JOIN collector_series s ON s.id = v.series_id
        WHERE ${MISSING}
        ORDER BY v.priority DESC, (v.max_price IS NOT NULL) DESC, s.position, v.number`,
    )
    .all();
  /** @type {Map<string, string>} */
  const phrases = new Map();
  for (const row of rows) {
    let phrase;
    if (row.workTitle) {
      let authors = [];
      try {
        authors = JSON.parse(String(row.authors || '[]'));
      } catch {}
      phrase = sniperPhrase(String(row.workTitle), authors);
    } else {
      const title = String(row.title).replace(/^[.…\s]+/, '');
      phrase = fold(title).split(' ').length >= 2 ? title : `${title} ${row.series}`;
    }
    if (phrase && !phrases.has(fold(phrase))) phrases.set(fold(phrase), phrase);
  }
  return [...phrases.values()];
}

/**
 * „Kupiłem” (a copy bought, stock.mjs) of a missing volume's book: a copy „w drodze” of that
 * edition goes to the collection. Volumes the owner has or skips are left alone. Returns how many.
 * @param {Repo} repository @param {string[]} editionIds
 */
export function collectorMarkOrdered(repository, editionIds, { now = () => new Date() } = {}) {
  if (!editionIds.length) return 0;
  const rows = repository.database
    .prepare(
      `SELECT DISTINCT v.id AS volumeId, e.id AS editionId FROM editions e
         JOIN collector_volume_works l ON l.work_id = e.work_id AND l.match_by <> 'excluded'
         JOIN collector_volumes v ON v.id = l.volume_id
        WHERE e.id IN (SELECT value FROM json_each(?)) AND ${MISSING}`,
    )
    .all(JSON.stringify(editionIds));
  const done = new Set();
  for (const row of rows) {
    if (done.has(row.volumeId)) continue;
    done.add(row.volumeId);
    addCopy(
      repository,
      String(row.volumeId),
      { status: 'ordered', editionId: String(row.editionId), source: 'Kupiłem w BookFlip' },
      { now },
    );
  }
  return done.size;
}

/**
 * „Kupiłem — w drodze” in „Braki”: one book can be a volume of two collections, so a copy on its way
 * goes to each given volume that is still missing, in one transaction; a volume that already has a
 * copy (a second click, or one already done) is left alone. Returns how many got one.
 * @param {Repo} repository @param {unknown} volumeIds
 */
export function markVolumesOrdered(repository, volumeIds, { now = () => new Date() } = {}) {
  const ids = [...new Set(Array.isArray(volumeIds) ? volumeIds.map(String) : [])].slice(0, 20);
  if (!ids.length) fail('NO_VOLUMES');
  return atomic(repository, () => {
    const missing = repository.database
      .prepare(
        `SELECT v.id FROM collector_volumes v WHERE v.id IN (SELECT value FROM json_each(?))
           AND NOT EXISTS (SELECT 1 FROM collector_copies c WHERE c.volume_id = v.id)`,
      )
      .all(JSON.stringify(ids))
      .map((/** @type {any} */ row) => String(row.id));
    for (const id of missing) addCopy(repository, id, { status: 'ordered' }, { now });
    return { ordered: missing.length };
  });
}

/**
 * „Polowanie”: every missing volume of every collection that has an offer now: wanted most first,
 * then the ones at or under the owner's price, then the rare ones (collector-rarity.mjs), then the
 * biggest saving, then the lowest price.
 * @param {Repo} repository
 */
/** How many missing volumes still count as „blisko mety”. */
export const FINISH_LINE_MAX = 3;

/**
 * „Blisko mety”: a sub-series (or a whole collection with sub-series) the owner has started, that
 * misses at most FINISH_LINE_MAX volumes, every one of them with an offer now (an edition reached
 * by ISBN): what finishing it costs. Skipped volumes do not count. Pure on the detail (tested).
 * @param {any} detail
 */
export function finishLineOf(detail) {
  const sections = detail.sections ?? [];
  const groups = [
    {
      section: null,
      volumes: detail.volumes.filter(
        (/** @type {any} */ v) => !v.section || !sections.includes(v.section),
      ),
    },
  ];
  for (const section of sections)
    groups.push({
      section,
      volumes: detail.volumes.filter((/** @type {any} */ v) => v.section === section),
    });
  // The whole collection is its own line only when it has sub-series (else it is the first group).
  if (sections.length) groups.push({ section: null, whole: true, volumes: detail.volumes });
  const lines = [];
  for (const group of groups) {
    const counted = group.volumes.filter((/** @type {any} */ v) => v.state !== 'skipped');
    const missing = counted.filter((/** @type {any} */ v) => v.state === 'missing');
    const have = counted.length - missing.length;
    if (!missing.length || missing.length > FINISH_LINE_MAX || have < 1 || counted.length < 2)
      continue;
    if (!missing.every((/** @type {any} */ v) => v.cheapest)) continue;
    // One line per set of volumes to buy: a sub-series holding every missing volume of the whole
    // collection gives way to the collection (finishing it is the bigger step).
    const key = missing
      .map((/** @type {any} */ v) => v.id)
      .sort()
      .join(',');
    const same = lines.findIndex((line) => line.key === key);
    if (same >= 0 && !group.whole) continue;
    if (same >= 0) lines.splice(same, 1);
    lines.push({
      key,
      collectionId: detail.id,
      collection: detail.name,
      section: group.whole ? null : group.section,
      whole: Boolean(group.whole) || !sections.length,
      // The volumes without a sub-series of a collection that has sub-series.
      loose: !group.whole && !group.section && sections.length > 0,
      have,
      owned: counted.filter((/** @type {any} */ v) => v.state === 'owned').length,
      total: counted.length,
      cost: missing.reduce(
        (/** @type {number} */ sum, /** @type {any} */ v) => sum + v.cheapest.price,
        0,
      ),
      missing: missing
        .sort((/** @type {any} */ a, /** @type {any} */ b) => a.number - b.number)
        .map((/** @type {any} */ v) => ({
          volumeId: v.id,
          number: v.number,
          title: v.title,
          cover: v.cover ?? null,
          price: v.cheapest.price,
          url: v.cheapest.url,
          source: v.cheapest.source,
        })),
    });
  }
  return lines;
}

export function collectorHunt(repository, { at = Date.now() } = {}) {
  const series = repository.database
    .prepare('SELECT id FROM collector_series ORDER BY position, name')
    .all();
  const items = [];
  let missing = 0;
  /** @type {import('./collector-sellers.mjs').MissingVolume[]} */
  const wanted = [];
  /** @type {any[]} */
  const finishLine = [];
  for (const row of series) {
    const detail = collectionDetail(repository, String(/** @type {any} */ (row).id), {
      at,
      withUnassigned: false,
    });
    finishLine.push(...finishLineOf(detail));
    for (const volume of detail.volumes) {
      if (volume.state !== 'missing') continue;
      missing += 1;
      wanted.push({
        volumeId: volume.id,
        collectionId: detail.id,
        collection: detail.name,
        number: volume.number,
        title: volume.title,
        priority: volume.priority,
        workIds: volume.works.map((/** @type {any} */ work) => work.workId),
      });
      if (!volume.cheapest) continue;
      items.push({
        collectionId: detail.id,
        collection: detail.name,
        volumeId: volume.id,
        number: volume.number,
        title: volume.title,
        section: volume.section,
        cover: volume.cover,
        priority: volume.priority,
        maxPrice: volume.maxPrice,
        inBudget: volume.maxPrice != null && volume.cheapest.price <= volume.maxPrice,
        cheapest: volume.cheapest,
        liveOffers: volume.liveOffers,
        pulse: volume.pulse,
        rare: volume.pulse?.level === 'rare',
      });
    }
  }
  // One row per offer (not per book): a book that is a volume of two collections (overlapping ready
  // lists) is one row whose cheapest offer buys both; the other volumes go to `also`, their flags join the row.
  /** @type {Map<string, any>} */
  const rows = new Map();
  for (const item of items) {
    const known = rows.get(item.cheapest.offerId);
    if (!known) {
      rows.set(item.cheapest.offerId, { ...item, also: [] });
      continue;
    }
    known.also.push({
      collectionId: item.collectionId,
      collection: item.collection,
      volumeId: item.volumeId,
      number: item.number,
      title: item.title,
    });
    known.priority ||= item.priority;
    known.rare ||= item.rare;
    if (item.inBudget && !known.inBudget) {
      known.inBudget = true;
      known.maxPrice = item.maxPrice;
    }
  }
  const merged = [...rows.values()];
  merged.sort(
    (a, b) =>
      Number(b.priority) - Number(a.priority) ||
      Number(b.inBudget) - Number(a.inBudget) ||
      Number(b.rare) - Number(a.rare) ||
      Number(b.cheapest.saving ?? -Infinity) - Number(a.cheapest.saving ?? -Infinity) ||
      a.cheapest.price - b.cheapest.price,
  );
  return {
    items: merged,
    summary: {
      missing,
      withOffer: items.length,
      books: merged.length,
      belowWorth: merged.filter((item) => Number(item.cheapest.saving) > 0).length,
      inBudget: merged.filter((item) => item.inBudget).length,
      rare: merged.filter((item) => item.rare).length,
      // Each book once, though it fills a volume in two collections.
      cost: merged.reduce((sum, item) => sum + item.cheapest.price, 0),
    },
    // „Budżet miesiąca”: what this month cost and what still fits (collector-budget.mjs).
    budget: collectorBudget(repository, merged, { at }),
    // „Blisko mety”: the fewest volumes to buy first, then the cheapest.
    finishLine: finishLine
      .sort((a, b) => a.missing.length - b.missing.length || a.cost - b.cost)
      .slice(0, 6),
    // „Od jednego sprzedawcy”: sellers with several missing volumes now (collector-sellers.mjs).
    sellers: collectorSellers(repository, wanted),
  };
}

/**
 * Łowca: the collection volumes a scanned book is (its links), with what the owner has of each.
 * @param {Repo} repository @param {string} workId
 */
export function collectorVolumesOfWork(repository, workId) {
  return repository.database
    .prepare(
      `SELECT v.id, v.number, v.title, v.skipped, v.max_price, s.id AS seriesId, s.name,
              (SELECT group_concat(c.status) FROM collector_copies c WHERE c.volume_id = v.id) AS copies
         FROM collector_volume_works l JOIN collector_volumes v ON v.id = l.volume_id
         JOIN collector_series s ON s.id = v.series_id
        WHERE l.work_id = ? AND l.match_by <> 'excluded'
        ORDER BY s.position, v.number`,
    )
    .all(String(workId))
    .map((/** @type {any} */ row) => ({
      collectionId: String(row.seriesId),
      collection: String(row.name),
      volumeId: String(row.id),
      number: Number(row.number),
      title: String(row.title),
      // „Kupuję do” of the volume; Łowca falls back to the valuation of the scanned edition.
      maxPrice: row.max_price == null ? null : Number(row.max_price),
      state: volumeState(
        row,
        String(row.copies ?? '')
          .split(',')
          .filter(Boolean)
          .map((status) => ({ status })),
      ),
    }));
}

/**
 * Łowca: collections the scanned book belongs to by its metadata (an edition series or universe, or
 * a label, named like the collection or one of its universes) while no volume of them is this book
 * — a ready list that misses a title, a new release; only for a book that is no volume of any collection. The owner may add it as a volume in one click
 * (`adoptWork`). Books the owner marked as not belonging are left out. At most 3, the closest
 * first (the collection's own name before a shared universe). Read only.
 * @param {Repo} repository @param {string} workId
 */
export function collectorFitsOfWork(repository, workId) {
  // A book that already is a volume somewhere (linked, or its ISBN on a volume's list) has its place:
  // no second collection by a shared universe; nor a book the owner removed from the catalogue.
  if (
    repository.database
      .prepare(
        `SELECT 1 WHERE EXISTS (SELECT 1 FROM collector_volume_works WHERE work_id = ?1 AND match_by <> 'excluded')
            OR EXISTS (SELECT 1 FROM removed_works WHERE work_id = ?1)
            OR EXISTS (SELECT 1 FROM edition_identifiers i JOIN editions e ON e.id = i.edition_id
                        JOIN collector_volumes v ON 1 JOIN json_each(v.isbns_json) j ON j.value = i.normalized_value
                        WHERE e.work_id = ?1 AND i.scheme = 'isbn13')`,
      )
      .get(String(workId))
  )
    return [];
  const keys = new Set(
    repository.database
      .prepare(
        `SELECT es.normalized_name AS key FROM edition_series es JOIN editions e ON e.id = es.edition_id
          WHERE e.work_id = ?1
         UNION SELECT normalized_label FROM work_labels WHERE work_id = ?1`,
      )
      .all(String(workId))
      .map((/** @type {any} */ row) => String(row.key)),
  );
  if (!keys.size) return [];
  // How many catalogue books carry a key: the narrower the key, the closer the collection.
  const sizeOf = repository.database.prepare(
    `SELECT count(*) AS n FROM (
       SELECT e.work_id FROM edition_series es JOIN editions e ON e.id = es.edition_id WHERE es.normalized_name = ?1
       UNION SELECT work_id FROM work_labels WHERE normalized_label = ?1)`,
  );
  /** @type {Map<string, number>} */
  const sizes = new Map();
  const size = (/** @type {string} */ key) => {
    if (!sizes.has(key)) sizes.set(key, Number(/** @type {any} */ (sizeOf.get(key)).n));
    return /** @type {number} */ (sizes.get(key));
  };
  const fits = [];
  for (const series of /** @type {any[]} */ (
    repository.database
      .prepare(
        `SELECT s.id, s.name, s.universes_json FROM collector_series s
          WHERE NOT EXISTS (SELECT 1 FROM collector_ignored i WHERE i.series_id = s.id AND i.work_id = ?1)
            AND NOT EXISTS (SELECT 1 FROM collector_volume_works l JOIN collector_volumes v ON v.id = l.volume_id
                             WHERE v.series_id = s.id AND l.work_id = ?1)
          ORDER BY s.position, s.name`,
      )
      .all(String(workId))
  )) {
    const own = fold(String(series.name));
    const matched = [
      own,
      ...JSON.parse(String(series.universes_json)).map((/** @type {string} */ name) => fold(name)),
    ].filter((key) => keys.has(key));
    if (!matched.length) continue;
    fits.push({
      collectionId: String(series.id),
      collection: String(series.name),
      byName: keys.has(own),
      narrowest: Math.min(...matched.map(size)),
      number: nextNumber(repository, String(series.id)),
    });
  }
  // Named like the collection: those. Otherwise only the collection with the narrowest shared key
  // (ready lists share broad universes such as „Warhammer 40 000”).
  const named = fits.filter((fit) => fit.byName);
  const chosen = named.length ? named : fits.sort((x, y) => x.narrowest - y.narrowest).slice(0, 1);
  return chosen.slice(0, 3).map(({ narrowest, ...fit }) => fit);
}

/**
 * „Dodaj do kolekcji” from Łowca: the scanned book becomes the next volume of the collection (its
 * title, the edition's ISBN when it has one), linked by hand; with `status` the owner's copy too
 * („Biorę” = on its way, „Mam” = owned), with the shelf price and the edition.
 * @param {Repo} repository @param {string} seriesId
 * @param {{ workId?: unknown, editionId?: unknown, status?: unknown, pricePaid?: unknown }} input
 */
export function adoptWork(repository, seriesId, input = {}, { now = () => new Date() } = {}) {
  const series = needSeries(repository, seriesId);
  const database = repository.database;
  const workId = String(input.workId ?? '');
  const work = /** @type {any} */ (
    database.prepare('SELECT id, title FROM works WHERE id=?').get(workId)
  );
  if (!work) fail('WORK_NOT_FOUND', 404);
  if (database.prepare('SELECT 1 FROM removed_works WHERE work_id=?').get(workId))
    fail('WORK_REMOVED', 409);
  const editionId =
    input.editionId == null || input.editionId === '' ? null : String(input.editionId);
  if (
    editionId &&
    !database.prepare('SELECT 1 FROM editions WHERE id=? AND work_id=?').get(editionId, workId)
  )
    fail('EDITION_NOT_OF_WORK');
  const status = input.status === 'owned' || input.status === 'ordered' ? input.status : null;
  const copyInput = { status, editionId, pricePaid: input.pricePaid, source: 'Łowca' };
  // Every input checked before anything is written: a bad price never leaves an orphan volume.
  if (status) copyFields(repository, copyInput);
  const isbnRow = /** @type {any} */ (
    editionId
      ? database
          .prepare(
            "SELECT normalized_value AS v FROM edition_identifiers WHERE edition_id=? AND scheme='isbn13' LIMIT 1",
          )
          .get(editionId)
      : null
  );
  const isbn = isbnRow && /^97[89]\d{10}$/.test(String(isbnRow.v)) ? String(isbnRow.v) : null;
  // Already a volume of this collection (a second click, another tab), or a volume of it lists the
  // edition's ISBN: that volume, never a second one; it gets the copy only when it has none.
  const existing = /** @type {any} */ (
    database
      .prepare(
        `SELECT v.id, v.number FROM collector_volumes v
          WHERE v.series_id = ?1 AND (
            EXISTS (SELECT 1 FROM collector_volume_works l WHERE l.volume_id = v.id AND l.work_id = ?2 AND l.match_by <> 'excluded')
            OR (?3 IS NOT NULL AND EXISTS (SELECT 1 FROM json_each(v.isbns_json) j WHERE j.value = ?3)))
          ORDER BY v.number LIMIT 1`,
      )
      .get(series.id, workId, isbn)
  );
  let volumeId;
  let number;
  let added = false;
  if (existing) {
    volumeId = String(existing.id);
    number = Number(existing.number);
    if (
      !database
        .prepare(
          "SELECT 1 FROM collector_volume_works WHERE volume_id=? AND work_id=? AND match_by <> 'excluded'",
        )
        .get(volumeId, workId)
    )
      linkWork(repository, volumeId, { workId }, { now });
  } else {
    const volume = addVolume(
      repository,
      series.id,
      { title: String(work.title).slice(0, 300), ...(isbn ? { isbns: isbn } : {}) },
      { now },
    );
    linkWork(repository, volume.id, { workId }, { now });
    volumeId = volume.id;
    number = volume.number;
    added = true;
  }
  database
    .prepare('DELETE FROM collector_ignored WHERE series_id=? AND work_id=?')
    .run(series.id, workId);
  let copy = null;
  if (status && !database.prepare('SELECT 1 FROM collector_copies WHERE volume_id=?').get(volumeId))
    copy = addCopy(repository, volumeId, copyInput, { now });
  return { collectionId: series.id, volumeId, number, added, copy };
}

/** Łowca bez sieci: ISBN-13 work ids → their collection volumes, for the pack (hunter-pack.mjs). */
export function collectorWorkVolumes(/** @type {Repo} */ repository) {
  /** @type {Map<string, ReturnType<typeof collectorVolumesOfWork>>} */
  const map = new Map();
  const works = repository.database
    .prepare(
      "SELECT DISTINCT work_id AS id FROM collector_volume_works WHERE match_by <> 'excluded'",
    )
    .all()
    .map((/** @type {any} */ row) => String(row.id));
  for (const id of works) map.set(id, collectorVolumesOfWork(repository, id));
  return map;
}

/**
 * „Historia”: what the owner bought and when — the latest copies (newest first), copies and money
 * per month over the last 12 months, the sub-series and collections that are complete, the totals.
 * @param {Repo} repository
 */
export function collectorHistory(repository, { at = Date.now(), limit = 40 } = {}) {
  const database = repository.database;
  const rows = database
    .prepare(
      `SELECT c.id, c.status, c.price_paid AS pricePaid, c.acquired_on AS acquiredOn, c.source, c.condition,
              v.id AS volumeId, v.number, v.title, v.section, s.id AS collectionId, s.name AS collection
         FROM collector_copies c JOIN collector_volumes v ON v.id = c.volume_id JOIN collector_series s ON s.id = v.series_id
        ORDER BY coalesce(c.acquired_on, substr(c.created_at, 1, 10)) DESC, c.created_at DESC`,
    )
    .all()
    .map((/** @type {any} */ row) => ({
      id: String(row.id),
      status: String(row.status),
      pricePaid: row.pricePaid == null ? null : Number(row.pricePaid),
      acquiredOn: row.acquiredOn == null ? null : String(row.acquiredOn),
      source: row.source == null ? null : String(row.source),
      condition: row.condition == null ? null : String(row.condition),
      volumeId: String(row.volumeId),
      number: Number(row.number),
      title: String(row.title),
      section: row.section == null ? null : String(row.section),
      collectionId: String(row.collectionId),
      collection: String(row.collection),
    }));
  // The last 12 months, oldest first, also the empty ones.
  const now = new Date(at);
  /** @type {{ month: string, copies: number, spent: number }[]} */
  const months = [];
  for (let back = 11; back >= 0; back -= 1) {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1));
    months.push({ month: date.toISOString().slice(0, 7), copies: 0, spent: 0 });
  }
  for (const row of rows) {
    const month = months.find((item) => item.month === String(row.acquiredOn ?? '').slice(0, 7));
    if (!month) continue;
    month.copies += 1;
    month.spent += Number(row.pricePaid ?? 0);
  }
  // Complete sub-series and collections, from the details (state of every volume).
  /** @type {{ collection: string, section: string|null, volumes: number }[]} */
  const complete = [];
  let shelfValue = 0;
  /** @type {Map<string, string|null>} */
  const coverOf = new Map();
  /** @type {{ collectionId: string, collection: string, section: string|null, volumes: number, firstOn: string|null, lastOn: string|null }[]} */
  const readThroughList = [];
  /** @type {{ id: string, name: string, read: number, base: number, percent: number, streak: ReturnType<typeof readingSummary>['streak'] }[]} */
  const readingByCollection = [];
  for (const series of database
    .prepare('SELECT id FROM collector_series ORDER BY position, name')
    .all()) {
    const detail = collectionDetail(repository, String(/** @type {any} */ (series).id), {
      at,
      withUnassigned: false,
    });
    shelfValue += detail.totals.shelfValue;
    for (const volume of detail.volumes) coverOf.set(volume.id, volume.cover ?? null);
    readingByCollection.push({
      id: detail.id,
      name: detail.name,
      read: detail.reading.read,
      base: detail.reading.base,
      percent: detail.reading.percent,
      streak: detail.reading.streak,
    });
    // „Przeczytane od A do Z”: the whole collection, then its sub-series, each read to the end.
    if (detail.reading.through)
      readThroughList.push({
        collectionId: detail.id,
        collection: detail.name,
        section: null,
        ...detail.reading.through,
      });
    for (const item of detail.reading.sectionsThrough)
      readThroughList.push({ collectionId: detail.id, collection: detail.name, ...item });
    if (detail.totals.complete)
      complete.push({ collection: detail.name, section: null, volumes: detail.totals.volumes });
    for (const section of detail.sections ?? []) {
      const volumes = detail.volumes.filter(
        (volume) => volume.section === section && volume.state !== 'skipped',
      );
      if (volumes.length && volumes.every((volume) => volume.state === 'owned'))
        complete.push({ collection: detail.name, section, volumes: volumes.length });
    }
  }
  const priced = rows.filter((row) => row.pricePaid != null);
  const spent = priced.reduce((sum, row) => sum + Number(row.pricePaid), 0);
  return {
    recent: rows
      .slice(0, limit)
      .map((row) => ({ ...row, cover: coverOf.get(row.volumeId) ?? null })),
    months,
    complete,
    reading: {
      ...readingHistory(repository, { at }),
      collections: readingByCollection,
      streak: bestStreaks(readingByCollection),
      through: readThroughList,
    },
    totals: {
      copies: rows.length,
      owned: rows.filter((row) => row.status === 'owned').length,
      ordered: rows.filter((row) => row.status === 'ordered').length,
      spent,
      average: priced.length ? Math.round(spent / priced.length) : null,
      shelfValue,
    },
    valueTrend: shelfValueTrend(repository),
  };
}

/**
 * „Na kiermasz”: every missing volume of every collection, by collection and sub-series, with the
 * most the owner should pay (their own price, else the valuation) and the cheapest offer now. Read
 * only; the list to print or keep on the phone at a fair.
 * @param {Repo} repository
 */
export function collectorFairList(repository, { at = Date.now() } = {}) {
  const series = repository.database
    .prepare('SELECT id FROM collector_series ORDER BY position, name')
    .all();
  const collections = [];
  // One line per book on paper: a book that is a volume of two collections (overlapping ready
  // lists) stays in the first one with `also`; the later one drops it (its „brakuje” still counts it).
  /** @type {Map<string, any>} */
  const firstByWork = new Map();
  for (const row of series) {
    const detail = collectionDetail(repository, String(/** @type {any} */ (row).id), {
      at,
      withUnassigned: false,
    });
    const missing = detail.volumes.filter((volume) => volume.state === 'missing');
    const volumes = missing
      .filter((volume) => {
        const workIds = volume.works.map((/** @type {any} */ work) => String(work.workId));
        const first = workIds.map((id) => firstByWork.get(id)).find(Boolean);
        if (!first) return true;
        first.also.push(`${detail.name} t. ${volume.number}`);
        first.priority ||= volume.priority;
        first.rare ||= volume.pulse?.level === 'rare' || volume.pulse?.level === 'unseen';
        if (first.payUpTo == null && volume.maxPrice != null) {
          first.payUpTo = volume.maxPrice;
          first.payUpToFrom = 'own';
        }
        return false;
      })
      .map((volume) => ({
        also: /** @type {string[]} */ ([]),
        workIds: volume.works.map((/** @type {any} */ work) => String(work.workId)),
        id: volume.id,
        number: volume.number,
        title: volume.title,
        originalTitle: volume.originalTitle ?? null,
        section: volume.section ?? null,
        priority: volume.priority,
        payUpTo: volume.maxPrice ?? volume.worth ?? null,
        payUpToFrom: volume.maxPrice != null ? 'own' : volume.worth != null ? 'worth' : null,
        cheapest: volume.cheapest ? volume.cheapest.price : null,
        cover: volume.cover,
        rare: volume.pulse?.level === 'rare' || volume.pulse?.level === 'unseen',
      }));
    for (const volume of volumes)
      for (const workId of volume.workIds)
        if (!firstByWork.has(workId)) firstByWork.set(workId, volume);
    if (volumes.length)
      collections.push({
        id: detail.id,
        name: detail.name,
        volumes,
        missing: missing.length,
        total: detail.volumes.length,
      });
  }
  for (const collection of collections)
    for (const volume of collection.volumes) delete (/** @type {any} */ (volume).workIds);
  const all = collections.flatMap((item) => item.volumes);
  return {
    collections,
    summary: {
      missing: all.length,
      priority: all.filter((volume) => volume.priority).length,
      withPrice: all.filter((volume) => volume.payUpTo != null).length,
    },
  };
}
