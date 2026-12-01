// @ts-check
// Read-only „Kolekcja” context for the browser extension (Vinted Enhanced): what the owner's
// collections say about the book of a listing — missing, owned, on its way, „Kupuję do”, a better
// copy. The book comes from the offer's active match or from an ISBN with a valid checksum; a title
// alone is only a labelled suggestion. Never writes. A book that is a volume of two collections is
// one book: the headline state counts it once, the list names each collection.
import { collectorFitsOfWork, volumeState } from './collector.mjs';
import { upgradeWishes, CONDITION_RANK } from './collector-upgrade.mjs';
import { identifyListing } from './extension-identification.mjs';
import { isPolishLanguage } from './price-targets.mjs';

/** @typedef {{ database: import('node:sqlite').DatabaseSync, transaction: (work: () => any) => any }} Repo */
/** @typedef {'missing'|'owned'|'ordered'|'skipped'|'partial'} State */

export const MAX_CONTEXT_VOLUMES = 5;

/** @param {unknown} value @returns {number} */
const rank = (value) => CONDITION_RANK[/** @type {keyof typeof CONDITION_RANK} */ (value)] ?? -1;

/**
 * Collection volumes of the given catalogue books (manual exclusions left out), with their copies.
 * @param {Repo} repository @param {string[]} workIds
 */
export function volumesOfWorks(repository, workIds) {
  if (!workIds.length) return [];
  const { database } = repository;
  const rows = /** @type {any[]} */ (
    database
      .prepare(
        `SELECT DISTINCT v.id, v.number, v.title, v.skipped, v.max_price AS maxPrice, s.id AS seriesId, s.name,
                s.position
           FROM collector_volume_works l JOIN collector_volumes v ON v.id = l.volume_id
           JOIN collector_series s ON s.id = v.series_id
          WHERE l.work_id IN (SELECT value FROM json_each(?)) AND l.match_by <> 'excluded'
          ORDER BY s.position, s.name, v.number`,
      )
      .all(JSON.stringify(workIds))
  );
  if (!rows.length) return [];
  /** @type {Map<string, { status: string, condition: string|null }[]>} */
  const copies = new Map();
  for (const copy of /** @type {any[]} */ (
    database
      .prepare(
        'SELECT volume_id AS volumeId, status, condition FROM collector_copies WHERE volume_id IN (SELECT value FROM json_each(?))',
      )
      .all(JSON.stringify(rows.map((row) => String(row.id))))
  )) {
    const list = copies.get(String(copy.volumeId)) ?? [];
    list.push({ status: String(copy.status), condition: copy.condition ?? null });
    copies.set(String(copy.volumeId), list);
  }
  return rows.map((row) => {
    const own = copies.get(String(row.id)) ?? [];
    const owned = own.filter((copy) => copy.status === 'owned');
    const best = owned
      .map((copy) => copy.condition)
      .filter(Boolean)
      .sort((a, b) => rank(b) - rank(a))[0];
    return {
      volumeId: String(row.id),
      collectionId: String(row.seriesId),
      collection: String(row.name),
      number: Number(row.number),
      title: String(row.title),
      state: /** @type {State} */ (volumeState(row, own)),
      maxPrice: row.maxPrice == null ? null : Number(row.maxPrice),
      ownedCopies: owned.length,
      ownCondition: best ?? null,
    };
  });
}

/**
 * One state for a book that may be a volume of several collections (counted once): owned wins,
 * then on its way, then missing. An omnibus (one book filling several volumes of the same
 * collection, some owned and some not) is „partial”, never „owned”.
 * @param {{ state: State, collectionId?: string }[]} volumes @returns {State|null}
 */
export function bookState(volumes) {
  /** @type {Map<string, Set<string>>} */
  const byCollection = new Map();
  for (const volume of volumes) {
    const set = byCollection.get(String(volume.collectionId ?? '')) ?? new Set();
    set.add(volume.state);
    byCollection.set(String(volume.collectionId ?? ''), set);
  }
  if ([...byCollection.values()].some((set) => set.has('owned') && set.has('missing')))
    return 'partial';
  for (const state of /** @type {State[]} */ (['owned', 'ordered', 'missing', 'skipped']))
    if (volumes.some((volume) => volume.state === state)) return state;
  return null;
}

/**
 * work id → its volumes, from the rows of `volumesOfWorks`.
 * @param {Repo} repository @param {{ volumeId: string }[]} volumes
 */
function workVolumes(repository, volumes) {
  const byVolume = new Map(volumes.map((volume) => [volume.volumeId, volume]));
  /** @type {Map<string, ReturnType<typeof volumesOfWorks>>} */
  const map = new Map();
  for (const link of /** @type {any[]} */ (
    repository.database
      .prepare(
        "SELECT work_id AS workId, volume_id AS volumeId FROM collector_volume_works WHERE match_by <> 'excluded' AND volume_id IN (SELECT value FROM json_each(?))",
      )
      .all(JSON.stringify([...byVolume.keys()]))
  )) {
    const volume = /** @type {any} */ (byVolume.get(String(link.volumeId)));
    if (!volume) continue;
    const list = map.get(String(link.workId)) ?? [];
    list.push(volume);
    map.set(String(link.workId), list);
  }
  return map;
}

/**
 * Card badges: offer id → the book's collection state, only for offers with an active match to an
 * edition (certain), never for sets. One batch, no per-card query.
 * @param {Repo} repository @param {string[]} offerIds
 * @returns {Map<string, State>}
 */
export function collectionStates(repository, offerIds) {
  return new Map([...collectionCards(repository, offerIds)].map(([id, card]) => [id, card.state]));
}

/**
 * Like `collectionStates`, plus „Kupuję do” (grosze): for a missing book the highest limit among
 * its missing volumes, null when none has one. Only a missing book carries a limit.
 * @param {Repo} repository @param {string[]} offerIds
 * @returns {Map<string, { state: State, maxPrice: number|null }>}
 */
export function collectionCards(repository, offerIds) {
  /** @type {Map<string, { state: State, maxPrice: number|null }>} */
  const result = new Map();
  for (const [offerId, list] of offerVolumes(repository, offerIds)) {
    const state = bookState(list);
    if (!state) continue;
    const limits = list
      .filter((volume) => volume.state === 'missing' && volume.maxPrice != null)
      .map((volume) => Number(volume.maxPrice));
    result.set(offerId, {
      state,
      maxPrice: state === 'missing' && limits.length ? Math.max(...limits) : null,
    });
  }
  return result;
}

/**
 * offer id → the collection volumes its book fills (full rows of `volumesOfWorks`), only for offers
 * with an active match to a Polish (or language-less) edition and never for sets. One batch.
 * @param {Repo} repository @param {string[]} offerIds
 * @returns {Map<string, ReturnType<typeof volumesOfWorks>>}
 */
export function offerVolumes(repository, offerIds) {
  /** @type {Map<string, ReturnType<typeof volumesOfWorks>>} */
  const perOffer = new Map();
  if (!offerIds.length) return perOffer;
  const rows = /** @type {any[]} */ (
    repository.database
      .prepare(
        `SELECT DISTINCT m.offer_id AS offerId, e.work_id AS workId, e.language
           FROM offer_matches m JOIN editions e ON e.id = m.edition_id
          WHERE m.status = 'active' AND e.is_unknown = 0
            AND m.offer_id IN (SELECT value FROM json_each(?))
            AND NOT EXISTS (SELECT 1 FROM offer_sets s WHERE s.offer_id = m.offer_id AND s.dismissed_at IS NULL)`,
      )
      .all(JSON.stringify(offerIds))
  );
  // Only Polish editions (or ones with no language stated) fill a volume, as in collector-alarm.mjs.
  const polish = rows.filter((row) =>
    isPolishLanguage(row.language == null ? '' : String(row.language)),
  );
  const volumes = volumesOfWorks(repository, [...new Set(polish.map((row) => String(row.workId)))]);
  if (!volumes.length) return perOffer;
  const byWork = workVolumes(repository, volumes);
  for (const row of polish) {
    const list = perOffer.get(String(row.offerId)) ?? [];
    list.push(...(byWork.get(String(row.workId)) ?? []));
    perOffer.set(String(row.offerId), list);
  }
  return perOffer;
}

/**
 * The one catalogue book a listing CERTAINLY is (the offer's active match, else an ISBN with a valid
 * checksum; never a title), as a Polish (or language-less) edition and never in a set. Null when
 * unsure, when the listing matches several books or has only foreign editions.
 * @param {Repo} repository @param {{ id: string, title: string, isbnText: string }} input
 * @returns {{ workId: string, editionId: string }|null}
 */
export function certainBook(repository, input, at = Date.now()) {
  const { database } = repository;
  const offerId = 'Vinted:' + input.id;
  if (
    database
      .prepare('SELECT 1 FROM offer_sets WHERE offer_id = ? AND dismissed_at IS NULL')
      .get(offerId)
  )
    return null;
  const rows = /** @type {any[]} */ (
    database
      .prepare(
        `SELECT DISTINCT e.id AS editionId, e.work_id AS workId, e.language FROM offer_matches m
           JOIN editions e ON e.id = m.edition_id
          WHERE m.offer_id = ? AND m.status = 'active' AND e.is_unknown = 0 ORDER BY e.id`,
      )
      .all(offerId)
  );
  if (rows.length) {
    if (new Set(rows.map((row) => row.workId)).size !== 1) return null;
    const polish = rows.find((row) => isPolishLanguage(String(row.language ?? '')));
    return polish ? { workId: String(polish.workId), editionId: String(polish.editionId) } : null;
  }
  const found = identifyListing(repository, input, at);
  const one = found.candidates?.length === 1 ? found.candidates[0] : null;
  if (!one || found.status !== 'isbn_evidence') return null;
  const edition = /** @type {any} */ (
    database
      .prepare('SELECT work_id AS workId, language FROM editions WHERE id = ?')
      .get(String(one.id))
  );
  return edition && isPolishLanguage(String(edition.language ?? ''))
    ? { workId: String(edition.workId), editionId: String(one.id) }
    : null;
}

/**
 * Collections a certain book could be added to as a volume (it is no volume of any collection yet,
 * but belongs to a series or label the owner collects): `collectorFitsOfWork`, at most 3.
 * @param {Repo} repository @param {{ id: string, title: string, isbnText: string }} input
 */
export function adoptFits(repository, input, at = Date.now()) {
  const book = certainBook(repository, input, at);
  return book ? collectorFitsOfWork(repository, book.workId) : [];
}

/**
 * The context of one listing page. `basis`: `offer` (the offer's active match) or `isbn` (the ISBN of
 * the description, checksum and title checked by `identifyListing`) are certain; `title` is a
 * suggestion and says so. Read only.
 * @param {Repo} repository @param {{ id: string, title: string, isbnText: string }} input
 */
export function collectionContext(repository, input, at = Date.now()) {
  const { database } = repository;
  const offerId = 'Vinted:' + input.id;
  const offer = /** @type {any} */ (
    database
      .prepare(
        `SELECT o.condition_class AS condition,
                EXISTS (SELECT 1 FROM offer_sets s WHERE s.offer_id = o.id AND s.dismissed_at IS NULL) AS isSet
           FROM offers o WHERE o.id = ? AND o.source = 'Vinted'`,
      )
      .get(offerId)
  );
  if (offer?.isSet) return { status: 'none' };
  /** @type {string[]} */
  let workIds = /** @type {any[]} */ (
    database
      .prepare(
        `SELECT DISTINCT e.work_id AS workId FROM offer_matches m JOIN editions e ON e.id = m.edition_id
          WHERE m.offer_id = ? AND m.status = 'active' AND e.is_unknown = 0`,
      )
      .all(offerId)
  ).map((row) => String(row.workId));
  let basis = 'offer';
  /** @type {string|null} */
  let language = null;
  {
    const languages = /** @type {any[]} */ (
      database
        .prepare(
          `SELECT e.language FROM offer_matches m JOIN editions e ON e.id = m.edition_id
            WHERE m.offer_id = ? AND m.status = 'active' AND e.is_unknown = 0`,
        )
        .all(offerId)
    ).map((row) => (row.language == null ? '' : String(row.language)));
    // One Polish edition among them is enough; else the first foreign language names it.
    if (languages.length && !languages.some(isPolishLanguage)) language = languages[0];
  }
  if (!workIds.length) {
    const found = identifyListing(repository, input, at);
    const one = found.candidates?.length === 1 ? found.candidates[0] : null;
    if (!one || !['isbn_evidence', 'title_suggestion'].includes(found.status))
      return { status: 'none' };
    basis = found.status === 'isbn_evidence' ? 'isbn' : 'title';
    const work = /** @type {any} */ (
      database
        .prepare('SELECT work_id AS workId, language FROM editions WHERE id = ?')
        .get(String(one.id))
    );
    if (!work) return { status: 'none' };
    language = isPolishLanguage(String(work.language ?? '')) ? null : String(work.language);
    workIds = [String(work.workId)];
  }
  const volumes = volumesOfWorks(repository, workIds);
  const state = bookState(volumes);
  if (!state) {
    // No volume yet: maybe a collection the book fits (offered to add, only for a certain match).
    const fits = adoptFits(repository, input, at).map((fit) => ({
      collectionId: fit.collectionId,
      collection: fit.collection,
      number: fit.number,
    }));
    return fits.length ? { status: 'none', fits } : { status: 'none' };
  }
  const foreign = language != null;
  const wishes = upgradeWishes(repository);
  // The listing's condition is known only from a stored offer; „better” is claimed only when both
  // conditions are known and the listing is strictly better, and never from a title suggestion.
  const offerCondition =
    basis !== 'title' && offer?.condition && offer.condition !== 'unknown' ? offer.condition : null;
  return {
    status: 'ok',
    basis,
    suggestion: basis === 'title',
    // How many catalogue books the listing is matched to (more than one: an unmarked lot).
    works: workIds.length,
    // Another language than Polish: the book is shown, but is no missing volume to buy and has no limit.
    foreign: language,
    state,
    offerCondition,
    volumes: volumes.slice(0, MAX_CONTEXT_VOLUMES).map((volume) => ({
      volumeId: volume.volumeId,
      collection: volume.collection,
      number: volume.number,
      title: volume.title,
      state: volume.state,
      maxPrice: foreign ? null : volume.maxPrice,
      ownedCopies: volume.ownedCopies,
      ownCondition: volume.ownCondition,
      wish: foreign ? null : (wishes[volume.volumeId] ?? null),
      better:
        !foreign &&
        volume.state === 'owned' &&
        offerCondition != null &&
        volume.ownCondition != null &&
        rank(offerCondition) > rank(volume.ownCondition),
    })),
    more: Math.max(0, volumes.length - MAX_CONTEXT_VOLUMES),
  };
}
