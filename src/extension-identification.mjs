// Read-only local identification. A seller's ISBN and a title suggestion are evidence, not assignments.
import { extractOfferISBN } from './isbn.mjs';
import { isbnKeys } from './isbn-normalization.mjs';
import { isbnOfferMarket } from './hunter.mjs';
import { looksLikeBundle } from './bundle-detection.mjs';
import {
  derivativeMarker,
  fold,
  rankCandidates,
  titleTokens,
  extractVolume,
} from './title-proposals.mjs';
import { marketValuations } from './market-valuation.mjs';

const LIVE = `NOT EXISTS (SELECT 1 FROM catalog_work_merges cm WHERE cm.source_id=w.id)
 AND NOT EXISTS (SELECT 1 FROM removed_works rw WHERE rw.work_id=w.id)`;

function authors(raw) {
  try {
    const value = JSON.parse(raw || '[]');
    return Array.isArray(value) ? value.filter((name) => typeof name === 'string') : [];
  } catch {
    return [];
  }
}

function candidate(row) {
  return {
    id: String(row.id),
    title: row.title,
    workTitle: row.workTitle,
    authors: authors(row.authors_json),
    publisher: row.publisher,
    publicationYear: row.publication_year,
    language: row.language,
  };
}

function valueSummary(value) {
  if (!value || value.estimate == null || value.confidence === 'none') return null;
  return {
    estimate: value.estimate,
    low: value.low,
    high: value.high,
    confidence: value.confidence,
    confidenceLabel: value.confidenceLabel,
    sold: value.sold,
    live: value.live,
  };
}

const select = `SELECT e.id,e.title,w.title AS workTitle,w.authors_json,e.publisher,e.publication_year,e.language
 FROM editions e JOIN works w ON w.id=e.work_id WHERE e.is_unknown=0 AND ${LIVE}`;

// Folded token index, shared across batches. SQLite's bookflip_fold preserves Polish accents,
// so the ASCII scoring tokens must not be used directly in LIKE predicates.
const directories = new WeakMap();
function titleDirectory(database, at) {
  const cached = directories.get(database);
  if (cached && at >= cached.at && at - cached.at < 60_000) return cached.index;
  const index = new Map();
  for (const row of database.prepare(select).all()) {
    const item = candidate(row);
    const words = new Set([...titleTokens(item.title), ...titleTokens(item.workTitle)]);
    for (const word of words) {
      if (word.length < 3) continue;
      if (!index.has(word)) index.set(word, []);
      index.get(word).push(item);
    }
  }
  directories.set(database, { at, index });
  return index;
}

export function identificationInput(query) {
  const title = query?.title ?? '';
  const isbnText = query?.isbnText ?? '';
  const id = query?.id;
  if (typeof id !== 'string' || !/^\d{1,20}$/.test(id)) return null;
  if (
    typeof title !== 'string' ||
    title.length > 250 ||
    typeof isbnText !== 'string' ||
    isbnText.length > 180
  )
    return null;
  return { id, title: title.trim(), isbnText: isbnText.trim() };
}

export function identifyListing(repository, input, at = Date.now()) {
  const { database } = repository;
  const title = input.title || '';
  const offerId = 'Vinted:' + input.id;
  const existing = database
    .prepare(
      `SELECT o.original_title, o.observed_isbn,
      EXISTS (SELECT 1 FROM offer_sets s WHERE s.offer_id=o.id AND s.dismissed_at IS NULL) AS isSet,
      EXISTS (SELECT 1 FROM offer_matches m WHERE m.offer_id=o.id AND m.status='active') AS matched
     FROM offers o WHERE o.id=? AND o.source='Vinted'`,
    )
    .get(offerId);
  if (existing?.isSet || looksLikeBundle(title) || looksLikeBundle(existing?.original_title))
    return { status: 'bundle', candidates: [] };
  if (existing?.matched && !input.cover) return { status: 'already_matched', candidates: [] };
  const effectiveTitle = title || existing?.original_title || '';
  const isbnEvidence = extractOfferISBN({
    title: effectiveTitle,
    description: input.isbnText || '',
    ...(existing?.observed_isbn && !input.cover ? { isbn: existing.observed_isbn } : {}),
  });
  if (isbnEvidence.reviewRequired || isbnEvidence.status === 'invalid')
    return { status: 'isbn_review', candidates: [], isbn: isbnEvidence.candidateIsbn };
  if (isbnEvidence.isbn) {
    const isbn = isbnEvidence.isbn;
    const rows = database
      .prepare(
        select +
          ` AND EXISTS (SELECT 1 FROM edition_identifiers i WHERE i.edition_id=e.id
        AND i.scheme IN ('isbn10','isbn13') AND i.normalized_value IN (SELECT value FROM json_each(?))) LIMIT 7`,
      )
      .all(JSON.stringify(isbnKeys(isbn)));
    if (rows.length === 1) {
      const match = candidate(rows[0]);
      const ranked = rankCandidates(effectiveTitle, [match]);
      if (
        effectiveTitle &&
        (!ranked.candidates.length ||
          ranked.candidates[0].score < 0.6 ||
          derivativeMarker(effectiveTitle, match.title))
      )
        return { status: 'isbn_review', isbn, candidates: [match] };
      // The listing might already be part of the unassigned ISBN market: do not use that fallback
      // for a stored offer. Only catalogue edition observations are used here.
      const value = valueSummary(
        marketValuations(database, 'edition', [match.id], at).get(match.id),
      );
      return { status: 'isbn_evidence', isbn, candidates: [{ ...match, value }] };
    }
    if (rows.length > 1)
      return { status: 'isbn_review', isbn, candidates: rows.slice(0, 5).map(candidate) };
    const market = existing ? null : isbnOfferMarket(database, isbn, at);
    return { status: 'isbn_unknown', isbn, candidates: [], value: valueSummary(market?.valuation) };
  }
  const tokens = titleTokens(effectiveTitle).filter((word) => word.length >= 3);
  if (!tokens.length || fold(effectiveTitle).length < 4)
    return { status: 'missing', candidates: [] };
  const index = titleDirectory(database, at);
  const hits = new Map();
  for (const word of tokens) {
    for (const item of index.get(word) ?? []) {
      hits.set(item.id, item);
      if (hits.size > 300) return { status: 'ambiguous', candidates: [] };
    }
  }
  const wanted = extractVolume(effectiveTitle);
  const pool = [...hits.values()].filter((item) => {
    const found = extractVolume(item.title);
    return (
      !derivativeMarker(effectiveTitle, item.title) &&
      (wanted == null || found == null || wanted === found)
    );
  });
  const ranked = rankCandidates(effectiveTitle, pool, { limit: pool.length });
  const plausible = ranked.candidates.filter((item) => item.score >= 0.75);
  if (!plausible.length) return { status: 'missing', candidates: [] };
  const best = plausible[0];
  const strong = plausible.filter((item) => item.score >= best.score - 0.15);
  const shortlist = strong.slice(0, 5);
  const values = marketValuations(
    database,
    'edition',
    shortlist.map((item) => item.id),
    at,
  );
  return {
    status: strong.length === 1 ? 'title_suggestion' : 'ambiguous',
    candidates: shortlist.map((item) => ({ ...item, value: valueSummary(values.get(item.id)) })),
    more: Math.max(0, strong.length - shortlist.length),
  };
}
