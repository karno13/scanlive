// @ts-check
// Works the resolver created only because a broad one-word scan phrase ("Zabójca") returned any
// book with that word (broad-phrase.mjs, the same rule the resolver uses for new works). Listed for
// the owner, removed in one click through the normal, reversible "Usuń z katalogu" (catalog-removal.mjs).
// Never a candidate: a work with a manual assignment, a label, an own series, a „Kupuję do” target,
// stock, a hand-set variant, or without any offer found by a phrase.

import { broadPhraseOnly } from './broad-phrase.mjs';
import { removeCatalogWork } from './catalog-removal.mjs';

const KEPT_BY_OWNER = [
  "SELECT 1 FROM offer_matches m JOIN editions e ON e.id=m.edition_id WHERE e.work_id=w.id AND m.method IN ('manual','legacy_manual')",
  'SELECT 1 FROM work_labels l WHERE l.work_id=w.id',
  'SELECT 1 FROM work_series_annotations s WHERE s.work_id=w.id',
  'SELECT 1 FROM price_targets t WHERE t.work_id=w.id OR t.edition_id IN (SELECT id FROM editions WHERE work_id=w.id)',
  'SELECT 1 FROM stock_items i JOIN editions e ON e.id=i.edition_id WHERE e.work_id=w.id',
  'SELECT 1 FROM edition_variant_overrides v JOIN editions e ON e.id=v.edition_id WHERE e.work_id=w.id',
];

/** @param {string | null} json */
function names(json) {
  try {
    const list = JSON.parse(String(json ?? '[]'));
    return Array.isArray(list) ? list.map(String) : [];
  } catch {
    return [];
  }
}

/**
 * @param {any} repository
 * @returns {{ workId: string, title: string, authors: string[], phrase: string, offers: number }[]}
 */
export function junkWorkCandidates(repository) {
  const db = repository.database;
  const works = db
    .prepare(
      `SELECT w.id, w.title, w.authors_json FROM works w
       WHERE w.id LIKE 'resolver_work_%'
         AND NOT EXISTS (SELECT 1 FROM removed_works r WHERE r.work_id=w.id)
         AND NOT EXISTS (SELECT 1 FROM catalog_work_merges x WHERE x.source_id=w.id)
         ${KEPT_BY_OWNER.map((sql) => `AND NOT EXISTS (${sql})`).join('\n         ')}`,
    )
    .all();
  const offersOf = db.prepare(
    `SELECT DISTINCT m.offer_id FROM offer_matches m JOIN editions e ON e.id=m.edition_id
     WHERE e.work_id=? AND m.status='active'`,
  );
  const hasPhrases = db.prepare('SELECT 1 FROM offer_queries WHERE offer_id=? LIMIT 1');
  const out = [];
  for (const work of works) {
    const authors = names(work.authors_json);
    const offers = offersOf.all(work.id);
    let phrase = null;
    let junk = offers.length > 0;
    for (const { offer_id: offerId } of offers) {
      const broad = hasPhrases.get(offerId) ? broadPhraseOnly(repository, offerId, authors) : null;
      if (!broad) {
        junk = false;
        break;
      }
      phrase ??= broad;
    }
    if (junk && phrase)
      out.push({ workId: work.id, title: work.title, authors, phrase, offers: offers.length });
  }
  return out.sort((a, b) => a.phrase.localeCompare(b.phrase) || a.title.localeCompare(b.title));
}

/**
 * Removes the listed works in one transaction; an id that is not a candidate (any more) is skipped.
 * @param {any} repository @param {unknown} workIds @param {{ now?: () => Date }} [options]
 */
export function removeJunkWorks(repository, workIds, { now = () => new Date() } = {}) {
  if (!Array.isArray(workIds) || !workIds.length)
    throw Object.assign(Error('WORK_IDS_REQUIRED'), { statusCode: 400 });
  return repository.transaction(() => {
    // Inside the transaction: a scan cannot make a work wanted between the check and the removal.
    const allowed = new Map(junkWorkCandidates(repository).map((item) => [item.workId, item]));
    /** @type {{ workId: string, title: string, offers: number }[]} */
    const removed = [];
    let skipped = 0;
    for (const id of new Set(workIds.map(String))) {
      if (!allowed.has(id)) {
        skipped += 1;
        continue;
      }
      const result = removeCatalogWork(repository, id, { confirm: true, now });
      removed.push({ workId: id, title: result.title, offers: result.offers });
    }
    return { removed, skipped };
  });
}
