// @ts-check
// „Fokus: fantastyka i SF” (2026-11-29, owner: „Piaskownica stała się jednym wielkim syfem, chcę
// się skupić na fantastyce i sci-fi”). A work whose editions carry genres from the metadata (BN) and
// none of them is fantasy, science fiction or a neighbour (horror, fantastyka, space opera …), or a
// work without genres whose title says it is a school, exam or reference book (schoolTitle), is
// removed from the catalogue the ordinary, reversible way (catalog-removal.mjs: hidden from every
// list, its offers rejected with a decision each, restored exactly by „Przywróć”). Never touched:
// a work without genres (unknown is not „other”), a work by an author with a fantasy/SF work, a
// work the owner labelled, put in a collection, gave a price target or a universe, and any work the
// owner restored after a focus removal (the restore always wins). The works this rule removed are
// remembered in app_preferences, so „Przywróć wszystkie” gives back exactly those. No migration.
import { removeCatalogWork, restoreCatalogWork } from './catalog-removal.mjs';

/** @typedef {import('./sqlite-catalog-repository.mjs').SqliteCatalogRepository} Repo */

export const FOCUS_KEY = 'genre_focus_v1';
/** Genres that keep a work in the focus (BN and English subject names, case-insensitive). */
export const FOCUS_GENRES =
  /fantas|science fiction|sci-fi|space opera|horror|cyberpunk|steampunk|postapo|dystop|groza|weird fiction|magiczny realizm|baśń|legend/i;

/**
 * A work without genres is outside the focus only when its title says it is a school or exam book,
 * a dictionary or an encyclopedia — unless the title names a fantasy/SF world.
 */
export const SCHOOL_TITLE =
  /podręcznik|podrecznik|matur|repetytor|zbiór zadań|zbior zadan|egzamin|ósmoklasist|osmoklasist|arkusz|zeszyt ćwiczeń|karty pracy|słownik|slownik|vademecum|\bklas[aye]? \d|liceum|technikum|szkoły podstawowej|szkół ponadpodstawowych|ortograf|rachunkowo|encyklopedi|ludzkie ciało|ciało człowieka/i;
export const FOCUS_TITLE =
  /star wars|gwiezdn|warhammer|wiedźmin|wiedzmin|tolkien|śródziem|pratchett|świat dysku|harry potter|dragonlance|forgotten|zapomniane krainy|warcraft|diablo|dune|diuna|lovecraft|conan|gracza|mistrza gry|badacza|do systemu|gry fabularn|\brpg\b/i;

/** @param {string} title */
export function schoolTitle(title) {
  return SCHOOL_TITLE.test(title) && !FOCUS_TITLE.test(title);
}

/** @param {string[]} genres */
export function genresInFocus(genres) {
  return genres.some((genre) => FOCUS_GENRES.test(String(genre)));
}

/** @param {Repo} repository @returns {{ removed: string[], kept: string[] }} */
export function readFocus(repository) {
  const row = /** @type {any} */ (
    repository.database.prepare('SELECT value_json FROM app_preferences WHERE key=?').get(FOCUS_KEY)
  );
  try {
    const value = row ? JSON.parse(String(row.value_json)) : {};
    return {
      removed: Array.isArray(value.removed) ? value.removed.map(String) : [],
      kept: Array.isArray(value.kept) ? value.kept.map(String) : [],
    };
  } catch {
    return { removed: [], kept: [] };
  }
}

/** @param {Repo} repository @param {{ removed: string[], kept: string[] }} focus @param {Date} at */
function writeFocus(repository, focus, at) {
  repository.database
    .prepare(
      'INSERT INTO app_preferences(key,value_json,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,updated_at=excluded.updated_at',
    )
    .run(FOCUS_KEY, JSON.stringify(focus), at.toISOString());
}

/**
 * The works outside the focus now (not removed, not merged away, not protected), with their genres.
 * @param {Repo} repository @param {{ kept?: Set<string> }} [options]
 */
export function worksOutsideFocus(repository, { kept = new Set() } = {}) {
  const db = repository.database;
  const works = /** @type {any[]} */ (
    db
      .prepare(
        `SELECT w.id, w.title, w.authors_json AS authors FROM works w
          WHERE NOT EXISTS (SELECT 1 FROM removed_works r WHERE r.work_id=w.id)
            AND NOT EXISTS (SELECT 1 FROM catalog_work_merges m WHERE m.source_id=w.id)`,
      )
      .all()
  );
  /** @type {Map<string, Set<string>>} */
  const genres = new Map();
  for (const row of /** @type {any[]} */ (
    db
      .prepare(
        'SELECT e.work_id AS workId, g.value AS genre FROM editions e, json_each(e.genres_json) g',
      )
      .all()
  )) {
    const set = genres.get(String(row.workId)) ?? new Set();
    set.add(String(row.genre));
    genres.set(String(row.workId), set);
  }
  const authorsOf = (/** @type {any} */ work) => {
    try {
      const list = JSON.parse(String(work.authors || '[]'));
      return Array.isArray(list) ? list.map(String) : [];
    } catch {
      return [];
    }
  };
  // Authors with at least one work in the focus keep their other works (a Pratchett essay stays).
  const focusAuthors = new Set();
  for (const work of works)
    if (genresInFocus([...(genres.get(String(work.id)) ?? [])]))
      for (const author of authorsOf(work)) focusAuthors.add(author);
  const protectedIds = new Set(
    /** @type {any[]} */ (
      db
        .prepare(
          `SELECT work_id AS id FROM work_labels
           UNION SELECT work_id FROM collector_volume_works WHERE match_by <> 'excluded'
           UNION SELECT work_id FROM price_targets WHERE work_id IS NOT NULL
           UNION SELECT e.work_id FROM price_targets t JOIN editions e ON e.id=t.edition_id
           UNION SELECT e.work_id FROM stock_items s JOIN editions e ON e.id=s.edition_id
           UNION SELECT work_id FROM work_universe_overrides`,
        )
        .all()
    ).map((row) => String(row.id)),
  );
  const out = [];
  for (const work of works) {
    const id = String(work.id);
    const list = [...(genres.get(id) ?? [])];
    if (genresInFocus(list)) continue;
    if (!list.length && !schoolTitle(String(work.title))) continue;
    if (kept.has(id) || protectedIds.has(id)) continue;
    if (authorsOf(work).some((author) => focusAuthors.has(author))) continue;
    out.push({ workId: id, title: String(work.title), genres: list });
  }
  return out;
}

/**
 * One pass: notes the focus removals the owner restored (they stay), then removes the works outside
 * the focus. Returns how many it removed and how many the rule keeps removed in all.
 * @param {Repo} repository
 */
export function applyGenreFocus(repository, { now = () => new Date() } = {}) {
  const db = repository.database;
  const focus = readFocus(repository);
  const still = new Set(
    /** @type {any[]} */ (db.prepare('SELECT work_id AS id FROM removed_works').all()).map((row) =>
      String(row.id),
    ),
  );
  // A focus removal that is no longer removed was restored by the owner: never remove it again.
  const restored = focus.removed.filter((id) => !still.has(id));
  const kept = new Set([...focus.kept, ...restored]);
  const removed = focus.removed.filter((id) => still.has(id));
  let count = 0;
  for (const work of worksOutsideFocus(repository, { kept })) {
    try {
      removeCatalogWork(repository, work.workId, { confirm: true, now });
      removed.push(work.workId);
      count += 1;
    } catch {
      // Merged or removed meanwhile: the next pass sees it as it is.
    }
  }
  writeFocus(repository, { removed, kept: [...kept] }, now());
  const queue = rejectSchoolOffers(repository, { now });
  return {
    removedNow: count,
    removed: removed.length,
    kept: kept.size,
    queueRejected: queue.rejected,
  };
}

/** created_by of the queue rejections of the focus („Ostatnie decyzje” can reopen each). */
export const QUEUE_AUTHOR = 'genre_focus:queue';

/**
 * The review queue: an offer waiting for a decision whose title is a school, exam or reference
 * book (schoolTitle) is rejected the way the rejection rules do it — one decision each, reversible
 * in „Ostatnie decyzje”, never again once the owner reopened it. Skipped: manual assignments, sets.
 * @param {Repo} repository
 */
export function rejectSchoolOffers(repository, { now = () => new Date() } = {}) {
  const db = repository.database;
  const rows = /** @type {any[]} */ (
    db
      .prepare(
        `SELECT j.id AS job_id, o.id AS offer_id, o.original_title AS title
           FROM identification_jobs j JOIN offers o ON o.id=j.offer_id
          WHERE j.status='review_required'
            AND NOT EXISTS (SELECT 1 FROM offer_matches m WHERE m.offer_id=o.id AND m.status='active' AND m.method IN ('manual','legacy_manual'))
            AND NOT EXISTS (SELECT 1 FROM offer_sets s WHERE s.offer_id=o.id)
            AND NOT EXISTS (SELECT 1 FROM review_decisions d JOIN review_revisions r ON r.decision_id=d.id
                            WHERE d.offer_id=o.id AND d.created_by=?)`,
      )
      .all(QUEUE_AUTHOR)
  ).filter((row) => schoolTitle(String(row.title)));
  if (!rows.length) return { rejected: 0 };
  const at = now().toISOString();
  const reason = 'Fokus: fantastyka i SF — tytuł szkolny, egzaminacyjny albo słownik.';
  const insert = db.prepare(
    `INSERT INTO review_decisions(id,job_id,offer_id,edition_id,action,reason,created_by,created_at) VALUES(?,?,?,NULL,'excluded',?,?,?)`,
  );
  const close = db.prepare(
    `UPDATE identification_jobs SET status='completed', run_after=NULL, lease_token=NULL, lease_expires_at=NULL,
       last_error=NULL, result_json=?, updated_at=? WHERE id=? AND status='review_required'`,
  );
  let rejected = 0;
  repository.transaction(() => {
    for (const row of rows) {
      const result = JSON.stringify({
        manualDecision: 'excluded',
        automatic: true,
        genreFocus: true,
        reason,
        decidedAt: at,
      });
      if (!close.run(result, at, row.job_id).changes) continue;
      insert.run(`focus_${row.job_id}_${at}`, row.job_id, row.offer_id, reason, QUEUE_AUTHOR, at);
      rejected += 1;
    }
  });
  return { rejected };
}

/** What the focus did, for Ustawienia. @param {Repo} repository */
export function genreFocusStatus(repository) {
  const focus = readFocus(repository);
  const still = new Set(
    /** @type {any[]} */ (
      repository.database.prepare('SELECT work_id AS id FROM removed_works').all()
    ).map((row) => String(row.id)),
  );
  return {
    enabled: process.env.BOOKFLIP_GENRE_FOCUS !== '0',
    removed: focus.removed.filter((id) => still.has(id)).length,
    kept: focus.kept.length,
  };
}

/**
 * „Przywróć wszystkie”: every work the focus removed comes back exactly as it was, and none of
 * them is removed again (they join the kept ones).
 * @param {Repo} repository
 */
export function restoreGenreFocus(repository, { now = () => new Date() } = {}) {
  const focus = readFocus(repository);
  let restored = 0;
  for (const id of focus.removed)
    try {
      restoreCatalogWork(repository, id, { now });
      restored += 1;
    } catch {
      // Already restored by hand.
    }
  writeFocus(
    repository,
    { removed: [], kept: [...new Set([...focus.kept, ...focus.removed])] },
    now(),
  );
  return { restored };
}
