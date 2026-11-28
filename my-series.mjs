// @ts-check
// Tryb „Mój” (2026-11-28, asked for by the owner): the labels the owner picks as „my series”. In
// that mode the app shows only data about the books of these labels: their market (cheapest Polish
// offer, gaps) and „Okazje” limited to them. The choice is one row of app_preferences (no
// migration); a label that no longer exists drops out of it. Organisation only, never ISBN evidence.
import { clean, fail, labelKey, listLabels } from './catalog-labels.mjs';
import { labelMarket } from './label-market.mjs';
import { addToLabel } from './label-collections.mjs';
import { canonVolumes, getCanon, missingVolumePhrases, volumeStatuses } from './series-canon.mjs';
import { learnedPhrases, sniperPhrase } from './market-index.mjs';
import { setPriceTarget } from './price-targets.mjs';
import { fold } from './title-proposals.mjs';
import {
  collectedWorkIds,
  collectionStatuses,
  seriesProgress,
  setCollectionStatus,
} from './collection.mjs';

const KEY = 'my_series';
const ALERTS_KEY = 'my_series_alerts_only';
const PRIORITY_KEY = 'my_series_priority';
const MAX_PRIORITY = 100;
const MAX_CHOSEN = 50;
/** „Nowe w moich seriach”: offers first seen this many days back, at most RECENT_LIMIT. */
export const RECENT_DAYS = 7;
const RECENT_LIMIT = 30;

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

function readPreference(/** @type {Repo} */ repository, key) {
  const row = repository.database
    .prepare('SELECT value_json FROM app_preferences WHERE key=?')
    .get(key);
  try {
    return JSON.parse(String(row?.value_json ?? 'null'));
  } catch {
    return null;
  }
}

function writePreference(/** @type {Repo} */ repository, key, value, at) {
  repository.database
    .prepare(
      'INSERT INTO app_preferences(key,value_json,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,updated_at=excluded.updated_at',
    )
    .run(key, JSON.stringify(value), at);
}

/**
 * Whether „Nowe okazje” (and the phone notifications) announce only deals of „my series”. Off by
 * default; with no series chosen it announces everything whatever the switch says.
 * @param {Repo} repository
 */
export function alertsOnlyMine(repository) {
  return readPreference(repository, ALERTS_KEY) === true;
}

/**
 * „Najbardziej chcę”: books the owner wants most (work ids, newest mark first). The sniper asks
 * them first among „my series”, and they are marked in „Okazje”. A book that stops being missing
 * keeps the mark but nothing looks for it.
 * @param {Repo} repository
 * @returns {string[]}
 */
export function priorityWorkIds(repository) {
  const value = readPreference(repository, PRIORITY_KEY);
  return Array.isArray(value) ? value.map(String) : [];
}

/**
 * Marks or unmarks one book of „my series” as wanted most.
 * @param {Repo} repository @param {{ workId?: unknown, on?: unknown }} input
 */
export function setPriority(repository, input = {}, { now = () => new Date() } = {}) {
  const workId = String(input.workId ?? '');
  if (!workId || typeof input.on !== 'boolean') fail('INVALID_PRIORITY');
  if (input.on && !mySeriesWorkIds(repository).has(workId)) fail('NOT_IN_MY_SERIES', 404);
  const list = priorityWorkIds(repository).filter((id) => id !== workId);
  if (input.on) list.unshift(workId);
  if (list.length > MAX_PRIORITY) fail('TOO_MANY_PRIORITY');
  writePreference(repository, PRIORITY_KEY, list, now().toISOString());
  return { workId, on: input.on, count: list.length };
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
    alertsOnlyMine: alertsOnlyMine(repository),
  };
}

/**
 * Replaces the chosen labels and/or the „only my series” alert switch (at least one of them).
 * Unknown names are an error (the list comes from the labels shown).
 * @param {Repo} repository
 * @param {{ labels?: unknown, alertsOnlyMine?: unknown }} input
 */
export function saveMySeries(repository, input = {}, { now = () => new Date() } = {}) {
  const { labels, alertsOnlyMine: alerts } =
    /** @type {{ labels?: unknown, alertsOnlyMine?: unknown }} */ (input);
  const hasLabels = labels !== undefined;
  const hasAlerts = alerts !== undefined;
  if ((!hasLabels && !hasAlerts) || (hasLabels && !Array.isArray(labels)))
    fail('INVALID_MY_SERIES');
  if (hasAlerts && typeof alerts !== 'boolean') fail('INVALID_MY_SERIES');
  /** @type {string[]} */
  const keys = [];
  if (hasLabels) {
    const names = /** @type {unknown[]} */ (labels);
    if (names.length > MAX_CHOSEN) fail('TOO_MANY_SERIES');
    const known = new Set(listLabels(repository).items.map((item) => labelKey(item.label)));
    for (const name of names) {
      const key = labelKey(clean(name));
      if (!key || !known.has(key)) fail('LABEL_NOT_FOUND', 404);
      if (!keys.includes(key)) keys.push(key);
    }
  }
  const at = now().toISOString();
  if (hasLabels) writePreference(repository, KEY, keys, at);
  if (hasAlerts) writePreference(repository, ALERTS_KEY, alerts, at);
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
 * Every book of „my series”: work id → the chosen labels it is in (owner's order) and its status.
 * For the offline pack of Łowca (hunter-pack.mjs).
 * @param {Repo} repository
 * @returns {Map<string, { series: string[], status: string|null }>}
 */
export function mySeriesWorks(repository) {
  const keys = storedKeys(repository);
  /** @type {Map<string, { series: string[], status: string|null }>} */
  const works = new Map();
  if (!keys.length) return works;
  for (const row of repository.database
    .prepare(
      `SELECT wl.work_id AS workId, wl.label, ci.status FROM work_labels wl
         JOIN json_each(?) k ON k.value = wl.normalized_label
         LEFT JOIN collection_items ci ON ci.work_id = wl.work_id
        ORDER BY k.key`,
    )
    .all(JSON.stringify(keys))) {
    const id = String(row.workId);
    const entry = works.get(id) ?? {
      series: [],
      status: row.status == null ? null : String(row.status),
    };
    entry.series.push(String(row.label));
    works.set(id, entry);
  }
  return works;
}

/**
 * Łowca (2026-11-28): is this book in „my series”, and what the owner has of it. null when it is in
 * none of them. series = the chosen labels it is in, in the owner's order.
 * @param {Repo} repository @param {string} workId
 * @returns {{ series: string[], status: string|null } | null}
 */
export function workInMySeries(repository, workId) {
  const keys = storedKeys(repository);
  if (!keys.length) return null;
  const rows = repository.database
    .prepare(
      `SELECT wl.label FROM work_labels wl JOIN json_each(?) k ON k.value = wl.normalized_label
        WHERE wl.work_id = ? ORDER BY k.key`,
    )
    .all(JSON.stringify(keys), workId);
  if (!rows.length) return null;
  const own = collectionStatuses(repository, [workId]).get(workId);
  return { series: rows.map((row) => String(row.label)), status: own?.status ?? null };
}

/**
 * „Kupiłem” (a copy bought, stock.mjs): a missing book of „my series” becomes „w drodze”. A book
 * the owner has, has on the way or skips keeps its status. Returns how many books changed.
 * @param {Repo} repository @param {string[]} editionIds
 */
export function markOrderedOnPurchase(repository, editionIds, { now = () => new Date() } = {}) {
  const mine = mySeriesWorkIds(repository);
  if (!mine.size || !editionIds.length) return 0;
  const workIds = [
    ...new Set(
      repository.database
        .prepare('SELECT work_id AS id FROM editions WHERE id IN (SELECT value FROM json_each(?))')
        .all(JSON.stringify(editionIds))
        .map((row) => String(row.id))
        .filter((id) => mine.has(id)),
    ),
  ];
  if (!workIds.length) return 0;
  return setCollectionStatus(repository, { workIds, status: 'ordered', onlyMissing: true }, { now })
    .changed;
}

/**
 * „Kupuję brakujące do … zł”: the owner's price target (price-targets.mjs, per work, Polish
 * editions) for every missing book of one chosen series; books the owner has, has on the way or
 * skips keep theirs. An earlier target of a missing book is replaced.
 * @param {Repo} repository @param {{ label?: unknown, maxPrice?: unknown }} input
 */
export function setMissingTarget(repository, input = {}, { now = () => new Date() } = {}) {
  const key = labelKey(clean(input.label));
  const { chosen } = getMySeries(repository);
  const label = chosen.find((name) => labelKey(name) === key);
  if (!label) fail('LABEL_NOT_FOUND', 404);
  const collected = collectedWorkIds(repository);
  const workIds = repository.database
    .prepare('SELECT work_id AS id FROM work_labels WHERE normalized_label=?')
    .all(key)
    .map((row) => String(row.id))
    .filter((id) => !collected.has(id));
  if (!workIds.length) fail('NOTHING_MISSING');
  const run = () => {
    for (const workId of workIds)
      setPriceTarget(repository, { workId, maxPrice: Number(input.maxPrice) }, { now });
  };
  const tx = /** @type {any} */ (repository).transaction;
  if (typeof tx === 'function') tx.call(repository, run);
  else run();
  return { label, works: workIds.length, maxPrice: Number(input.maxPrice) };
}

/**
 * Books of „my series” the owner still looks for: not owned, not on the way, not skipped
 * (collection.mjs). „Okazje”, the alerts and the sniper of „my series” follow these.
 * @param {Repo} repository
 * @returns {Set<string>}
 */
export function mySeriesWantedIds(repository) {
  const mine = mySeriesWorkIds(repository);
  if (!mine.size) return mine;
  const collected = collectedWorkIds(repository);
  return new Set([...mine].filter((id) => !collected.has(id)));
}

const CANDIDATE_LIMIT = 100;

/**
 * „Uzupełnij serię z katalogu”: catalogue books whose edition metadata names this series (the
 * edition's universe, cycle or publisher line from BN / Open Library, edition_series) and that are
 * not in the label yet, with the lowest volume number the metadata gives. A suggestion for the
 * owner's organisation only: nothing is added by itself and it is never ISBN evidence.
 * @param {Repo} repository @param {string} label
 * @returns {{ workId: string, title: string, volume: number|null }[]}
 */
export function seriesCandidates(repository, label) {
  const key = labelKey(label);
  return repository.database
    .prepare(
      `SELECT w.id AS workId, w.title, min(es.volume) AS volume
         FROM edition_series es
         JOIN editions e ON e.id = es.edition_id AND e.is_unknown = 0
         JOIN works w ON w.id = e.work_id
        WHERE es.normalized_name = ?1
          AND NOT EXISTS (SELECT 1 FROM work_labels wl WHERE wl.work_id = w.id AND wl.normalized_label = ?1)
          AND NOT EXISTS (SELECT 1 FROM removed_works r WHERE r.work_id = w.id)
        GROUP BY w.id
        ORDER BY volume IS NULL, volume, w.title
        LIMIT ?2`,
    )
    .all(key, CANDIDATE_LIMIT)
    .map((row) => ({
      workId: String(row.workId),
      title: String(row.title),
      volume: row.volume == null ? null : Number(row.volume),
    }));
}

/**
 * Adds suggested books to a chosen series, each with the volume number its metadata gives (the
 * owner can change it in the label). Only books the suggestion lists are accepted.
 * @param {Repo} repository @param {{ label?: unknown, workIds?: unknown }} input
 */
export function addSeriesCandidates(repository, input = {}, { now = () => new Date() } = {}) {
  const key = labelKey(clean(input.label));
  const label = getMySeries(repository).chosen.find((name) => labelKey(name) === key);
  if (!label) fail('LABEL_NOT_FOUND', 404);
  const wanted = Array.isArray(input.workIds) ? new Set(input.workIds.map(String)) : new Set();
  if (!wanted.size) fail('INVALID_WORK_IDS');
  const picked = seriesCandidates(repository, label).filter((item) => wanted.has(item.workId));
  if (picked.length !== wanted.size) fail('NOT_A_CANDIDATE');
  let added = 0;
  for (const item of picked)
    added += addToLabel(
      /** @type {any} */ (repository),
      label,
      { workIds: [item.workId], volume: item.volume },
      { now },
    ).added;
  return { label, added };
}

/**
 * The market of every chosen label (label-market.mjs), in the owner's order, with a short summary.
 * @param {Repo} repository
 */
export function mySeriesOverview(repository, { at = Date.now() } = {}) {
  const { chosen } = getMySeries(repository);
  const markets = chosen.map((label) =>
    labelMarket(/** @type {any} */ (repository), label, { at }),
  );
  const statuses = collectionStatuses(
    repository,
    markets.flatMap((item) => item.books.map((book) => String(book.workId))),
  );
  const wantedMost = new Set(priorityWorkIds(repository));
  // Each book with what the owner has of it (collection.mjs), each series with its progress.
  const series = markets.map((market) => {
    const books = market.books.map((book) => {
      const own = statuses.get(String(book.workId));
      return {
        ...book,
        status: own?.status ?? null,
        note: own?.note ?? null,
        priority: wantedMost.has(String(book.workId)),
      };
    });
    // With a canon (series-canon.mjs) the series counts volumes, not books.
    const canon = getCanon(repository, market.label);
    const byCanon = canon.length
      ? canonVolumes(canon, books, volumeStatuses(repository, market.label))
      : null;
    return {
      ...market,
      books,
      canon: byCanon?.volumes ?? null,
      outside: byCanon?.outside ?? null,
      progress: seriesProgress(byCanon ? byCanon.volumes : books),
      candidates: seriesCandidates(repository, market.label),
    };
  });
  const books = series.flatMap((item) => item.books);
  // The summary counts canon volumes of the series that have a canon and books of the others; a
  // book in two chosen series counts once.
  /** @type {Map<string, any>} */
  const units = new Map();
  for (const item of series) {
    if (item.canon)
      for (const volume of item.canon) units.set(`${item.label}#${volume.volume}`, volume);
    else for (const book of item.books) units.set(String(book.workId), book);
  }
  const unique = [...units.values()];
  const progress = seriesProgress(unique);
  return {
    series,
    recent: recentOffers(repository, { at }),
    sellers: missingBySeller(repository),
    summary: {
      series: series.length,
      books: unique.length,
      withOffer: unique.filter((book) => book.cheapest).length,
      belowWorth: unique.filter((book) => !book.status && Number(book.cheapest?.saving) > 0).length,
      owned: progress.owned,
      ordered: progress.ordered,
      missing: progress.missing,
      percent: progress.percent,
      finishCost: progress.finishCost,
      missingWithoutOffer: progress.missingWithoutOffer,
      priority: unique.filter((book) => book.priority && !book.status).length,
    },
  };
}

/** „Kup kilka naraz”: a seller needs at least this many missing books; at most SELLER_LIMIT sellers. */
export const SELLER_MIN_BOOKS = 2;
const SELLER_LIMIT = 8;

/**
 * „Kup kilka naraz”: sellers (marketplace seller id) who list at least SELLER_MIN_BOOKS missing
 * books of „my series” now: one parcel instead of several. Per book the seller's cheapest buyable
 * offer, assigned to its edition (prices in grosze). Most books first, then the lowest total.
 * @param {Repo} repository
 */
export function missingBySeller(repository) {
  const wanted = mySeriesWantedIds(repository);
  if (wanted.size < SELLER_MIN_BOOKS) return [];
  const rows = repository.database
    .prepare(
      `SELECT o.source, o.seller_id AS sellerId, o.seller_name AS sellerName, e.work_id AS workId,
              w.title, o.current_price AS price, o.normalized_url AS url
         FROM offer_matches m
         JOIN offers o ON o.id = m.offer_id
         JOIN editions e ON e.id = m.edition_id AND e.is_unknown = 0
         JOIN works w ON w.id = e.work_id
        WHERE m.status = 'active' AND o.availability IN ('available', 'unconfirmed')
          AND o.current_price > 0 AND o.current_price < 1000000
          AND o.seller_id IS NOT NULL AND o.seller_id <> ''
          AND e.work_id IN (SELECT value FROM json_each(?))`,
    )
    .all(JSON.stringify([...wanted]));
  /** @type {Map<string, { source: string, sellerId: string, sellerName: string|null, books: Map<string, any> }>} */
  const sellers = new Map();
  for (const row of rows) {
    const key = `${row.source}\u0000${row.sellerId}`;
    const seller = sellers.get(key) ?? {
      source: String(row.source),
      sellerId: String(row.sellerId),
      sellerName: row.sellerName ? String(row.sellerName) : null,
      books: new Map(),
    };
    if (!seller.sellerName && row.sellerName) seller.sellerName = String(row.sellerName);
    const book = seller.books.get(String(row.workId));
    if (!book || Number(row.price) < book.price)
      seller.books.set(String(row.workId), {
        workId: String(row.workId),
        title: String(row.title),
        price: Number(row.price),
        url: String(row.url),
      });
    sellers.set(key, seller);
  }
  return [...sellers.values()]
    .filter((seller) => seller.books.size >= SELLER_MIN_BOOKS)
    .map((seller) => {
      const books = [...seller.books.values()].sort((a, b) => a.price - b.price);
      return {
        source: seller.source,
        sellerId: seller.sellerId,
        sellerName: seller.sellerName,
        books,
        total: books.reduce((sum, book) => sum + book.price, 0),
      };
    })
    .sort((a, b) => b.books.length - a.books.length || a.total - b.total)
    .slice(0, SELLER_LIMIT);
}

/**
 * „Nowe w moich seriach”: buyable offers (not sold, reserved or removed) of the missing books in „my series”,
 * assigned to their edition (prices in grosze), first seen in the last RECENT_DAYS days, newest first.
 * @param {Repo} repository
 */
export function recentOffers(repository, { at = Date.now() } = {}) {
  const keys = storedKeys(repository);
  if (!keys.length) return [];
  const since = new Date(at - RECENT_DAYS * 86_400_000).toISOString();
  return repository.database
    .prepare(
      `SELECT o.id AS offerId, o.source, o.normalized_url AS url, o.current_price AS price,
              o.first_seen_at AS firstSeenAt, w.id AS workId, w.title,
              (SELECT wl.label FROM work_labels wl WHERE wl.work_id = w.id
                 AND wl.normalized_label IN (SELECT value FROM json_each(?1)) LIMIT 1) AS label
         FROM offers o
         JOIN offer_matches m ON m.offer_id = o.id AND m.status = 'active'
         JOIN editions e ON e.id = m.edition_id
         JOIN works w ON w.id = e.work_id
        WHERE o.first_seen_at >= ?2
          AND o.availability IN ('available', 'unconfirmed')
          AND o.current_price > 0 AND o.current_price < 1000000
          AND EXISTS (SELECT 1 FROM work_labels wl WHERE wl.work_id = w.id
                        AND wl.normalized_label IN (SELECT value FROM json_each(?1)))
          AND NOT EXISTS (SELECT 1 FROM removed_works rw WHERE rw.work_id = w.id)
          AND NOT EXISTS (SELECT 1 FROM collection_items ci WHERE ci.work_id = w.id)
        GROUP BY o.id
        ORDER BY o.first_seen_at DESC
        LIMIT ?3`,
    )
    .all(JSON.stringify(keys), since, RECENT_LIMIT)
    .map((row) => ({ ...row, price: Number(row.price) }));
}

/**
 * „Okazje” limited to a set of books: items and near misses of other books are left out and the
 * counts of the list are counted again. Pure; the shared cached answer is not changed.
 * With `seriesOf` (mySeriesWorks), each item says in which of „my series” the book is missing.
 * @param {any} deals answer of listDeals
 * @param {Set<string>} workIds
 * @param {Map<string, { series: string[] }>} [seriesOf]
 * @param {Set<string>} [priority] the books wanted most, Najbardziej chcę (myPriority on the item)
 */
export function dealsForWorks(deals, workIds, seriesOf = new Map(), priority = new Set()) {
  const mine = (/** @type {any} */ item) => workIds.has(String(item.workId));
  const tag = (/** @type {any} */ item) => {
    const series = seriesOf.get(String(item.workId))?.series;
    if (!series) return item;
    return priority.has(String(item.workId))
      ? { ...item, mySeries: series, myPriority: true }
      : { ...item, mySeries: series };
  };
  const items = (deals.items ?? []).filter(mine).map(tag);
  const counts = { new: 0, snoozed: 0, seen: 0, dismissed: 0 };
  for (const item of items)
    if (!item.hidden) counts.new += 1;
    else if (item.triage?.state in counts)
      counts[/** @type {'snoozed'|'seen'|'dismissed'} */ (item.triage.state)] += 1;
  return {
    ...deals,
    items,
    near: (deals.near ?? []).filter(mine).map(tag),
    triage: { ...(deals.triage ?? {}), counts },
    scope: 'mine',
  };
}

/**
 * Sniper phrases of the books in „my series” still missing (collection.mjs) (the same words as the sniper's own targets: a phrase
 * learned from the work's listings, else the main title), one per phrase, in the owner's order of
 * series and books. The sniper gives them SNIPER_MINE_SLOTS of every batch, in turn.
 * @param {Repo} repository
 * @returns {string[]}
 */
export function mySeriesPhrases(repository) {
  const keys = storedKeys(repository);
  if (!keys.length) return [];
  const rows = repository.database
    .prepare(
      `SELECT w.id, w.title, w.authors_json AS authors FROM work_labels wl
         JOIN json_each(?) k ON k.value = wl.normalized_label
         JOIN works w ON w.id = wl.work_id
        WHERE NOT EXISTS (SELECT 1 FROM removed_works rw WHERE rw.work_id = w.id)
          AND NOT EXISTS (SELECT 1 FROM collection_items ci WHERE ci.work_id = w.id)
        ORDER BY k.key, wl.position, w.title`,
    )
    .all(JSON.stringify(keys));
  const learned = learnedPhrases(repository);
  // „Najbardziej chcę” first, in the order they were marked; the rest in the owner's order.
  const rank = new Map(priorityWorkIds(repository).map((id, index) => [id, index]));
  const ordered = rows
    .map((row, index) => ({ row, index }))
    .sort(
      (a, b) =>
        (rank.get(String(a.row.id)) ?? Infinity) - (rank.get(String(b.row.id)) ?? Infinity) ||
        a.index - b.index,
    )
    .map((item) => item.row);
  /** @type {Map<string, string>} */
  const phrases = new Map();
  for (const row of ordered) {
    let authors = [];
    try {
      authors = JSON.parse(String(row.authors || '[]'));
    } catch {}
    const phrase = learned.get(String(row.id)) ?? sniperPhrase(String(row.title ?? ''), authors);
    if (phrase && !phrases.has(fold(phrase))) phrases.set(fold(phrase), phrase);
  }
  // Canon volumes with no catalogue book yet: their title, so a scan brings their offers in.
  for (const label of getMySeries(repository).chosen) {
    const canon = getCanon(repository, label);
    if (!canon.length) continue;
    const withBooks = new Set(
      repository.database
        .prepare(
          'SELECT DISTINCT volume FROM work_labels WHERE normalized_label=? AND volume IS NOT NULL',
        )
        .all(labelKey(label))
        .map((row) => Number(row.volume)),
    );
    for (const phrase of missingVolumePhrases(
      label,
      canon,
      withBooks,
      volumeStatuses(repository, label),
    ))
      if (!phrases.has(fold(phrase))) phrases.set(fold(phrase), phrase);
  }
  return [...phrases.values()];
}
