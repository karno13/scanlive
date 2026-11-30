// @ts-check
// „Strumień” for the sniper: the newest listings of the whole Vinted books category, read through
// the gate like any scan page. A phrase search sees one work per request; the stream sees every new
// book listing at once, so the sniper learns which catalogue works got a listing since its last run
// and asks exactly those phrases first (newest first, the normal scan: language check, ISBN from the
// listing page, deals, alerts). A title match is never ISBN evidence; it only chooses what to read.
// Since 2026-11-26 the new listings that match no catalogue or removed work are also kept 21 days
// (table stream_listings: id, cluster key, title, price, time read) for „Odkrywca rynku” (market-discovery.mjs); a failed write never stops the tick.
// Measured on the catalogue copy (2026-11-23): 82% of the Vinted offers assigned by ISBN carry every
// word of their work's phrase in the title, and 94% of the assigned offers the filter flags point at
// the right work. Measured live the same evening: about 90 new book listings a minute (501 in 5.4
// min), of which about 0.5% match a catalogue phrase (1 of 192). Reading all of them would take ~20
// pages per 20-minute run, so the stream reads at most STREAM_MAX_PAGES (the last ~3 minutes before
// each run): a sample of the freshest listings, not full coverage.
import { readSourceHtml } from './marketplaces.mjs';
import {
  authorPairs,
  catalogPhrases,
  clusterOf,
  coverIndex,
  removedBlocker,
  removedPhrases,
} from './market-discovery.mjs';
import { parseVinted } from './reference-parsers.mjs';
import { fold } from './title-proposals.mjs';

export { catalogPhrases };
export const STREAM_URL = 'https://www.vinted.pl/catalog/2312-books?order=newest_first';
/** Pages read per run at most (96 listings each; about 3 minutes of new listings). */
export const STREAM_MAX_PAGES = 3;
/** Ids remembered between runs: a page mostly made of them means the reading caught up. */
export const STREAM_SEEN_LIMIT = 1500;
/** The whole stream reading may take this long (a gate cooldown after a refusal can be hours). */
export const STREAM_DEADLINE_MS = 40_000;
/** How often the stream is read while the sniper is on (its own tick, between sniper runs). */
export const STREAM_EVERY_MS = 5 * 60_000;
/** Phrases one stream reading may scan at most. */
export const STREAM_SLOTS = 6;

/** The page URL of the stream. @param {number} page */
export function streamPageUrl(page) {
  return page > 1 ? `${STREAM_URL}&page=${page}` : STREAM_URL;
}

/** Item id from a listing URL („/items/10945535819-…”), or null. @param {unknown} url */
export function itemId(url) {
  const match = String(url ?? '').match(/\/items\/(\d+)/);
  return match ? Number(match[1]) : null;
}

/**
 * Reads stream pages until one is mostly made of listings seen in the previous run (caught up), or
 * STREAM_MAX_PAGES. `readPage(page)` resolves the parsed listings of a page ({ url, title }).
 * Newest-first also brings bumped old listings, so ids are compared as a set, not by size.
 * @param {(page: number) => Promise<{ url: string, title: string, price?: number | null }[]>} readPage
 * @param {{ seen?: Iterable<number>, maxPages?: number }} [options]
 */
export async function readStream(readPage, { seen = [], maxPages = STREAM_MAX_PAGES } = {}) {
  const known = new Set(seen);
  /** @type {{ id: number, title: string, price: number | null }[]} */
  const listings = [];
  const ids = new Set();
  let pages = 0;
  let caughtUp = known.size === 0;
  for (let page = 1; page <= maxPages; page++) {
    const rows = await readPage(page);
    pages += 1;
    let old = 0;
    for (const row of rows) {
      const id = itemId(row.url);
      if (id == null || ids.has(id)) continue;
      ids.add(id);
      if (known.has(id)) old += 1;
      else
        listings.push({
          id,
          title: String(row.title ?? ''),
          price: row.price ?? null,
        });
    }
    // A first run (nothing remembered) reads one page: there is no "since" to catch up to.
    if (!rows.length || caughtUp || old * 2 >= rows.length) {
      caughtUp = true;
      break;
    }
  }
  return {
    listings,
    pages,
    caughtUp,
    // What the next run compares with: this run's ids first, then the older ones, capped.
    seen: [...ids, ...[...known].filter((id) => !ids.has(id))].slice(0, STREAM_SEEN_LIMIT),
  };
}

/**
 * Phrases of the works new listings point at, newest listing first, each once. A title matches a
 * phrase when it has every word of it; with several matches the longest phrase wins (the most
 * specific work: „Smoki jesiennego zmierzchu” over „Smoki”).
 * @param {{ title: string }[]} listings @param {{ phrase: string, words: string[] }[]} phrases
 */
export function streamPhrases(listings, phrases) {
  /** @type {string[]} */
  const out = [];
  const taken = new Set();
  for (const listing of listings) {
    const words = new Set(fold(listing.title).split(' ').filter(Boolean));
    let best = null;
    for (const candidate of phrases)
      if (
        candidate.words.every((word) => words.has(word)) &&
        (!best || candidate.words.length > best.words.length)
      )
        best = candidate;
    if (best && !taken.has(fold(best.phrase))) {
      taken.add(fold(best.phrase));
      out.push(best.phrase);
    }
  }
  return out;
}

/**
 * A stream page as listings, read through the gate (readSourceHtml) like any Vinted scan page.
 * Every listing is kept here: the catalogue filter is streamPhrases.
 * @param {number} page
 */
export async function vintedStreamPage(
  page,
  {
    read = /** @type {(url: string, options: { source: string, signal?: AbortSignal | null }) => Promise<string>} */ (
      readSourceHtml
    ),
    signal = /** @type {AbortSignal | null | undefined} */ (null),
  } = {},
) {
  const html = await read(streamPageUrl(page), { source: 'Vinted', signal: signal ?? null });
  return parseVinted(
    html,
    { title: '', query: '', accept: () => true },
    new Date().toISOString(),
  ).map((/** @type {any} */ row) => ({
    url: String(row.url),
    title: String(row.title ?? ''),
    // Grosze; a price of 10 000 zł or more is unknown (project rule).
    price: row.price > 0 && row.price < 10_000 ? Math.round(row.price * 100) : null,
  }));
}

const SEEN_KEY = 'vinted_stream_seen_v1';
/** Stream listings are kept this long. */
export const STREAM_RETENTION_DAYS = 21;
/** Hard cap on stored rows: past it the oldest go (a measured stream is ~90 listings a minute). */
export const STREAM_MAX_ROWS = 250_000;

/**
 * Keeps the stream listings „Odkrywca rynku” can use (table stream_listings): those that match no
 * known phrase (catalogue works and removed works: the scan already serves them), do not sit inside
 * the words of a removed work (`blocked`, market-discovery.mjs removedBlocker), are no bundle or
 * school material and have a cluster key (market-discovery.mjs clusterOf, worked out here once).
 * Rows older than the retention and rows past STREAM_MAX_ROWS (oldest first) are removed. A failure
 * (locked database, missing table) stores nothing and never throws: the tick goes on.
 * The parser drops listings in foreign languages, so the stored rows are not the whole stream.
 * Returns the number of rows actually added.
 * @param {{ database: import('node:sqlite').DatabaseSync }} repository
 * @param {{ id: number, title: string, price?: number | null }[]} listings
 */
export function saveStreamListings(
  repository,
  listings,
  at = new Date(),
  {
    phrases = /** @type {{ words: string[] }[]} */ ([]),
    authors = /** @type {Set<string> | null} */ (null),
    blocked = /** @type {((words: string[]) => boolean) | undefined} */ (undefined),
    maxRows = STREAM_MAX_ROWS,
  } = {},
) {
  try {
    const database = repository.database;
    const covered = coverIndex(phrases);
    const insert = database.prepare(
      'INSERT OR IGNORE INTO stream_listings(item_id,cluster_key,phrase,title,price,seen_at) VALUES(?,?,?,?,?,?)',
    );
    const work = () => {
      let added = 0;
      for (const row of listings) {
        const cluster = row.title.trim() ? clusterOf(row.title, authors) : null;
        if (!cluster || covered(row.title) || blocked?.(cluster.words)) continue;
        added += Number(
          insert.run(
            row.id,
            cluster.key,
            cluster.surface,
            row.title.slice(0, 500),
            row.price ?? null,
            at.toISOString(),
          ).changes,
        );
      }
      database
        .prepare('DELETE FROM stream_listings WHERE seen_at<?')
        .run(new Date(at.getTime() - STREAM_RETENTION_DAYS * 86_400_000).toISOString());
      const count = Number(database.prepare('SELECT count(*) AS n FROM stream_listings').get()?.n);
      if (count > maxRows)
        database
          .prepare(
            'DELETE FROM stream_listings WHERE item_id IN (SELECT item_id FROM stream_listings ORDER BY seen_at DESC, item_id DESC LIMIT -1 OFFSET ?)',
          )
          .run(maxRows);
      return added;
    };
    const tx = /** @type {any} */ (repository).transaction;
    return typeof tx === 'function' ? tx.call(repository, work) : work();
  } catch {
    return 0;
  }
}

/** @param {{ database: import('node:sqlite').DatabaseSync }} repository @returns {number[]} */
function loadSeen(repository) {
  try {
    const row = repository.database
      .prepare('SELECT value_json FROM app_preferences WHERE key=?')
      .get(SEEN_KEY);
    const data = row ? JSON.parse(String(row.value_json)) : [];
    return Array.isArray(data) ? data.filter(Number.isFinite) : [];
  } catch {
    return [];
  }
}

/** @param {{ database: import('node:sqlite').DatabaseSync }} repository @param {number[]} seen */
function saveSeen(repository, seen, at = new Date()) {
  repository.database
    .prepare(
      'INSERT INTO app_preferences(key,value_json,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,updated_at=excluded.updated_at',
    )
    .run(SEEN_KEY, JSON.stringify(seen), at.toISOString());
}

/**
 * One stream reading for the sniper: the new listings since the previous run and the catalogue
 * phrases they point at. `readPage(page)` gives the parsed listings of a stream page (through the
 * gate in the app; injected in tests). The remembered ids are saved only after a full reading.
 * `extra`: more phrases a listing may pick (the sniper's universe phrases).
 * @param {{ database: import('node:sqlite').DatabaseSync }} repository
 * @param {(page: number) => Promise<{ url: string, title: string }[]>} readPage
 */
export async function sniperStream(
  repository,
  readPage,
  { now = () => new Date(), extra = /** @type {string[]} */ ([]) } = {},
) {
  const read = await readStream(readPage, { seen: loadSeen(repository) });
  saveSeen(repository, read.seen, now());
  const catalogue = catalogPhrases(repository);
  saveStreamListings(repository, read.listings, now(), {
    phrases: [...catalogue, ...removedPhrases(repository)],
    blocked: removedBlocker(repository),
    authors: authorPairs(repository),
  });
  // The owner's universe phrases („Warhammer”) count too; a work's own phrase is longer, so it wins.
  const candidates = [...catalogue];
  const known = new Set(candidates.map((candidate) => fold(candidate.phrase)));
  for (const phrase of extra) {
    const words = fold(phrase)
      .split(' ')
      .filter((word) => word.length > 1);
    if (words.length && !known.has(fold(phrase))) candidates.push({ phrase, words });
  }
  return {
    phrases: streamPhrases(read.listings, candidates),
    listings: read.listings.length,
    pages: read.pages,
    caughtUp: read.caughtUp,
  };
}
