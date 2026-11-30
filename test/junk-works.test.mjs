import assert from 'node:assert/strict';
import test from 'node:test';

import { SqliteCatalogRepository } from '../src/sqlite-catalog-repository.mjs';
import { createLocalAppServer } from '../src/local-app.mjs';
import { setWorkLabels } from '../src/catalog-labels.mjs';
import { junkWorkCandidates } from '../src/junk-works.mjs';
import { listRemovedWorks } from '../src/catalog-removal.mjs';

/** A resolver-made work with one offer found by `queries`. */
function work(
  repo,
  key,
  { title, authors = ['Jan Kowalski'], queries, method = 'structured_isbn' },
) {
  repo.createWork({ id: `resolver_work_${key}`, title, authors });
  const edition = repo.createEdition({ id: `ed_${key}`, workId: `resolver_work_${key}`, title });
  const offer = repo.upsertOffer({
    id: `offer_${key}`,
    source: 'Vinted',
    normalizedUrl: `https://example.test/${key}`,
    originalTitle: title,
    matchedQueries: queries,
  });
  repo.assignOfferToEdition(offer.id, edition.id, { method, status: 'active' });
  return `resolver_work_${key}`;
}
function catalogue() {
  const repo = new SqliteCatalogRepository(':memory:');
  work(repo, 'junk', { title: 'Cukier, cichy zabójca', queries: ['Zabójca'] });
  work(repo, 'two', { title: 'Cichy zabójca', queries: ['cichy zabójca'] });
  work(repo, 'wh', { title: 'Posłaniec śmierci', authors: ['Dan Abnett'], queries: ['Warhammer'] });
  work(repo, 'author', { title: 'Nowy dom', authors: ['R. A. Salvatore'], queries: ['salvatore'] });
  work(repo, 'manual', { title: 'Zabójca z wyboru', queries: ['Zabójca'], method: 'manual' });
  work(repo, 'labelled', { title: 'Zabójca w etykiecie', queries: ['Zabójca'] });
  setWorkLabels(repo, 'resolver_work_labelled', ['Moje']);
  work(repo, 'mixed', { title: 'Mieszany', queries: ['Zabójca'] });
  repo.upsertOffer({
    id: 'offer_mixed2',
    source: 'Vinted',
    normalizedUrl: 'https://example.test/mixed2',
    originalTitle: 'Mieszany',
    matchedQueries: ['mieszany tytuł'],
  });
  repo.assignOfferToEdition('offer_mixed2', 'ed_mixed', { method: 'structured_isbn' });
  repo.upsertOffer({
    id: 'offer_nophrase',
    source: 'Antykwariat',
    normalizedUrl: 'https://example.test/np',
    originalTitle: 'Bez fraz',
    matchedQueries: [],
  });
  repo.createWork({ id: 'resolver_work_np', title: 'Bez fraz', authors: [] });
  repo.createEdition({ id: 'ed_np', workId: 'resolver_work_np', title: 'Bez fraz' });
  repo.assignOfferToEdition('offer_nophrase', 'ed_np', { method: 'structured_isbn' });
  return repo;
}

test('candidates: only works made solely by broad phrases and untouched by the owner', () => {
  const repo = catalogue();
  try {
    const items = junkWorkCandidates(repo);
    assert.deepEqual(
      items.map((item) => item.workId),
      ['resolver_work_junk'],
    );
    assert.equal(items[0].phrase, 'Zabójca');
    assert.equal(items[0].offers, 1);
  } finally {
    repo.close();
  }
});

test('junk works are removed in one request, reversibly; non-candidates are skipped', async () => {
  const repo = catalogue();
  const server = createLocalAppServer({ catalogProvider: () => ({ repository: repo }) });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(null)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const send = (method, path, body) =>
    fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', Origin: base },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  try {
    const listed = await (await send('GET', '/api/catalog/junk-works')).json();
    assert.deepEqual(
      listed.items.map((item) => item.workId),
      ['resolver_work_junk'],
    );
    assert.equal((await send('POST', '/api/catalog/junk-works/remove', {})).status, 400);
    const done = await (
      await send('POST', '/api/catalog/junk-works/remove', {
        workIds: ['resolver_work_junk', 'resolver_work_manual', 'resolver_work_wh'],
      })
    ).json();
    assert.deepEqual(
      done.removed.map((item) => item.workId),
      ['resolver_work_junk'],
    );
    assert.equal(done.skipped, 2);
    assert.deepEqual(
      listRemovedWorks(repo).map((item) => item.workId),
      ['resolver_work_junk'],
    );
    assert.equal(junkWorkCandidates(repo).length, 0);
    const restored = await send(
      'POST',
      '/api/catalog/removed-works/resolver_work_junk/restore',
      {},
    );
    assert.equal(restored.status, 200);
    assert.equal(junkWorkCandidates(repo).length, 1);
  } finally {
    server.close();
    repo.close();
  }
});
