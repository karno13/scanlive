// @ts-check
// A scan of a broad one-word phrase ("Zabójca", "Legion") returns any book with that word. The
// resolver must not open a NEW work only because such a phrase found the listing: the book is held
// for review (the owner approves it if wanted). Joining a known work or edition is not affected.

import { currentUniverses, foldName } from './universes.mjs';

const ISBN_LIKE = /^97[89]\d{10}$|^\d{9}[\dx]$/;

/** @param {string} phrase @param {string[]} authors */
export function isTrustedPhrase(phrase, authors = []) {
  const folded = foldName(phrase);
  if (!folded) return true;
  if (ISBN_LIKE.test(folded.replace(/ /g, ''))) return true;
  if (folded.includes(' ')) return true;
  const authorWords = new Set(authors.flatMap((name) => foldName(name).split(' ')));
  if (authorWords.has(folded)) return true;
  // A universe name, publisher line or marker ("warhammer", "horus") is a deliberate phrase.
  return currentUniverses().some((universe) =>
    [universe.name, ...universe.names, ...universe.lines, ...universe.markers]
      .map(foldName)
      .some((term) => term && (term === folded || ` ${folded} `.includes(` ${term} `))),
  );
}

/**
 * The broad phrase that found the offer, when EVERY phrase of the offer is a broad one-word phrase;
 * null otherwise (also for an offer without phrases: category reads, streams, manual entries).
 * @param {{ database: any }} repository
 * @param {string | null} offerId
 * @param {string[]} authors
 */
export function broadPhraseOnly(repository, offerId, authors = []) {
  if (!offerId) return null;
  const phrases = repository.database
    .prepare('SELECT query FROM offer_queries WHERE offer_id=? ORDER BY position')
    .all(offerId)
    .map((row) => String(row.query ?? '').trim())
    .filter(Boolean);
  if (!phrases.length) return null;
  return phrases.some((phrase) => isTrustedPhrase(phrase, authors)) ? null : phrases[0];
}
