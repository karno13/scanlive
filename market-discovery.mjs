// @ts-check
// „Odkrywca rynku”: titles sellers list on Vinted (the stream, table stream_listings) that match no
// catalogue work, grouped into clusters so the owner sees what the market trades that the catalogue
// does not know. Titles only choose a phrase; nothing here is ISBN evidence or an assignment.
//
// Cluster = the first two significant words (any order, a crude stem: komiks = komiksy) of the main
// title (before a dash, colon or bracket), volume numbers, stop words, seller noise and words like
// „oficjalna” dropped; a leading author name (a pair of words of a catalogue author) is skipped, so
// the cluster is the title after it, never the bare name: „Harry Potter i Kamień Filozoficzny”
// and „Harry Potter tom 3” are one cluster, „Wiedźmin: Ostatnie życzenie” and „Wiedźmin Krew elfów”
// too. The key is worked out once, when the stream saves a listing (vinted-stream.mjs
// saveStreamListings), and only listings that match no catalogue phrase and no removed work's phrase
// (all its words in the title, like the stream does) and are no bundle are stored; at read the
// catalogue is checked again, because it may have grown since. The parser drops listings in foreign
// languages, so the figures are not the whole stream.
// The read is SQL first (GROUP BY cluster_key over the window, the biggest clusters), then prices and
// examples only for those clusters: on 250 000 rows it must not block the event loop.
// Ranking = listings in the window × median price: how often it is listed times what a copy costs, a
// proxy for the money flowing through that title (a plain count would put cheap school paperbacks
// first). It is a lead for the owner to look at, not a valuation.
import { fold, titleTokens } from './title-proposals.mjs';
import { learnedPhrases, sniperPhrase } from './market-index.mjs';

export const DISCOVERY_LIMIT = 50;
/** A cluster needs this many listings in the window to be shown. */
export const DISCOVERY_MIN_COUNT = 3;
/** The window of the discoverer, days (the stream keeps the same). */
export const DISCOVERY_DAYS = 21;
/** Clusters read in full (prices, examples) after the SQL grouping. */
const DISCOVERY_CANDIDATES = 300;
const DAY = 86_400_000;

// Bundles and school material: not one title, or not a resale target. Checked on the folded title.
const NOISE =
  /\b(zestaw|komplet|pakiet|paczka|lot|kolekcja|ksiazki|podrecznik|podreczniki|cwiczenia|zeszyt|lektura|lektury|matura|egzamin|klasa|klasy|szkola|szkolny|slownik|atlas|kalendarz|kolorowanka|puzzle|plyta|dvd|cd)\b/;

/** @param {number[]} sorted @param {number} q */
function quantile(sorted, q) {
  if (!sorted.length) return null;
  const position = (sorted.length - 1) * q;
  const low = Math.floor(position);
  const high = Math.ceil(position);
  return Math.round(sorted[low] + (sorted[high] - sorted[low]) * (position - low));
}

/** The part of a title before a dash, colon, bracket or comma: the seller's main title. @param {string} title */
function mainSegment(title) {
  return title.split(/\s[-–—|]\s|:|\(|\[|,|\.\s/)[0] || title;
}

// Words that describe an edition, not the title („Oficjalna księga kucharska”, „Kompletna saga”).
const DESCRIPTIVE = new Set([
  'oficjalna',
  'oficjalny',
  'oficjalne',
  'kompletna',
  'kompletny',
  'kompletne',
  'edycja',
  'kolekcjonerska',
  'kolekcjonerskie',
  'saga',
  'seria',
  'cykl',
]);

/**
 * A crude Polish stem: the first six letters of a longer word, so „komiks” and „komiksy”, „Wiedźmin”
 * and „Wiedźminie” meet. Keys and phrases are compared in this form.
 * @param {string} word folded
 */
export const stem = (word) => (word.length > 6 ? word.slice(0, 6) : word);

/** Significant words of a text, folded, no numbers and no descriptive words. @param {string} text */
function significant(text) {
  return titleTokens(text).filter((token) => !/^[0-9]+$/.test(token) && !DESCRIPTIVE.has(token));
}

/**
 * Every pair of words of every author name in the catalogue (folded, order ignored): a cluster
 * that is only a name („Andrzej Sapkowski”) is no title, the title words after it are.
 * @param {{ database: import('node:sqlite').DatabaseSync }} repository
 * @returns {Set<string>}
 */
export function authorPairs(repository) {
  /** @type {Set<string>} */
  const pairs = new Set();
  for (const row of repository.database
    .prepare('SELECT authors_json AS authors FROM works')
    .all()) {
    let names = [];
    try {
      names = JSON.parse(String(row.authors || '[]'));
    } catch {}
    for (const name of names) {
      const words = [
        ...new Set(
          fold(String(name))
            .split(' ')
            .filter((word) => word.length > 1 && !/^[0-9]+$/.test(word)),
        ),
      ];
      for (let i = 0; i < words.length; i++)
        for (let j = i + 1; j < words.length; j++) pairs.add([words[i], words[j]].sort().join(' '));
    }
  }
  return pairs;
}

/**
 * The words of a title without a leading author name: the title words after the name; one word is
 * joined with the surname („Rapsodia Sapkowski”), a bare name gives nothing.
 * @param {string[]} tokens @param {Set<string>} authors
 */
function withoutAuthor(tokens, authors) {
  for (let i = 0; i + 1 < tokens.length && i < 3; i++) {
    if (!authors.has([tokens[i], tokens[i + 1]].sort().join(' '))) continue;
    const rest = [...tokens.slice(0, i), ...tokens.slice(i + 2)];
    return rest.length >= 2 ? rest : rest.length === 1 ? [rest[0], tokens[i + 1]] : [];
  }
  return tokens;
}

/**
 * The cluster of a title: { key, words (stems), surface } or null when it has fewer than two
 * significant words or reads as a bundle. With `authors` (authorPairs) a leading author name is
 * skipped; when the main title is only a name, the part after the dash is used.
 * @param {string} title
 * @param {Set<string> | null} [authors]
 */
export function clusterOf(title, authors = null) {
  if (NOISE.test(fold(title))) return null;
  let tokens = significant(mainSegment(title));
  if (authors) {
    tokens = withoutAuthor(tokens, authors);
    if (tokens.length < 2) tokens = withoutAuthor(significant(title), authors);
  }
  if (tokens.length < 2) return null;
  const words = tokens.slice(0, 2).map(stem);
  if (words[0] === words[1]) return null;
  // The seller's own spelling of those words, in title order (diacritics, capitals).
  /** @type {string[]} */
  const surface = [];
  for (const raw of title.split(/\s+/)) {
    const clean = raw.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    const mine = stem(fold(clean));
    if (clean && words.includes(mine) && !surface.some((x) => stem(fold(x)) === mine))
      surface.push(clean);
    if (surface.length === 2) break;
  }
  // The key ignores word order: „Komiks Wiedźmin” and „Wiedźmin komiks” are one cluster.
  return {
    key: [...words].sort().join(' '),
    words,
    surface: surface.length === 2 ? surface.join(' ') : null,
  };
}

/**
 * A test for „this title already matches a known phrase” (every word of the phrase is a word of the
 * title). Phrases are indexed by their first word: a title checks only phrases starting with one of
 * its words.
 * @param {{ words: string[] }[]} phrases
 */
export function coverIndex(phrases) {
  /** @type {Map<string, { words: string[] }[]>} */
  const byWord = new Map();
  for (const phrase of phrases) {
    if (!phrase.words.length) continue;
    const list = byWord.get(phrase.words[0]) ?? [];
    list.push(phrase);
    byWord.set(phrase.words[0], list);
  }
  return (/** @type {string} */ title) => {
    const titleWords = new Set(fold(title).split(' ').filter(Boolean));
    for (const word of titleWords)
      for (const phrase of byWord.get(word) ?? [])
        if (phrase.words.every((w) => titleWords.has(w))) return true;
    return false;
  };
}

/**
 * @param {{ itemId: number, title: string, price: number | null, seenAt: string, clusterKey?: string, phrase?: string | null }[]} rows
 * Rows from the table carry their stored key and phrase; without them the cluster is worked out.
 * @param {{ phrases?: { words: string[] }[], blocked?: (words: string[]) => boolean, now?: number, limit?: number, minCount?: number }} [options]
 */
export function discoverClusters(
  rows,
  {
    phrases = [],
    blocked = undefined,
    now = Date.now(),
    limit = DISCOVERY_LIMIT,
    minCount = DISCOVERY_MIN_COUNT,
  } = {},
) {
  const covered = coverIndex(phrases);
  /** @type {Map<string, { key: string, rows: typeof rows, surfaces: Map<string, number> }>} */
  const clusters = new Map();
  let skipped = 0;
  for (const row of rows) {
    const computed = row.clusterKey ? null : clusterOf(row.title);
    const key = row.clusterKey ?? computed?.key;
    if (!key) continue;
    if (blocked?.(key.split(' ')) || covered(row.title)) {
      skipped += 1;
      continue;
    }
    const surface = row.clusterKey ? row.phrase : computed?.surface;
    const entry = clusters.get(key) ?? { key, rows: [], surfaces: new Map() };
    clusters.set(key, entry);
    entry.rows.push(row);
    if (surface) entry.surfaces.set(surface, (entry.surfaces.get(surface) ?? 0) + 1);
  }
  const out = [];
  for (const entry of clusters.values()) {
    const recent = entry.rows.filter((row) => now - Date.parse(row.seenAt) <= DISCOVERY_DAYS * DAY);
    if (recent.length < minCount) continue;
    const count7 = recent.filter((row) => now - Date.parse(row.seenAt) <= 7 * DAY).length;
    const prices = /** @type {number[]} */ (
      recent.map((row) => row.price).filter((price) => price != null && price < 1_000_000)
    ).sort((a, b) => a - b);
    const median = quantile(prices, 0.5);
    if (median == null) continue;
    const phrase =
      [...entry.surfaces].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0]?.[0] ??
      entry.key;
    const newest = [...recent].sort((a, b) => Date.parse(b.seenAt) - Date.parse(a.seenAt));
    out.push({
      phrase,
      key: entry.key,
      count7,
      count: recent.length,
      medianPrice: median,
      q1Price: quantile(prices, 0.25),
      q3Price: quantile(prices, 0.75),
      score: recent.length * median,
      examples: [...new Set(newest.map((row) => row.title))].slice(0, 3),
      links: newest.slice(0, 3).map((row) => `https://www.vinted.pl/items/${row.itemId}`),
    });
  }
  out.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
  return { clusters: out.slice(0, limit), total: out.length, covered: skipped };
}

/**
 * Every catalogue work (not removed, with an edition) as its sniper phrase and the folded words a
 * title must contain, when there are at least two. One-letter words are ignored („I”, „W”).
 * @param {{ database: import('node:sqlite').DatabaseSync }} repository
 */
export function catalogPhrases(repository) {
  const rows = repository.database
    .prepare(
      `SELECT w.id, w.title, w.authors_json AS authors FROM works w
       WHERE NOT EXISTS (SELECT 1 FROM removed_works r WHERE r.work_id=w.id)
         AND EXISTS (SELECT 1 FROM editions e WHERE e.work_id=w.id AND e.is_unknown=0)
       ORDER BY w.rowid`,
    )
    .all();
  /** @type {Map<string, { phrase: string, words: string[] }>} */
  const phrases = new Map();
  const learned = learnedPhrases(repository);
  for (const row of rows) {
    let authors = [];
    try {
      authors = JSON.parse(String(row.authors || '[]'));
    } catch {}
    const phrase = learned.get(String(row.id)) ?? sniperPhrase(String(row.title ?? ''), authors);
    const words = fold(phrase)
      .split(' ')
      .filter((word) => word.length > 1);
    // A one-word phrase (a work titled „Fantasy”, „Pakiet”, „Codex” with no author) matches any
    // listing that uses the word: live, 23.11, „Fantasy” fired on the first stream with a match.
    // Those works stay in the sniper rotation; the stream needs two words.
    if (words.length >= 2 && !phrases.has(fold(phrase)))
      phrases.set(fold(phrase), { phrase, words });
  }
  return [...phrases.values()];
}

/**
 * Phrases of the removed works: the owner chose not to follow them, so they are no discovery either.
 * @param {{ database: import('node:sqlite').DatabaseSync }} repository
 */
export function removedPhrases(repository) {
  const removed = repository.database
    .prepare(
      `SELECT w.title, w.authors_json AS authors FROM removed_works r JOIN works w ON w.id=r.work_id`,
    )
    .all();
  /** @type {{ phrase: string, words: string[] }[]} */
  const out = [];
  for (const row of removed) {
    let authors = [];
    try {
      authors = JSON.parse(String(row.authors || '[]'));
    } catch {}
    const phrase = sniperPhrase(String(row.title ?? ''), authors);
    const words = fold(phrase)
      .split(' ')
      .filter((word) => word.length > 1);
    if (words.length >= 2) out.push({ phrase, words });
  }
  return out;
}

/**
 * The reverse of coverIndex for removed works: true when every word of a cluster or phrase (folded,
 * no stop words) is among the words of the title and authors of some removed work. A removed
 * „Harry Potter i Kamień Filozoficzny” blocks the cluster „harry potter” too, which its full phrase
 * (all four words) would not. Stops the discoverer and the sniper's trial phrases from bringing back
 * what the owner removed.
 * @param {{ database: import('node:sqlite').DatabaseSync }} repository
 * @returns {(words: string[]) => boolean}
 */
export function removedBlocker(repository) {
  const rows = repository.database
    .prepare(
      `SELECT w.title, w.authors_json AS authors FROM removed_works r JOIN works w ON w.id=r.work_id`,
    )
    .all();
  /** @type {Map<string, Set<string>[]>} */
  const byWord = new Map();
  for (const row of rows) {
    let authors = [];
    try {
      authors = JSON.parse(String(row.authors || '[]'));
    } catch {}
    const set = new Set(titleTokens(`${row.title ?? ''} ${authors.join(' ')}`).map(stem));
    for (const word of set) {
      const list = byWord.get(word) ?? [];
      list.push(set);
      byWord.set(word, list);
    }
  }
  return (words) =>
    words.length > 0 &&
    (byWord.get(words[0]) ?? []).some((set) => words.every((word) => set.has(word)));
}

/**
 * @param {{ database: import('node:sqlite').DatabaseSync }} repository
 * @param {{ now?: number, limit?: number }} [options]
 */
export function marketDiscovery(repository, { now = Date.now(), limit = DISCOVERY_LIMIT } = {}) {
  const database = repository.database;
  const since = new Date(now - DISCOVERY_DAYS * DAY).toISOString();
  const total = Number(database.prepare('SELECT count(*) AS n FROM stream_listings').get()?.n);
  // 1. The biggest clusters of the window, grouped by the database.
  const keys = database
    .prepare(
      `SELECT cluster_key AS key FROM stream_listings WHERE seen_at>=?
       GROUP BY cluster_key HAVING count(*)>=? ORDER BY count(*) DESC, cluster_key LIMIT ?`,
    )
    .all(since, DISCOVERY_MIN_COUNT, DISCOVERY_CANDIDATES)
    .map((row) => String(row.key));
  // 2. Prices and examples only for those.
  const rows = keys.length
    ? database
        .prepare(
          `SELECT item_id AS itemId, cluster_key AS clusterKey, phrase, title, price, seen_at AS seenAt
           FROM stream_listings
           WHERE seen_at>=? AND cluster_key IN (SELECT value FROM json_each(?))`,
        )
        .all(since, JSON.stringify(keys))
        .map((row) => ({
          itemId: Number(row.itemId),
          clusterKey: String(row.clusterKey),
          phrase: row.phrase == null ? null : String(row.phrase),
          title: String(row.title),
          price: row.price == null ? null : Number(row.price),
          seenAt: String(row.seenAt),
        }))
    : [];
  // The catalogue may have grown since the listings were saved: covered ones drop out here.
  const result = discoverClusters(rows, {
    phrases: [...catalogPhrases(repository), ...removedPhrases(repository)],
    blocked: removedBlocker(repository),
    now,
    limit,
  });
  return { listings: total, days: DISCOVERY_DAYS, ...result };
}

/**
 * Works the cluster key and phrase of every stored listing out again with the current rule (once,
 * from startup-jobs.mjs, after the rule changed); a listing that no longer has a cluster is dropped.
 * @param {{ database: import('node:sqlite').DatabaseSync }} repository
 */
export function reclusterListings(repository) {
  const database = repository.database;
  const authors = authorPairs(repository);
  const update = database.prepare(
    'UPDATE stream_listings SET cluster_key=?, phrase=? WHERE item_id=?',
  );
  const drop = database.prepare('DELETE FROM stream_listings WHERE item_id=?');
  let changed = 0;
  let dropped = 0;
  for (const row of database
    .prepare('SELECT item_id AS id, title, cluster_key AS key, phrase FROM stream_listings')
    .all()) {
    const cluster = clusterOf(String(row.title), authors);
    if (!cluster) {
      drop.run(row.id);
      dropped += 1;
    } else if (cluster.key !== row.key || cluster.surface !== (row.phrase ?? null)) {
      update.run(cluster.key, cluster.surface, row.id);
      changed += 1;
    }
  }
  return { changed, dropped };
}
