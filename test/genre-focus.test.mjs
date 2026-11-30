import assert from 'node:assert/strict';
import test from 'node:test';

import {
  applyGenreFocus,
  genreFocusStatus,
  genresInFocus,
  restoreGenreFocus,
  schoolTitle,
  worksOutsideFocus,
} from '../src/genre-focus.mjs';
import { restoreCatalogWork } from '../src/catalog-removal.mjs';
import { genreFocusText } from '../app/views/genre-focus.js';
import { SqliteCatalogRepository } from '../src/sqlite-catalog-repository.mjs';

const AT = '2026-11-29T20:00:00.000Z';
const now = () => new Date(AT);

function work(repository, id, title, { genres = [], authors = [] } = {}) {
  const db = repository.database;
  db.prepare(
    'INSERT INTO works(id,title,normalized_title,authors_json,created_at,updated_at) VALUES(?,?,?,?,?,?)',
  ).run(id, title, title.toLowerCase(), JSON.stringify(authors), AT, AT);
  db.prepare(
    'INSERT INTO editions(id,work_id,title,genres_json,created_at,updated_at) VALUES(?,?,?,?,?,?)',
  ).run(`e-${id}`, id, title, JSON.stringify(genres), AT, AT);
}

const visible = (repository) =>
  repository.database
    .prepare(
      'SELECT id FROM works w WHERE NOT EXISTS (SELECT 1 FROM removed_works r WHERE r.work_id=w.id) ORDER BY id',
    )
    .all()
    .map((row) => row.id);

test('the focus genres and school titles', () => {
  assert.equal(genresInFocus(['Powieść amerykańska', 'Fantasy']), true);
  assert.equal(genresInFocus(['Science fiction']), true);
  assert.equal(genresInFocus(['Fantastyka']), true);
  assert.equal(genresInFocus(['Podręcznik', 'Kryminał']), false);
  assert.equal(schoolTitle('Matematyka 8 : egzamin ósmoklasisty'), true);
  assert.equal(schoolTitle('Biologia : klasa 3'), true);
  assert.equal(schoolTitle('Encyklopedia Star Wars'), false);
  assert.equal(schoolTitle('Ostatnie życzenie'), false);
});

test('works outside fantasy and SF are removed the reversible way; unknown, protected and fantasy authors stay', () => {
  const repository = new SqliteCatalogRepository(':memory:');
  try {
    work(repository, 'a-fantasy', 'Ostatnie życzenie', {
      genres: ['Fantasy'],
      authors: ['Andrzej Sapkowski'],
    });
    work(repository, 'b-school', 'Język polski 2 : podręcznik', { genres: ['Podręcznik'] });
    work(repository, 'c-crime', 'Studium w szkarłacie', { genres: ['Kryminał'] });
    work(repository, 'd-unknown', 'Wojny dusz');
    work(repository, 'e-exam', 'Repetytorium ósmoklasisty');
    work(repository, 'f-author', 'Rozmowy', { genres: ['Wywiad'], authors: ['Andrzej Sapkowski'] });
    work(repository, 'g-label', 'Książka kucharska', { genres: ['Książka kucharska'] });
    repository.database
      .prepare('INSERT INTO work_labels(work_id,label,normalized_label,created_at) VALUES(?,?,?,?)')
      .run('g-label', 'Moje', 'moje', AT);
    assert.deepEqual(
      worksOutsideFocus(repository).map((item) => item.workId),
      ['b-school', 'c-crime', 'e-exam'],
    );
    assert.deepEqual(applyGenreFocus(repository, { now }), {
      removedNow: 3,
      removed: 3,
      kept: 0,
      queueRejected: 0,
    });
    assert.deepEqual(visible(repository), ['a-fantasy', 'd-unknown', 'f-author', 'g-label']);
    assert.deepEqual(
      applyGenreFocus(repository, { now }).removedNow,
      0,
      'a second pass changes nothing',
    );
    // The owner restores one: it is never removed again.
    restoreCatalogWork(repository, 'c-crime', { now });
    assert.deepEqual(applyGenreFocus(repository, { now }), {
      removedNow: 0,
      removed: 2,
      kept: 1,
      queueRejected: 0,
    });
    assert.ok(visible(repository).includes('c-crime'));
    // Tests run with BOOKFLIP_GENRE_FOCUS=0 (isolated-runtime.mjs): the status says so.
    assert.deepEqual(genreFocusStatus(repository), { enabled: false, removed: 2, kept: 1 });
    // „Przywróć wszystkie”: exactly the focus removals come back and stay.
    assert.deepEqual(restoreGenreFocus(repository, { now }), { restored: 2 });
    assert.equal(visible(repository).length, 7);
    assert.equal(applyGenreFocus(repository, { now }).removedNow, 0);
  } finally {
    repository.close();
  }
});

test('the card in Ustawienia says what the focus hid', () => {
  assert.match(
    genreFocusText({ enabled: true, removed: 1053, kept: 0 }),
    /Ukryte jako spoza fantastyki i SF: 1053 dzieła\./,
  );
  assert.match(
    genreFocusText({ enabled: true, removed: 5, kept: 2 }),
    /5 dzieł\..*2 przywróconych zostaje na stałe/,
  );
  assert.match(
    genreFocusText({ enabled: false, removed: 0, kept: 0 }),
    /Teraz nic nie jest ukryte\. Fokus jest wyłączony/,
  );
});

test('the queue: school offers waiting for a decision are rejected once; a reopened one stays in the queue', async () => {
  const { createProductionCatalog } = await import('../src/catalog-production.mjs');
  const { reopenReviewDecision } = await import('../src/api-routes.mjs');
  const { QUEUE_AUTHOR, rejectSchoolOffers } = await import('../src/genre-focus.mjs');
  const at = new Date('2026-11-29T10:00:00Z');
  const catalog = createProductionCatalog({
    databasePath: ':memory:',
    fetcher: async () => {
      throw new Error('NETWORK_NOT_EXPECTED');
    },
    now: () => at,
  });
  const repo = catalog.repository;
  try {
    catalog.ingestOffers(
      [
        {
          source: 'Vinted',
          url: 'https://www.vinted.pl/items/1-a',
          title: 'Zbiór zadań maturalnych Matematyka',
          price: 2000,
        },
        {
          source: 'Vinted',
          url: 'https://www.vinted.pl/items/2-b',
          title: 'Wilkołak: Podręcznik Gracza',
          price: 4000,
        },
        {
          source: 'Vinted',
          url: 'https://www.vinted.pl/items/3-c',
          title: 'Krew elfów',
          price: 2500,
        },
      ],
      at,
    );
    repo.database
      .prepare("UPDATE identification_jobs SET status='review_required', result_json='{}'")
      .run();
    const waiting = () =>
      repo.database
        .prepare(
          "SELECT o.original_title AS t FROM identification_jobs j JOIN offers o ON o.id=j.offer_id WHERE j.status='review_required' ORDER BY t",
        )
        .all()
        .map((row) => row.t);
    assert.deepEqual(rejectSchoolOffers(repo, { now: () => at }), { rejected: 1 });
    assert.deepEqual(waiting(), ['Krew elfów', 'Wilkołak: Podręcznik Gracza']);
    const decision = repo.database
      .prepare('SELECT id FROM review_decisions WHERE created_by=?')
      .get(QUEUE_AUTHOR);
    reopenReviewDecision(repo, decision.id);
    assert.equal(waiting().length, 3);
    assert.deepEqual(
      rejectSchoolOffers(repo, { now: () => at }),
      { rejected: 0 },
      'a reopened one is not rejected again',
    );
  } finally {
    repo.close();
  }
});
