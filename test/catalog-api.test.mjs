import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getCatalogEdition,
  getCatalogOffer,
  getCatalogWork,
  listCatalogOffers,
  listCatalogWorks,
} from '../src/catalog-api.mjs';
import { decideIdentificationJob, listIdentificationJobs } from '../src/review-queue.mjs';
import {
  rejectRepeatsOfRejectedOffers,
  undoUnconfirmedRepeatRejections,
} from '../src/rejected-offers.mjs';
import { SqliteCatalogRepository } from '../src/sqlite-catalog-repository.mjs';

const at = new Date('2026-10-31T10:00:00.000Z');
function fixture() {
  let id = 0;
  const repository = new SqliteCatalogRepository(':memory:', {
    now: () => at,
    idFactory: () => `id-${++id}`,
  });
  const work = repository.createWork({
    id: 'work-1',
    legacyId: 'book-1',
    title: 'Solaris',
    authors: ['Stanislaw Lem'],
    verificationStatus: 'manual',
  });
  const edition = repository.createEdition({
    id: 'edition-1',
    workId: work.id,
    title: 'Solaris',
    publisher: 'WL',
    publicationYear: 2021,
    language: 'pl',
    verificationStatus: 'manual',
  });
  repository.attachIdentifier(edition.id, 'isbn13', '9780306406157', {
    source: 'test',
    verificationStatus: 'manual',
  });
  repository.upsertOffer({
    id: 'offer-1',
    source: 'fixture',
    normalizedUrl: 'https://example.test/1',
    originalTitle: 'Solaris Lem',
    currentPrice: 2500,
    observedIsbn: '9780306406157',
    lastSeenAt: at.toISOString(),
  });
  repository.appendPriceObservation('offer-1', 2600, new Date('2026-10-30T10:00:00Z'));
  repository.appendPriceObservation('offer-1', 2500, at);
  repository.putMetadataEvidence({
    id: 'evidence-1',
    offerId: 'offer-1',
    fieldName: 'isbn',
    value: '9780306406157',
    classification: 'structured',
    sourceType: 'fixture',
    observedAt: at,
  });
  const job = repository.putIdentificationJob({
    id: 'job-1',
    offerId: 'offer-1',
    status: 'review_required',
    at,
  });
  return { repository, work, edition, job };
}

test('catalog API read model exposes works, editions, offers and review evidence', () => {
  const { repository } = fixture();
  try {
    const works = listCatalogWorks(repository, { query: '978030' });
    assert.equal(works.total, 1);
    assert.equal(works.items[0].editionCount, 1);
    assert.equal(works.items[0].editions[0].identifiers[0].value, '9780306406157');
    assert.equal(getCatalogWork(repository, 'work-1').authors[0], 'Stanislaw Lem');
    assert.equal(getCatalogEdition(repository, 'edition-1').publisher, 'WL');
    assert.equal(
      listCatalogOffers(repository, { status: 'review' }).items[0].identification.status,
      'review_required',
    );
    const detail = getCatalogOffer(repository, 'offer-1');
    assert.equal(detail.priceHistory.length, 2);
    assert.equal(detail.evidence[0].classification, 'structured');
    assert.equal(listIdentificationJobs(repository, {}).total, 1);
  } finally {
    repository.close();
  }
});

test('manual review approval is atomic and protects the assignment', () => {
  const { repository } = fixture();
  try {
    const result = decideIdentificationJob(
      repository,
      'job-1',
      { action: 'approved', editionId: 'edition-1' },
      { now: () => at, idFactory: () => 'decision-1' },
    );
    assert.equal(result.job.status, 'completed');
    const detail = getCatalogOffer(repository, 'offer-1');
    assert.equal(detail.matches.at(-1).method, 'manual');
    assert.equal(detail.decisions[0].action, 'approved');
    assert.throws(
      () =>
        decideIdentificationJob(
          repository,
          'job-1',
          { action: 'not_book' },
          { now: () => new Date('2026-10-31T11:00:00Z') },
        ),
      /MANUAL_ASSIGNMENT_PROTECTED/,
    );
  } finally {
    repository.close();
  }
});

test('review rejection keeps the offer and records an immutable decision', () => {
  const { repository } = fixture();
  try {
    const result = decideIdentificationJob(
      repository,
      'job-1',
      { action: 'proposal_rejected', editionId: 'edition-1', reason: 'Inne wydanie' },
      { now: () => at, idFactory: () => 'decision-reject' },
    );
    assert.equal(result.job.status, 'review_required');
    const detail = getCatalogOffer(repository, 'offer-1');
    assert.equal(detail.matches[0].status, 'rejected');
    assert.equal(detail.decisions[0].reason, 'Inne wydanie');
    assert.throws(
      () => repository.database.prepare('DELETE FROM review_decisions').run(),
      /REVIEW_DECISIONS_IMMUTABLE/,
    );
  } finally {
    repository.close();
  }
});

test('catalog LIKE search treats % and _ as text, not wildcards', () => {
  const { repository } = fixture();
  try {
    assert.equal(listCatalogWorks(repository, { query: '%' }).total, 0);
    assert.equal(listCatalogWorks(repository, { query: '_' }).total, 0);
    assert.equal(listCatalogOffers(repository, { query: '%' }).total, 0);
    assert.equal(listCatalogOffers(repository, { query: '_' }).total, 0);
    assert.equal(listCatalogWorks(repository, { query: 'sol' }).total, 1);
    assert.equal(listCatalogOffers(repository, { query: 'solar' }).total, 1);
    repository.createWork({
      id: 'special',
      title: '100% Warszawa_42',
      verificationStatus: 'manual',
    });
    assert.equal(listCatalogWorks(repository, { query: '%' }).total, 1);
    assert.equal(listCatalogWorks(repository, { query: '_42' }).total, 1);
  } finally {
    repository.close();
  }
});

test('SQLite global offer and review search matches source outside first page', () => {
  const { repository } = fixture();
  try {
    for (let i = 0; i < 260; i++)
      repository.upsertOffer({
        id: 'bulk-' + i,
        source: 'fixture',
        normalizedUrl: 'https://example.test/bulk/' + i,
        originalTitle: 'Other title ' + i,
        currentPrice: 100 + i,
        lastSeenAt: at.toISOString(),
      });
    repository.upsertOffer({
      id: 'search-target',
      source: 'RareSource',
      normalizedUrl: 'https://example.test/search-target',
      originalTitle: 'Special edition',
      currentPrice: 900,
      lastSeenAt: at.toISOString(),
    });
    repository.putIdentificationJob({ offerId: 'search-target', status: 'review_required', at });
    const offers = listCatalogOffers(repository, { query: 'raresource', limit: 25, offset: 0 });
    assert.equal(offers.total, 1);
    assert.equal(offers.items[0].id, 'search-target');
    const jobs = listIdentificationJobs(repository, { query: 'raresource' });
    assert.equal(jobs.total, 1);
    assert.equal(jobs.items[0].offerId, 'search-target');
    assert.equal(listCatalogOffers(repository, { query: '%' }).total, 0);
  } finally {
    repository.close();
  }
});

test('offer sorts and review filters work across the entire SQLite catalogue', () => {
  const { repository } = fixture();
  try {
    repository.upsertOffer({
      id: 'cheap',
      source: 'OtherSource',
      normalizedUrl: 'https://example.test/cheap',
      originalTitle: 'Cheap edition',
      currentPrice: 99,
      lastSeenAt: at.toISOString(),
    });
    repository.upsertOffer({
      id: 'expensive',
      source: 'AnotherSource',
      normalizedUrl: 'https://example.test/expensive',
      originalTitle: 'Expensive edition',
      currentPrice: 9000,
      lastSeenAt: at.toISOString(),
    });
    repository.putIdentificationJob({ offerId: 'cheap', status: 'review_required', at });
    const asc = listCatalogOffers(repository, { sort: 'price-asc' }).items;
    assert.equal(asc[0].id, 'cheap');
    assert.equal(listCatalogOffers(repository, { sort: 'price-desc' }).items[0].id, 'expensive');
    assert.equal(listCatalogOffers(repository, { source: 'OtherSource' }).total, 1);
    assert.equal(
      listIdentificationJobs(repository, { isbn: 'missing' }).items.some(
        (j) => j.offerId === 'cheap',
      ),
      true,
    );
    assert.equal(
      listIdentificationJobs(repository, { isbn: 'present' }).items.some(
        (j) => j.offerId === 'cheap',
      ),
      false,
    );
    assert.equal(
      listIdentificationJobs(repository, { source: 'OtherSource', isbn: 'missing' }).total,
      1,
    );
    assert.equal(
      listIdentificationJobs(repository, { query: '_', source: 'OtherSource' }).total,
      0,
    );
    assert.equal(listIdentificationJobs(repository, { sort: 'price' }).items[0].offerId, 'cheap');
  } finally {
    repository.close();
  }
});

test('offer pagination preserves unique offer identities and stable totals', () => {
  const { repository } = fixture();
  try {
    for (let i = 0; i < 6; i++) {
      repository.upsertOffer({
        id: 'page-' + i,
        source: 'fixture',
        normalizedUrl: 'https://example.test/page/' + i,
        originalTitle: 'Page ' + i,
        currentPrice: 100 + i,
        lastSeenAt: at.toISOString(),
      });
      repository.putIdentificationJob({
        id: 'page-job-' + i,
        offerId: 'page-' + i,
        status: 'review_required',
        at,
      });
    }
    const first = listCatalogOffers(repository, { limit: 3, offset: 0 });
    const second = listCatalogOffers(repository, { limit: 3, offset: 3 });
    const third = listCatalogOffers(repository, { limit: 3, offset: 6 });
    const ids = [...first.items, ...second.items, ...third.items].map((row) => row.id);
    assert.equal(first.total, 7);
    assert.equal(second.total, 7);
    assert.equal(third.total, 7);
    assert.equal(ids.length, 7);
    assert.equal(new Set(ids).size, ids.length);
  } finally {
    repository.close();
  }
});

test('language exclusion completes review without classifying the offer as a non-book', () => {
  const { repository } = fixture();
  try {
    const result = decideIdentificationJob(
      repository,
      'job-1',
      { action: 'excluded', reason: 'Niewłaściwy język' },
      { now: () => at, idFactory: () => 'decision-excluded' },
    );
    assert.equal(result.job.status, 'completed');
    const detail = getCatalogOffer(repository, 'offer-1');
    assert.equal(detail.decisions[0].action, 'excluded');
    assert.equal(detail.decisions[0].reason, 'Niewłaściwy język');
    assert.equal(
      listIdentificationJobs(repository, { status: 'review_required' }).items.some(
        (row) => row.id === 'job-1',
      ),
      false,
    );
  } finally {
    repository.close();
  }
});

test('offer sort order applies before SQLite pagination for every direction', () => {
  const { repository } = fixture();
  try {
    repository.upsertOffer({
      id: 'alpha',
      source: 'Zed',
      normalizedUrl: 'https://example.test/a',
      originalTitle: 'Alpha',
      currentPrice: 100,
      lastSeenAt: '2026-10-29T10:00:00.000Z',
    });
    repository.upsertOffer({
      id: 'zulu',
      source: 'Able',
      normalizedUrl: 'https://example.test/z',
      originalTitle: 'Zulu',
      currentPrice: 500,
      lastSeenAt: '2026-11-01T10:00:00.000Z',
    });
    const cases = [
      ['oldest', ['alpha', 'offer-1', 'zulu']],
      ['newest', ['zulu', 'offer-1', 'alpha']],
      ['title', ['alpha', 'offer-1', 'zulu']],
      ['title-desc', ['zulu', 'offer-1', 'alpha']],
      ['source', ['zulu', 'offer-1', 'alpha']],
      ['source-desc', ['alpha', 'offer-1', 'zulu']],
      ['price-asc', ['alpha', 'zulu', 'offer-1']],
      ['price-desc', ['offer-1', 'zulu', 'alpha']],
    ];
    for (const [sort, expected] of cases) {
      const pages = [0, 1, 2].map((offset) =>
        listCatalogOffers(repository, { sort, limit: 1, offset }),
      );
      assert.deepEqual(
        pages.map((page) => page.items[0].id),
        expected,
        sort,
      );
      assert.ok(
        pages.every((page) => page.total === 3),
        sort,
      );
    }
  } finally {
    repository.close();
  }
});

test("the owner's own rejection from Oferty detaches even a manual assignment; nothing else does", () => {
  const { repository } = fixture();
  try {
    decideIdentificationJob(
      repository,
      'job-1',
      { action: 'approved', editionId: 'edition-1' },
      { now: () => at, idFactory: () => 'decision-1' },
    );
    const later = { now: () => new Date('2026-10-31T11:00:00Z'), idFactory: () => 'decision-2' };
    // fromOffers counts only for a rejection, never to move a manual assignment elsewhere.
    assert.throws(
      () =>
        decideIdentificationJob(
          repository,
          'job-1',
          { action: 'proposal_rejected', editionId: 'edition-1', fromOffers: true },
          later,
        ),
      /MANUAL_ASSIGNMENT_PROTECTED/,
    );
    const result = decideIdentificationJob(
      repository,
      'job-1',
      { action: 'excluded', reason: 'Odrzucono z listy ofert.', fromOffers: true },
      later,
    );
    assert.equal(result.decision.action, 'excluded');
    const detail = getCatalogOffer(repository, 'offer-1');
    assert.equal(
      detail.matches.find((item) => item.status === 'active'),
      undefined,
    );
    assert.equal(detail.decisions.at(-1).action, 'excluded');
  } finally {
    repository.close();
  }
});

test('a rejection from Oferty takes the other offers of the same ISBN, never manual ones or by title', () => {
  const { repository, edition } = fixture();
  try {
    const add = (id, extra = {}) =>
      repository.upsertOffer({
        id,
        source: 'fixture',
        normalizedUrl: `https://example.test/${id}`,
        originalTitle: 'Solaris Lem',
        currentPrice: 3000,
        observedIsbn: '9780306406157',
        lastSeenAt: at.toISOString(),
        ...extra,
      });
    const job = (id, offerId, status = 'review_required') =>
      repository.putIdentificationJob({ id, offerId, status, at });
    add('waiting');
    job('job-waiting', 'waiting');
    add('auto');
    job('job-auto', 'auto', 'completed');
    repository.assignOfferToEdition('auto', edition.id, {
      id: 'm-auto',
      method: 'structured_isbn',
      status: 'active',
    });
    add('manual');
    job('job-manual', 'manual', 'completed');
    repository.assignOfferToEdition('manual', edition.id, {
      id: 'm-manual',
      method: 'manual',
      status: 'active',
    });
    add('title-only', { observedIsbn: null, normalizedUrl: 'https://example.test/title-only' });
    job('job-title', 'title-only');
    const later = { now: () => new Date('2026-10-31T11:00:00Z'), idFactory: () => 'decision-x' };
    const result = decideIdentificationJob(
      repository,
      'job-1',
      { action: 'excluded', fromOffers: true },
      later,
    );
    assert.equal(result.decision.sameIsbnRejected, 2);
    const status = (id) =>
      repository.database.prepare('SELECT status FROM identification_jobs WHERE id=?').get(id)
        .status;
    const active = (offerId) =>
      repository.database
        .prepare("SELECT method FROM offer_matches WHERE offer_id=? AND status='active'")
        .get(offerId)?.method ?? null;
    assert.equal(status('job-waiting'), 'completed');
    assert.equal(active('auto'), null, 'an automatic assignment of the same ISBN is detached');
    assert.equal(active('manual'), 'manual', 'a manual assignment stays');
    assert.equal(status('job-title'), 'review_required', 'the same title without the ISBN stays');
    // A later listing of the ISBN is rejected by the usual repeat rule.
    add('later');
    job('job-later', 'later');
    rejectRepeatsOfRejectedOffers(repository, { now: () => new Date('2026-10-31T12:00:00Z') });
    assert.equal(status('job-later'), 'completed');
    // At start-up the ISBN repeats stay rejected.
    assert.equal(undoUnconfirmedRepeatRejections(repository).reopened, 0);
    assert.throws(
      () =>
        decideIdentificationJob(
          repository,
          'job-1',
          { action: 'excluded', fromOffers: true },
          {
            now: () => new Date('2026-10-31T12:00:00Z'),
            idFactory: () => 'decision-y',
          },
        ),
      /ALREADY_REJECTED/,
    );
    repository.database
      .prepare(
        "INSERT INTO offer_sets(offer_id, created_at, updated_at) VALUES('title-only', ?, ?)",
      )
      .run(at.toISOString(), at.toISOString());
    assert.throws(
      () =>
        decideIdentificationJob(
          repository,
          'job-title',
          { action: 'excluded', fromOffers: true },
          later,
        ),
      /OFFER_IS_SET/,
    );
  } finally {
    repository.close();
  }
});
