// @ts-check
// „Odkrywca” v2: trial phrases in the sniper. The best clusters of market-discovery.mjs (titles the
// Vinted stream shows that the catalogue does not know) take one slot of the sniper batch, a newest
// scan of that phrase. What the offers carry on their listing page, the normal identification then
// does: an offer whose ISBN is unknown to the catalogue and found by BN, in Polish (or with free
// delivery), without a title conflict, creates the edition and the work (catalog-resolver.mjs
// #createCatalog); a manual assignment still wins. A cluster whose words all lie inside the title and
// authors of a removed work is no candidate (market-discovery.mjs removedBlocker), so the trials do
// not go looking for books the owner removed. Known limit, outside this module: the ordinary scan
// can still create a new work from an ISBN of another volume of a removed series (the resolver only
// skips removed works when it looks for a work to join). The trial phrase is never ISBN evidence.
// Memory (app_preferences, no table): per cluster the phrase, when the trials began, how many
// finished searches it had and when the last one was. Offers and assignments are counted from the
// offers themselves: those first seen since the first trial that list the phrase among their matched
// queries, and how many of them hold an active match. Three searches with no assignment (given the
// identification a couple of hours to finish) drop the phrase for 30 days; one with an assignment
// stays a candidate until its cluster leaves the discoverer (the catalogue now covers it).
import { fold } from './title-proposals.mjs';
import { clusterOf, marketDiscovery, removedBlocker, stem } from './market-discovery.mjs';
import { titleTokens } from './title-proposals.mjs';

const DAY = 86_400_000;
const HOUR = 3_600_000;
const KEY = 'sniper_trial_memory_v1';
const STATUS_KEY = 'sniper_trial_status_v1';
/** A cluster is a candidate from this many listings in the window and this median price (grosze). */
export const TRIAL_MIN_COUNT = 5;
export const TRIAL_MIN_MEDIAN = 2000;
/** Finished searches with no assignment before a phrase is dropped, and for how long. */
export const TRIAL_MAX_TRIES = 3;
export const TRIAL_DROP_DAYS = 30;
/** The identification of a search's offers gets this long before „no assignment” is believed. */
const SETTLE_MS = 2 * HOUR;
/** The same phrase is searched at most this often (one slot per run could else keep to one phrase). */
const GAP_MS = 6 * HOUR;
const FORGET_DAYS = 90;

/** @typedef {{ phrase: string, firstAt: string, lastAt: string, tries: number, droppedUntil?: string }} TrialMemory */

/** @param {{ database: any }} repository @returns {Map<string, TrialMemory>} */
export function readTrialMemory(repository) {
  /** @type {Map<string, TrialMemory>} */
  const memory = new Map();
  try {
    const row = repository.database
      .prepare('SELECT value_json FROM app_preferences WHERE key=?')
      .get(KEY);
    const saved = row ? JSON.parse(String(row.value_json)) : {};
    for (const [key, entry] of Object.entries(saved ?? {})) {
      const item = /** @type {any} */ (entry);
      if (!item?.phrase || !Number.isFinite(Date.parse(item.firstAt))) continue;
      memory.set(key, {
        phrase: String(item.phrase),
        firstAt: String(item.firstAt),
        lastAt: Number.isFinite(Date.parse(item.lastAt))
          ? String(item.lastAt)
          : String(item.firstAt),
        tries: Number.isInteger(item.tries) && item.tries > 0 ? item.tries : 0,
        ...(Number.isFinite(Date.parse(item.droppedUntil))
          ? { droppedUntil: String(item.droppedUntil) }
          : {}),
      });
    }
  } catch {}
  return memory;
}

/** @param {{ database: any }} repository @param {string} key @param {unknown} value @param {number} at */
function writePreference(repository, key, value, at) {
  repository.database
    .prepare(
      'INSERT INTO app_preferences(key,value_json,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,updated_at=excluded.updated_at',
    )
    .run(key, JSON.stringify(value), new Date(at).toISOString());
}

/**
 * What the trial phrases brought, for all of them at once: offers first seen since each phrase's
 * trials began that it found (offer_queries), how many hold an active match (the ISBN
 * identification's work) and how many still wait for identification (an open job).
 * @param {{ database: any }} repository @param {Map<string, TrialMemory>} entries
 */
export function trialYields(repository, entries) {
  /** @type {Map<string, { offers: number, assigned: number, open: number }>} */
  const out = new Map();
  if (!entries.size) return out;
  const byPhrase = new Map([...entries].map(([key, entry]) => [entry.phrase, { key, entry }]));
  const earliest = [...entries.values()].map((entry) => entry.firstAt).sort()[0];
  const rows = repository.database
    .prepare(
      `SELECT q.query AS query, o.first_seen_at AS firstSeen,
         EXISTS (SELECT 1 FROM offer_matches m WHERE m.offer_id=o.id AND m.status='active') AS assigned,
         EXISTS (SELECT 1 FROM identification_jobs j WHERE j.offer_id=o.id
                   AND j.status IN ('queued','retry_wait','running')) AS open
       FROM offer_queries q JOIN offers o ON o.id=q.offer_id
       WHERE q.query IN (SELECT value FROM json_each(?)) AND o.source='Vinted' AND o.first_seen_at>=?`,
    )
    .all(JSON.stringify([...byPhrase.keys()]), earliest);
  for (const { key } of byPhrase.values()) out.set(key, { offers: 0, assigned: 0, open: 0 });
  for (const row of rows) {
    const hit = byPhrase.get(String(row.query));
    if (!hit || String(row.firstSeen) < hit.entry.firstAt) continue;
    const total = /** @type {{ offers: number, assigned: number, open: number }} */ (
      out.get(hit.key)
    );
    total.offers += 1;
    total.assigned += Number(row.assigned) ? 1 : 0;
    total.open += Number(row.open) ? 1 : 0;
  }
  return out;
}

/**
 * Notes finished searches of trial phrases: the scan saved at or after `since` has an ok Vinted
 * result for the phrase. A phrase with no finished result (not searched, source failed) is no try.
 * @param {{ database: any }} repository
 * @param {{ phrase: string, key: string }[]} items
 * @param {{ since: string, at?: number }} options
 */
export function recordTrialSearches(repository, items, { since, at = Date.now() }) {
  if (!items.length) return;
  const wanted = new Set(items.map((item) => item.phrase));
  const finished = new Set();
  for (const row of repository.database
    .prepare('SELECT summary_json FROM scan_runs WHERE scanned_at>=?')
    .all(since)) {
    let results = [];
    try {
      results = JSON.parse(String(row.summary_json))?.context?.results ?? [];
    } catch {}
    for (const result of results)
      if (result?.source === 'Vinted' && result.status === 'ok' && wanted.has(result.query))
        finished.add(result.query);
  }
  const memory = readTrialMemory(repository);
  for (const [key, entry] of memory)
    if (
      at - Date.parse(entry.lastAt) > FORGET_DAYS * DAY &&
      !(Date.parse(entry.droppedUntil ?? '') > at)
    )
      memory.delete(key);
  for (const item of items) {
    if (!finished.has(item.phrase)) continue;
    const before = memory.get(item.key);
    memory.set(item.key, {
      ...(before ?? { phrase: item.phrase, firstAt: since }),
      lastAt: new Date(at).toISOString(),
      tries: (before?.tries ?? 0) + 1,
    });
  }
  writePreference(repository, KEY, Object.fromEntries(memory), at);
}

/**
 * The trial queue: candidate clusters, those due now (never tried first, then the longest ago) and
 * counts for the panel.
 * @param {{ database: any }} repository
 * @param {{ at?: number, allow?: (phrases: string[]) => string[], clusters?: any[] }} [options]
 *   `allow` drops switched-off phrases; `clusters` replaces the discoverer's list (tests).
 */
export function trialQueue(repository, { at = Date.now(), allow, clusters } = {}) {
  const found = clusters ?? marketDiscovery(repository, { now: at, limit: 100 }).clusters;
  const blocked = removedBlocker(repository);
  const candidates = found.filter(
    (cluster) =>
      !blocked(String(cluster.key).split(' ')) &&
      !blocked(titleTokens(cluster.phrase).map(stem)) &&
      cluster.count >= TRIAL_MIN_COUNT &&
      cluster.medianPrice >= TRIAL_MIN_MEDIAN &&
      fold(cluster.phrase)
        .split(' ')
        .filter((word) => word.length > 1).length >= 2,
  );
  const memory = readTrialMemory(repository);
  const yields = trialYields(
    repository,
    new Map(
      candidates
        .filter((c) => memory.has(c.key))
        .map((c) => [c.key, /** @type {TrialMemory} */ (memory.get(c.key))]),
    ),
  );
  let changed = false;
  let dropped = 0;
  let assigned = 0;
  let tried = 0;
  /** @type {{ phrase: string, key: string, at: number }[]} */
  const due = [];
  for (const cluster of candidates) {
    const entry = memory.get(cluster.key);
    if (!entry) {
      due.push({ phrase: cluster.phrase, key: cluster.key, at: -Infinity });
      continue;
    }
    tried++;
    if (Date.parse(entry.droppedUntil ?? '') > at) {
      dropped++;
      continue;
    }
    if (entry.droppedUntil) {
      // The 30 days are over: three more searches.
      delete entry.droppedUntil;
      entry.tries = 0;
      changed = true;
    }
    const yielded = yields.get(cluster.key) ?? { offers: 0, assigned: 0, open: 0 };
    assigned += yielded.assigned ? 1 : 0;
    if (entry.tries >= TRIAL_MAX_TRIES && !yielded.assigned) {
      // Not before its offers are identified: no open job, and a while after the last search.
      if (!yielded.open && at - Date.parse(entry.lastAt) >= SETTLE_MS) {
        entry.droppedUntil = new Date(at + TRIAL_DROP_DAYS * DAY).toISOString();
        changed = true;
        dropped++;
      }
      continue;
    }
    if (at - Date.parse(entry.lastAt) >= GAP_MS)
      due.push({ phrase: entry.phrase, key: cluster.key, at: Date.parse(entry.lastAt) });
  }
  if (changed) writePreference(repository, KEY, Object.fromEntries(memory), at);
  due.sort((a, b) => a.at - b.at);
  const allowed = allow ? new Set(allow(due.map((item) => item.phrase))) : null;
  return {
    total: candidates.length,
    tried,
    assigned,
    dropped,
    due: due
      .filter((item) => !allowed || allowed.has(item.phrase))
      .map(({ phrase, key }) => ({ phrase, key })),
  };
}

/** Adds `trial` to each discoverer cluster: how often it was tried, what it gave, until when dropped. */
export function withTrials(
  /** @type {{ database: any }} */ repository,
  /** @type {any} */ discovery,
  at = Date.now(),
) {
  const memory = readTrialMemory(repository);
  const yields = trialYields(
    repository,
    new Map(
      discovery.clusters
        .filter((/** @type {any} */ c) => memory.has(c.key))
        .map((/** @type {any} */ c) => [c.key, memory.get(c.key)]),
    ),
  );
  return {
    ...discovery,
    clusters: discovery.clusters.map((/** @type {any} */ cluster) => {
      const entry = memory.get(cluster.key);
      if (!entry) return { ...cluster, trial: null };
      const yielded = yields.get(cluster.key) ?? { offers: 0, assigned: 0 };
      const until = Date.parse(entry.droppedUntil ?? '');
      return {
        ...cluster,
        trial: {
          tries: entry.tries,
          offers: yielded.offers,
          assigned: yielded.assigned,
          droppedUntil: until > at ? entry.droppedUntil : null,
        },
      };
    }),
  };
}

/** The queue as the last sniper run saw it, for the panel. @param {{ database: any }} repository @param {{ total: number, tried: number, assigned: number, dropped: number }} queue @param {number} at */
export function saveTrialStatus(repository, queue, at) {
  writePreference(
    repository,
    STATUS_KEY,
    {
      candidates: queue.total,
      tried: queue.tried,
      assigned: queue.assigned,
      dropped: queue.dropped,
    },
    at,
  );
}

/** @param {{ database: any }} repository @returns {{ candidates: number, tried: number, assigned: number, dropped: number } | null} */
export function readTrialStatus(repository) {
  try {
    const row = repository.database
      .prepare('SELECT value_json FROM app_preferences WHERE key=?')
      .get(STATUS_KEY);
    const saved = row ? JSON.parse(String(row.value_json)) : null;
    if (!saved || !Number.isFinite(saved.candidates)) return null;
    return {
      candidates: Number(saved.candidates),
      tried: Number(saved.tried) || 0,
      assigned: Number(saved.assigned) || 0,
      dropped: Number(saved.dropped) || 0,
    };
  } catch {
    return null;
  }
}

/**
 * Moves the trial memory to the cluster keys of the current rule (market-discovery.mjs clusterOf, run
 * once with reclusterListings): an entry gets the key of its phrase; two entries meeting in one key
 * keep the later droppedUntil, the sum of tries and the earliest firstAt; one without a key is dropped.
 * @param {{ database: any }} repository @param {Set<string> | null} authors
 */
export function rekeyTrialMemory(repository, authors) {
  const memory = readTrialMemory(repository);
  /** @type {Map<string, TrialMemory>} */
  const next = new Map();
  for (const entry of memory.values()) {
    const key = clusterOf(entry.phrase, authors)?.key;
    if (!key) continue;
    const other = next.get(key);
    if (!other) {
      next.set(key, { ...entry });
      continue;
    }
    other.tries += entry.tries;
    if (entry.firstAt < other.firstAt) other.firstAt = entry.firstAt;
    if (entry.lastAt > other.lastAt) {
      other.lastAt = entry.lastAt;
      other.phrase = entry.phrase;
    }
    if (entry.droppedUntil && entry.droppedUntil > (other.droppedUntil ?? ''))
      other.droppedUntil = entry.droppedUntil;
  }
  const same = next.size === memory.size && [...next.keys()].every((key) => memory.has(key));
  if (!same) writePreference(repository, KEY, Object.fromEntries(next), Date.now());
  return { kept: next.size, dropped: memory.size - next.size };
}
