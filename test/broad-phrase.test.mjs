import test from 'node:test';
import assert from 'node:assert/strict';
import { CatalogResolver } from '../src/catalog-resolver.mjs';
import { SqliteCatalogRepository } from '../src/sqlite-catalog-repository.mjs';
import { payloadHash } from '../src/metadata-record.mjs';

const isbn = '9780306406157';
function record(title, authors) {
  const payload = { id: 'bn-1' };
  return {
    source: 'bn',
    externalRecordId: 'bn-1',
    workExternalId: null,
    isbn13: isbn,
    isbn10: null,
    title,
    authors,
    publisher: null,
    publicationYear: 2019,
    language: null,
    binding: null,
    materialType: 'book',
    sourceUrl: 'https://example.test',
    fetchedAt: '2026-11-01T00:00:00Z',
    payload,
    payloadHash: payloadHash(payload),
  };
}
const lookup = (title, authors) => async () => ({
  bn: { status: 'found', records: [record(title, authors)] },
  openLibrary: { status: 'not_found', records: [] },
  comparison: { status: 'single_source', conflicts: [] },
});

function setup(repo, { listing, queries }) {
  const offer = repo.upsertOffer({
    source: 'test',
    normalizedUrl: 'https://example.test/' + encodeURIComponent(listing),
    originalTitle: listing,
    observedIsbn: isbn,
    matchedQueries: queries,
  });
  repo.putMetadataEvidence({
    id: 'ev-' + offer.id,
    offerId: offer.id,
    fieldName: 'isbn',
    value: isbn,
    classification: 'structured',
    sourceType: 'scanner:test',
    observedAt: new Date('2026-11-01T00:00:00Z'),
  });
  return offer;
}
async function run({ listing, queries, title, authors, prepare }) {
  const repo = new SqliteCatalogRepository(':memory:');
  try {
    prepare?.(repo);
    const offer = setup(repo, { listing, queries });
    const result = await new CatalogResolver({
      repository: repo,
      lookupMetadata: lookup(title, authors),
    }).resolve({ offerId: offer.id });
    return { result, works: repo.counts().works };
  } finally {
    repo.close();
  }
}

test('a new work found only by the broad phrase "Zabójca" waits for review', async () => {
  const { result, works } = await run({
    listing: 'Cukier, cichy zabójca',
    queries: ['Zabójca'],
    title: 'Cukier, cichy zabójca',
    authors: ['Jan Kowalski'],
  });
  assert.equal(result.decision, 'review_required');
  assert.deepEqual(result.reason, ['broad_phrase_new_work']);
  assert.equal(result.phrase, 'Zabójca');
  assert.equal(result.candidate.isbn, isbn);
  assert.equal(works, 0);
});

test('a universe phrase ("Warhammer") still creates the work', async () => {
  const { result, works } = await run({
    listing: 'Warhammer Posłaniec śmierci',
    queries: ['Warhammer'],
    title: 'Posłaniec śmierci',
    authors: ['Dan Abnett'],
  });
  assert.equal(result.decision, 'created_work_and_edition');
  assert.equal(works, 1);
});

test('a one-word phrase that is the author surname is trusted', async () => {
  const { result } = await run({
    listing: 'Salvatore Nowy dom',
    queries: ['salvatore'],
    title: 'Nowy dom',
    authors: ['R. A. Salvatore'],
  });
  assert.equal(result.decision, 'created_work_and_edition');
});

test('a two-word phrase and an offer without phrases still create the work', async () => {
  const two = await run({
    listing: 'Cichy zabójca',
    queries: ['cichy zabójca'],
    title: 'Cichy zabójca',
    authors: ['Jan Kowalski'],
  });
  assert.equal(two.result.decision, 'created_work_and_edition');
  const none = await run({
    listing: 'Cichy zabójca',
    queries: [],
    title: 'Cichy zabójca',
    authors: ['Jan Kowalski'],
  });
  assert.equal(none.result.decision, 'created_work_and_edition');
});

test('one trusted phrase among broad ones is enough', async () => {
  const { result } = await run({
    listing: 'Cichy zabójca',
    queries: ['zabójca', 'cichy zabójca'],
    title: 'Cichy zabójca',
    authors: ['Jan Kowalski'],
  });
  assert.equal(result.decision, 'created_work_and_edition');
});

test('a known edition is still matched under a broad phrase', async () => {
  const { result, works } = await run({
    listing: 'Cichy zabójca',
    queries: ['Zabójca'],
    title: 'Cichy zabójca',
    authors: ['Jan Kowalski'],
    prepare(repo) {
      const work = repo.createWork({ title: 'Cichy zabójca', authors: ['Jan Kowalski'] });
      const edition = repo.createEdition({ workId: work.id, title: 'Cichy zabójca' });
      repo.attachIdentifier(edition.id, 'isbn13', isbn, { source: 'test' });
    },
  });
  assert.equal(result.decision, 'matched_existing');
  assert.equal(works, 1);
});

test('the operator confirming the ISBN in review creates the work despite the broad phrase', async () => {
  const repo = new SqliteCatalogRepository(':memory:');
  try {
    const offer = setup(repo, {
      listing: 'Cukier, cichy zabójca',
      queries: ['Zabójca'],
    });
    const result = await new CatalogResolver({
      repository: repo,
      lookupMetadata: lookup('Cukier, cichy zabójca', ['Jan Kowalski']),
    }).resolve({
      offerId: offer.id,
      evidence: {
        status: 'valid',
        values: [isbn],
        candidateIsbn: isbn,
        isbn,
        classification: 'structured',
        autoAssignable: true,
        observations: [
          { value: isbn, classification: 'structured', valid: true, source: 'review:operator' },
        ],
      },
    });
    assert.equal(result.decision, 'created_work_and_edition');
  } finally {
    repo.close();
  }
});
