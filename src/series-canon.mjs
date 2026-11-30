// @ts-check
// „Kanon serii” (2026-11-28, asked for by the owner): the master list of a series' volumes, kept per
// label (migration 154). The owner pastes it once („01. Wywyższenie Horusa (Horus Rising)”), the
// catalogue books are matched to volumes and get the volume number in the label, and the collection
// („Moje serie”) counts volumes, not books. A volume is matched to a book by an ISBN of the volume
// (any catalogue book), or, among the label's books and the books whose edition metadata names the
// series, by the original title or a Polish title (the main title, before a subtitle). Offers reach
// a volume only through their edition (ISBN evidence); a title only matches catalogue books to
// volumes, which is organisation, never an offer assignment.
import { clean, fail, labelKey } from './catalog-labels.mjs';
import { addToLabel, need, setLabelVolume } from './label-collections.mjs';
import { isbnKeys, normalizeISBN } from './isbn-normalization.mjs';
import { fold } from './title-proposals.mjs';
import { setCollectionStatus } from './collection.mjs';
import { CANON_PRESETS, presetsFor } from './series-canon-presets.mjs';

/** @typedef {{ database: import('node:sqlite').DatabaseSync, transaction?: (work: () => any) => any }} Repo */
/** @typedef {{ volume: number, title: string, aliases: string[], originalTitle: string|null, isbns: string[], section?: string|null }} Volume */

export const MAX_VOLUMES = 500;
const ISBN_TOKEN = /\b(?:97[89][-\s]?)?(?:\d[-\s]?){9}[\dXx]\b/g;
const ARTICLES = /^(the|a|an) /;

/**
 * One line of a pasted list: „01. Polski tytuł / inny przekład (Original title) 9788373196032”.
 * The number may be „1.”, „01)”, „1 -”, „Tom 1:”; without one the line takes the next number.
 * @param {string} line @param {number} next
 * @returns {Volume|null}
 */
export function parseCanonLine(line, next) {
  let text = clean(line);
  if (!text) return null;
  const isbns = [];
  text = text
    .replace(ISBN_TOKEN, (token) => {
      const isbn = normalizeISBN(token);
      if (isbn) isbns.push(isbn);
      return isbn ? ' ' : token;
    })
    .trim();
  let volume = next;
  const numbered = text.match(/^(?:tom|t\.|vol\.?|#)?\s*(\d{1,4})\s*[.)\-–—:]\s*(.*)$/i);
  if (numbered) {
    volume = Number(numbered[1]);
    text = numbered[2].trim();
  }
  let originalTitle = null;
  const original = text.match(/^(.*?)\s*\(([^()]+)\)\s*$/);
  if (original) {
    text = original[1].trim();
    originalTitle = clean(original[2]) || null;
  }
  const [title, ...aliases] = text
    .split(/\s+\/\s+/)
    .map((part) => clean(part))
    .filter(Boolean);
  if (!title || !fold(title) || volume < 1 || volume > 10000) return null;
  return {
    volume,
    title: title.slice(0, 300),
    aliases: aliases.map((alias) => alias.slice(0, 300)),
    originalTitle: originalTitle ? originalTitle.slice(0, 300) : null,
    isbns: [...new Set(isbns)],
  };
}

/** A heading as a section name: „### Gotrek i Felix”, „## II. WARHAMMER AGE OF SIGMAR”. Pure. */
export function sectionName(line) {
  let text = clean(String(line).replace(/^#+/, '')).replace(/^[IVXLC]+\.\s+/, '');
  if (text && text === text.toUpperCase() && /\p{L}/u.test(text))
    text = text
      .toLowerCase()
      .replace(/(^|\s)(\p{L})/gu, (_, space, letter) => space + letter.toUpperCase());
  return text.slice(0, 120);
}

/**
 * A pasted list: one volume per line; repeated numbers keep the first line. Headings („## …”,
 * „### …”) start a section for the volumes under them; a single „# …” title and „---” rules are
 * skipped. Pure.
 * @param {string} text
 */
export function parseCanon(text) {
  /** @type {Volume[]} */
  const volumes = [];
  /** @type {string[]} */
  const skipped = [];
  let next = 1;
  /** @type {string|null} */
  let section = null;
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const trimmed = clean(line);
    if (!trimmed || /^[-–—*_=]{3,}$/.test(trimmed) || /^#(?!#)/.test(trimmed)) continue;
    if (/^##/.test(trimmed)) {
      section = sectionName(trimmed) || null;
      continue;
    }
    const parsed = parseCanonLine(line, next);
    if (!parsed || volumes.some((item) => item.volume === parsed.volume)) {
      skipped.push(trimmed.slice(0, 120));
      continue;
    }
    volumes.push({ ...parsed, section });
    next = parsed.volume + 1;
  }
  volumes.sort((a, b) => a.volume - b.volume);
  return { volumes, skipped };
}

/**
 * The volumes of a label's canon, by number; [] when it has none.
 * @param {Repo} repository @param {string} label
 * @returns {Volume[]}
 */
export function getCanon(repository, label) {
  return repository.database
    .prepare(
      `SELECT volume, title, aliases_json AS aliases, original_title AS originalTitle, isbns_json AS isbns, section
         FROM series_volumes WHERE normalized_label=? ORDER BY volume`,
    )
    .all(labelKey(label))
    .map((row) => ({
      volume: Number(row.volume),
      title: String(row.title),
      aliases: JSON.parse(String(row.aliases)),
      originalTitle: row.originalTitle == null ? null : String(row.originalTitle),
      isbns: JSON.parse(String(row.isbns)),
      section: row.section == null ? null : String(row.section),
    }));
}

/**
 * Replaces a label's canon with a pasted list (an empty list removes it).
 * @param {Repo} repository @param {string} name @param {{ text?: unknown }} input
 */
export function saveCanon(repository, name, input = {}, { now = () => new Date() } = {}) {
  const found = need(repository.database, name);
  if (typeof input.text !== 'string') fail('INVALID_CANON');
  const text = String(input.text);
  const { volumes, skipped } = parseCanon(text);
  if (volumes.length > MAX_VOLUMES) fail('TOO_MANY_VOLUMES');
  if (!volumes.length && clean(text)) fail('CANON_NOT_READ');
  const at = now().toISOString();
  const database = repository.database;
  const insert = database.prepare(
    `INSERT INTO series_volumes(normalized_label, volume, title, aliases_json, original_title, isbns_json, section, updated_at)
     VALUES (?,?,?,?,?,?,?,?)`,
  );
  const write = () => {
    database.prepare('DELETE FROM series_volumes WHERE normalized_label=?').run(found.key);
    for (const item of volumes)
      insert.run(
        found.key,
        item.volume,
        item.title,
        JSON.stringify(item.aliases),
        item.originalTitle,
        JSON.stringify(item.isbns),
        item.section ?? null,
        at,
      );
  };
  if (typeof repository.transaction === 'function') repository.transaction(write);
  else write();
  return { label: found.label, volumes: getCanon(repository, found.label), skipped };
}

/** A title as compared: folded, without a subtitle, a leading article or the series name. Pure. */
export function titleKey(value, seriesKey = '') {
  // „Herezja Horusa: Corax” — a leading segment that is only the series name is skipped.
  const segments = String(value ?? '')
    .split(/\s*:\s+|\.\s/)
    .map((part) => fold(part).replace(ARTICLES, '').trim())
    .filter(Boolean);
  let text = (seriesKey ? segments.find((part) => part !== seriesKey) : segments[0]) ?? '';
  if (seriesKey && text.startsWith(seriesKey + ' ')) text = text.slice(seriesKey.length + 1);
  return text.trim();
}

/**
 * A Polish work title matches a canon title: the same, the canon title followed by more words, or
 * (for a title of two words or more) the canon title as whole words inside it („David Guymer Miasto
 * potępionych”, „Warhammer Zabójca Elfów Przygody Gotreka”).
 */
export function polishMatch(/** @type {string} */ workKey, /** @type {string} */ canonKey) {
  if (!canonKey) return false;
  if (workKey === canonKey || workKey.startsWith(canonKey + ' ')) return true;
  return canonKey.includes(' ') && ` ${workKey} `.includes(` ${canonKey} `);
}

const STRENGTH = { manual: 4, isbn: 3, original: 2, title: 1 };
const MANUAL_KEY = 'canon_manual';

/**
 * The owner's own assignments of label books to volumes: work id → volume number, 0 = „Inne” (not
 * a volume of the list). They win over every automatic match and are never changed by one.
 * One app_preferences row for all labels: { [labelKey]: { [workId]: volume } }.
 * @param {Repo} repository @param {string} label
 * @returns {Map<string, number>}
 */
export function manualAssignments(repository, label) {
  const row = repository.database
    .prepare('SELECT value_json FROM app_preferences WHERE key=?')
    .get(MANUAL_KEY);
  try {
    const all = JSON.parse(String(row?.value_json ?? '{}'));
    const own = all && typeof all === 'object' ? all[labelKey(label)] : null;
    return new Map(
      Object.entries(own && typeof own === 'object' ? own : {}).map(([id, volume]) => [
        id,
        Number(volume),
      ]),
    );
  } catch {
    return new Map();
  }
}

/**
 * How well a book's Polish title matches one volume's titles; 0 = not at all. A segment of the
 * title that is exactly a volume title beats a looser match, and a later segment beats an earlier
 * one („Mroczne Imperium: Boska Śnieć” is „Boska Śnieć”, the second book of „Mroczne Imperium”).
 * The book's title equal to the volume's original title counts too („Honour Guard”). A book of the
 * wider universe matches only exactly or with a title of two words or more inside it. Pure.
 * @param {{ key: string, full: string, segments: string[], near: boolean }} work
 * @param {string[]} polish @param {string} original
 */
export function titleRank(work, polish, original) {
  let rank = 0;
  for (const key of polish) {
    if (!key) continue;
    const segment = work.segments.lastIndexOf(key);
    if (segment >= 0) rank = Math.max(rank, 10 + segment);
    else if (key.includes(' ') && ` ${work.full} `.includes(` ${key} `)) rank = Math.max(rank, 2);
    else if (work.near && polishMatch(work.key, key)) rank = Math.max(rank, 1);
  }
  if (original && (work.key === original || work.full === original)) rank = Math.max(rank, 10);
  return rank;
}
/** A series or universe name shared by this many label books widens the books matched by title. */
const UNIVERSE_MIN = 3;

/**
 * What matching would do now: per volume the books it finds (by ISBN, original title or Polish
 * title), whether each is in the label and its current volume number there; the label's books no
 * volume matches; and the volumes with no book in the catalogue. A book found for two volumes goes
 * to the stronger match (then the lower number). Read only.
 * @param {Repo} repository @param {string} name
 */
export function canonProposal(repository, name) {
  const database = repository.database;
  const found = need(database, name);
  const canon = getCanon(repository, found.label);
  /** @type {Map<string, { volume: number|null }>} */
  const inLabel = new Map(
    database
      .prepare('SELECT work_id AS id, volume FROM work_labels WHERE normalized_label=?')
      .all(found.key)
      .map((row) => [String(row.id), { volume: row.volume == null ? null : Number(row.volume) }]),
  );
  // Books that may be matched by title: the label's and those whose edition metadata names the series.
  // The series or universe names (edition metadata) that at least UNIVERSE_MIN books of the label
  // share: their other books may be volumes too („Imperium : księga druga Trylogii Sigmara” in the
  // Warhammer universe, outside the label). Those are matched more strictly (see below).
  const universes = database
    .prepare(
      `SELECT es.normalized_name AS name FROM work_labels wl
         JOIN editions e ON e.work_id = wl.work_id JOIN edition_series es ON es.edition_id = e.id
        WHERE wl.normalized_label = ? GROUP BY es.normalized_name
       HAVING count(DISTINCT wl.work_id) >= ?`,
    )
    .all(found.key, UNIVERSE_MIN)
    .map((row) => String(row.name));
  const pool = database
    .prepare(
      `SELECT w.id, w.title,
              (SELECT group_concat(DISTINCT e.original_title) FROM editions e
                WHERE e.work_id = w.id AND e.original_title IS NOT NULL AND e.is_unknown = 0) AS originals,
              (w.id IN (SELECT work_id FROM work_labels WHERE normalized_label = ?1)
               OR w.id IN (SELECT e.work_id FROM edition_series es JOIN editions e ON e.id = es.edition_id
                            WHERE es.normalized_name = ?1)) AS near
         FROM works w
        WHERE (w.id IN (SELECT work_id FROM work_labels WHERE normalized_label = ?1)
               OR w.id IN (SELECT e.work_id FROM edition_series es JOIN editions e ON e.id = es.edition_id
                            WHERE es.normalized_name = ?1 OR es.normalized_name IN (SELECT value FROM json_each(?2))))
          AND NOT EXISTS (SELECT 1 FROM removed_works r WHERE r.work_id = w.id)`,
    )
    .all(found.key, JSON.stringify(universes))
    .map((row) => ({
      id: String(row.id),
      title: String(row.title),
      near: Boolean(row.near),
      full: fold(row.title),
      segments: String(row.title)
        .split(/\s*:\s+|\.\s|\s[-–—]\s/)
        .map((part) => fold(part).replace(ARTICLES, '').trim())
        .filter(Boolean),
      key: titleKey(row.title, found.key),
      originals: String(row.originals ?? '')
        .split(',')
        .map((title) => titleKey(title))
        .filter(Boolean),
    }));
  const byIsbn = database.prepare(
    `SELECT DISTINCT w.id, w.title FROM edition_identifiers i JOIN editions e ON e.id = i.edition_id
       JOIN works w ON w.id = e.work_id
      WHERE i.normalized_value IN (SELECT value FROM json_each(?)) AND e.is_unknown = 0
        AND NOT EXISTS (SELECT 1 FROM removed_works r WHERE r.work_id = w.id)`,
  );
  /** @type {Map<string, { volume: number, by: 'manual'|'isbn'|'original'|'title', title: string }>} */
  const best = new Map();
  const manual = manualAssignments(repository, found.label);
  const offer = (
    /** @type {string} */ id,
    /** @type {string} */ title,
    /** @type {number} */ volume,
    /** @type {'manual'|'isbn'|'original'|'title'} */ by,
  ) => {
    // The owner's own assignment (or „Inne”) is never replaced by a match.
    if (manual.has(id) && by !== 'manual') return;
    const current = best.get(id);
    if (
      !current ||
      STRENGTH[by] > STRENGTH[current.by] ||
      (STRENGTH[by] === STRENGTH[current.by] && volume < current.volume)
    )
      best.set(id, { volume, by, title });
  };
  // An original title two volumes share („City of the Damned” for two Polish books) decides nothing.
  /** @type {Map<string, number>} */
  const originalCount = new Map();
  for (const item of canon) {
    const key = item.originalTitle ? titleKey(item.originalTitle) : '';
    if (key) originalCount.set(key, (originalCount.get(key) ?? 0) + 1);
  }
  /** @type {Map<string, { volume: number, rank: number }>} the best title match of each book */
  const byTitle = new Map();
  for (const item of canon) {
    if (item.isbns.length)
      for (const row of byIsbn.all(JSON.stringify(item.isbns.flatMap((isbn) => isbnKeys(isbn)))))
        offer(String(row.id), String(row.title), item.volume, 'isbn');
    const originalKey = item.originalTitle ? titleKey(item.originalTitle) : '';
    const original = originalKey && originalCount.get(originalKey) === 1 ? originalKey : '';
    const polish = [item.title, ...item.aliases].map((title) => titleKey(title, found.key));
    for (const work of pool) {
      if (original && work.originals.includes(original)) {
        offer(work.id, work.title, item.volume, 'original');
        continue;
      }
      const rank = titleRank(work, polish, original);
      const current = byTitle.get(work.id);
      if (rank > 0 && (!current || rank > current.rank))
        byTitle.set(work.id, { volume: item.volume, rank });
    }
  }
  const titleOf = new Map(pool.map((work) => [work.id, work.title]));
  for (const [id, match] of byTitle) offer(id, titleOf.get(id) ?? id, match.volume, 'title');
  const numbers = new Set(canon.map((item) => item.volume));
  for (const [id, volume] of manual)
    if (inLabel.has(id) && numbers.has(volume)) offer(id, titleOf.get(id) ?? id, volume, 'manual');
  const volumes = canon.map((item) => ({
    ...item,
    works: [...best]
      .filter(([, match]) => match.volume === item.volume)
      .map(([workId, match]) => ({
        workId,
        title: match.title,
        by: match.by,
        inLabel: inLabel.has(workId),
        currentVolume: inLabel.get(workId)?.volume ?? null,
      })),
  }));
  const titles = new Map(pool.map((work) => [work.id, work.title]));
  return {
    label: found.label,
    volumes,
    // The label's books no volume matched („Inne”): the owner assigns them by hand.
    unmatched: [...inLabel.keys()]
      .filter((id) => !best.has(id))
      .map((workId) => ({
        workId,
        title: titles.get(workId) ?? workId,
        volume: inLabel.get(workId)?.volume ?? null,
        manual: manual.has(workId),
      })),
    changes:
      volumes
        .flatMap((item) => item.works)
        .filter((work) => !work.inLabel || work.currentVolume !== best.get(work.workId)?.volume)
        .length +
      // A book in „Inne” that still carries an old number would show under a wrong volume.
      [...inLabel].filter(([id, value]) => !best.has(id) && value.volume != null).length,
  };
}

/**
 * Applies the proposal: every matched book goes to the label (if it was not there) with its
 * volume number, apart from the ones the owner unticked (skip). Books no volume matches lose their
 * old number and stay in „Inne”. Returns what changed.
 * @param {Repo} repository @param {string} name
 */
export function applyCanon(
  repository,
  name,
  { now = () => new Date(), skip = /** @type {string[]} */ ([]) } = {},
) {
  const proposal = canonProposal(repository, name);
  const skipped = new Set(skip.map(String));
  let added = 0;
  let renumbered = 0;
  let cleared = 0;
  const run = () => {
    // Books no volume matched go to „Inne”: an old number would put them under a wrong volume.
    for (const work of proposal.unmatched)
      if (work.volume != null && !skipped.has(work.workId)) {
        setLabelVolume(/** @type {any} */ (repository), proposal.label, work.workId, {
          volume: null,
        });
        cleared += 1;
      }
    for (const item of proposal.volumes)
      for (const work of item.works) {
        if (skipped.has(work.workId)) continue;
        if (!work.inLabel) {
          added += addToLabel(
            /** @type {any} */ (repository),
            proposal.label,
            { workIds: [work.workId], volume: item.volume },
            { now },
          ).added;
        } else if (work.currentVolume !== item.volume) {
          setLabelVolume(/** @type {any} */ (repository), proposal.label, work.workId, {
            volume: item.volume,
          });
          renumbered += 1;
        }
      }
  };
  // A volume the owner marked before it had a book: the status goes to its books now.
  const carry = () => {
    const own = volumeStatuses(repository, proposal.label);
    const key = labelKey(proposal.label);
    for (const [volume, mark] of own) {
      const workIds = repository.database
        .prepare('SELECT work_id AS id FROM work_labels WHERE normalized_label=? AND volume=?')
        .all(key, volume)
        .map((row) => String(row.id));
      if (!workIds.length) continue;
      setCollectionStatus(
        /** @type {any} */ (repository),
        {
          workIds,
          status: mark.status,
          onlyMissing: true,
          ...(mark.note ? { note: mark.note } : {}),
        },
        { now },
      );
      repository.database
        .prepare('DELETE FROM series_volume_status WHERE normalized_label=? AND volume=?')
        .run(key, volume);
    }
  };
  const all = () => {
    run();
    carry();
  };
  if (typeof repository.transaction === 'function') repository.transaction(all);
  else all();
  return { label: proposal.label, added, renumbered, cleared };
}

/**
 * Status of the canon volumes that have no catalogue book (migration 155), by volume number.
 * @param {Repo} repository @param {string} label
 * @returns {Map<number, { status: string, note: string|null }>}
 */
export function volumeStatuses(repository, label) {
  return new Map(
    repository.database
      .prepare('SELECT volume, status, note FROM series_volume_status WHERE normalized_label=?')
      .all(labelKey(label))
      .map((row) => [
        Number(row.volume),
        { status: String(row.status), note: row.note == null ? null : String(row.note) },
      ]),
  );
}

const STATUS_ORDER = ['owned', 'ordered', 'skipped'];

/**
 * The collection of one series by its canon: per volume its catalogue books (label books with that
 * volume number), the status (a book on the shelf makes the volume owned, then on its way; skipped
 * only when every book is; a volume without books has its own status), the cheapest offer of any of
 * its books and whether one is wanted most. Label books with no canon number are „outside”. Pure.
 * @param {Volume[]} canon
 * @param {any[]} books label-market books with status, note, priority
 * @param {Map<number, { status: string, note: string|null }>} own volume statuses
 * @param {Map<string, number>} [assignment] work id → volume (volumeAssignment); without it the
 *   book's number in the label decides
 */
export function canonVolumes(canon, books, own = new Map(), assignment = undefined) {
  const numbers = new Set(canon.map((item) => item.volume));
  const volumeOf = (/** @type {any} */ book) =>
    assignment ? assignment.get(String(book.workId)) : book.volume;
  const volumes = canon.map((item) => {
    const works = books.filter((book) => volumeOf(book) === item.volume);
    let status = null;
    let note = null;
    if (works.length) {
      const statuses = works.map((book) => book.status);
      status =
        statuses.find((value) => value === 'owned') ??
        statuses.find((value) => value === 'ordered') ??
        (statuses.every((value) => value === 'skipped') ? 'skipped' : null);
      note = works.find((book) => book.note)?.note ?? null;
    } else {
      status = own.get(item.volume)?.status ?? null;
      note = own.get(item.volume)?.note ?? null;
    }
    const offers = works.filter((book) => book.cheapest);
    const cheapest = offers.length
      ? offers.reduce((best, book) => (book.cheapest.price < best.cheapest.price ? book : best))
          .cheapest
      : null;
    return {
      volume: item.volume,
      section: item.section ?? null,
      title: item.title,
      aliases: item.aliases,
      originalTitle: item.originalTitle,
      works: works.map((book) => ({ workId: book.workId, title: book.title, status: book.status })),
      status: STATUS_ORDER.includes(String(status)) ? status : null,
      note,
      cheapest,
      liveOffers: works.reduce((sum, book) => sum + Number(book.liveOffers ?? 0), 0),
      target: works.find((book) => book.target)?.target ?? null,
      priority: works.some((book) => book.priority),
    };
  });
  return {
    volumes,
    outside: books.filter((book) => !numbers.has(/** @type {number} */ (volumeOf(book)))),
  };
}

/**
 * Sets what the owner has of a canon volume: on its catalogue books when it has some
 * (collection.mjs), else on the volume itself. null makes it missing again.
 * @param {Repo} repository
 * @param {{ label?: unknown, volume?: unknown, status?: unknown, note?: unknown }} input
 */
export function setVolumeStatus(repository, input = {}, { now = () => new Date() } = {}) {
  const found = need(repository.database, clean(input.label));
  const volume = Number(input.volume);
  if (!getCanon(repository, found.label).some((item) => item.volume === volume))
    fail('VOLUME_NOT_FOUND', 404);
  const status = input.status ?? null;
  if (status !== null && !STATUS_ORDER.includes(/** @type {any} */ (status)))
    fail('INVALID_COLLECTION_STATUS');
  if (input.note !== undefined && typeof input.note !== 'string') fail('INVALID_COLLECTION');
  const workIds = [...volumeAssignment(repository, found.label)]
    .filter(([, number]) => number === volume)
    .map(([id]) => id);
  if (workIds.length) {
    setCollectionStatus(
      /** @type {any} */ (repository),
      { workIds, status, ...(input.note === undefined ? {} : { note: input.note }) },
      { now },
    );
    return { label: found.label, volume, status, works: workIds.length };
  }
  const database = repository.database;
  if (status === null)
    database
      .prepare('DELETE FROM series_volume_status WHERE normalized_label=? AND volume=?')
      .run(found.key, volume);
  else {
    const before = volumeStatuses(repository, found.label).get(volume);
    const note =
      typeof input.note === 'string'
        ? input.note.trim().slice(0, 200) || null
        : (before?.note ?? null);
    database
      .prepare(
        `INSERT INTO series_volume_status(normalized_label, volume, status, note, updated_at) VALUES (?,?,?,?,?)
         ON CONFLICT(normalized_label, volume) DO UPDATE SET status=excluded.status, note=excluded.note, updated_at=excluded.updated_at`,
      )
      .run(found.key, volume, String(status), note, now().toISOString());
  }
  return { label: found.label, volume, status, works: 0 };
}

/**
 * Sniper phrases of the canon volumes that have no catalogue book and are not collected: the title
 * the sellers write, with the series name when it is one word („Legion Herezja Horusa”), so a
 * newest scan brings their offers in (identified by ISBN as any offer). Pure.
 * @param {string} label @param {Volume[]} canon
 * @param {Set<number>} withBooks volumes that have catalogue books
 * @param {Map<number, any>} own volume statuses
 */
export function missingVolumePhrases(label, canon, withBooks, own) {
  return canon
    .filter((item) => !withBooks.has(item.volume) && !own.has(item.volume))
    .map((item) => {
      const title = item.title.replace(/^[.…\s]+/, '');
      return fold(title).split(' ').length >= 2 ? title : `${title} ${label}`;
    });
}

/** A canon as the text the owner edits (the same shape parseCanon reads). Pure. */
export function canonText(/** @type {Volume[]} */ canon) {
  /** @type {string|null|undefined} */
  let section;
  return canon
    .map((item) => {
      const heading = item.section && item.section !== section ? `### ${item.section}\n` : '';
      section = item.section ?? section;
      const titles = [item.title, ...item.aliases].join(' / ');
      const original = item.originalTitle ? ` (${item.originalTitle})` : '';
      const isbns = item.isbns.length ? ` ${item.isbns.join(' ')}` : '';
      return `${heading}${String(item.volume).padStart(2, '0')}. ${titles}${original}${isbns}`;
    })
    .join('\n');
}

/**
 * The canon editor of a label: the saved list as text, a ready list for this series when there is
 * no saved one, and what matching would do now.
 * @param {Repo} repository @param {string} name
 */
export function canonEditor(repository, name) {
  const found = need(repository.database, clean(name));
  const canon = getCanon(repository, found.label);
  const preset = canon.length ? null : (CANON_PRESETS[found.key] ?? null);
  return {
    label: found.label,
    text: canonText(canon),
    volumes: canon.length,
    preset: preset
      ? {
          name: preset.name,
          source: preset.source,
          text: preset.text,
          volumes: parseCanon(preset.text).volumes.length,
        }
      : null,
    // Every ready list, the ones for this label first: any can be loaded into any label.
    presets: presetsFor(found.key).map((item) => ({
      id: item.id,
      name: item.name,
      source: item.source,
      text: item.text,
      volumes: parseCanon(item.text).volumes.length,
      suggested: item.suggested,
    })),
    proposal: canon.length ? canonProposal(repository, found.label) : null,
  };
}

/**
 * The owner assigns a label book to a volume of the list by hand, or to „Inne” (volume null): kept
 * as a manual assignment that matching never changes, and written as the book's number in the label.
 * @param {Repo} repository
 * @param {{ label?: unknown, workId?: unknown, volume?: unknown }} input
 */
export function assignVolume(repository, input = {}, { now = () => new Date() } = {}) {
  const found = need(repository.database, clean(input.label));
  const workId = String(input.workId ?? '');
  const volume = input.volume == null || input.volume === '' ? null : Number(input.volume);
  if (volume !== null && !getCanon(repository, found.label).some((item) => item.volume === volume))
    fail('VOLUME_NOT_FOUND', 404);
  setLabelVolume(/** @type {any} */ (repository), found.label, workId, { volume });
  const row = repository.database
    .prepare('SELECT value_json FROM app_preferences WHERE key=?')
    .get(MANUAL_KEY);
  /** @type {Record<string, Record<string, number>>} */
  let all = {};
  try {
    all = JSON.parse(String(row?.value_json ?? '{}')) || {};
  } catch {}
  all[found.key] = { ...(all[found.key] ?? {}), [workId]: volume ?? 0 };
  repository.database
    .prepare(
      'INSERT INTO app_preferences(key,value_json,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,updated_at=excluded.updated_at',
    )
    .run(MANUAL_KEY, JSON.stringify(all), now().toISOString());
  return { label: found.label, workId, volume };
}

/**
 * Which volume each label book is shown under: the owner's assignment, else the match; books with
 * neither are „Inne”. Read only.
 * @param {Repo} repository @param {string} label
 * @returns {Map<string, number>}
 */
export function volumeAssignment(repository, label) {
  const proposal = canonProposal(repository, label);
  return new Map(
    proposal.volumes.flatMap((item) =>
      item.works.filter((work) => work.inLabel).map((work) => [work.workId, item.volume]),
    ),
  );
}
