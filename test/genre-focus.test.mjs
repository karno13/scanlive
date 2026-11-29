import assert from 'node:assert/strict';
import test from 'node:test';

import {
  applyGenreFocus,
  genreFocusStatus,
  genresInFocus,
  restoreGenreFocus,
  schoolTitle,
  worksOutsideFocus,
} from '../genre-focus.mjs';
import { restoreCatalogWork } from '../catalog-removal.mjs';
import { genreFocusText } from '../app/views/genre-focus.js';
import { SqliteCatalogRepository } from '../sqlite-catalog-repository.mjs';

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
    assert.deepEqual(applyGenreFocus(repository, { now }), { removedNow: 3, removed: 3, kept: 0 });
    assert.deepEqual(visible(repository), ['a-fantasy', 'd-unknown', 'f-author', 'g-label']);
    assert.deepEqual(
      applyGenreFocus(repository, { now }).removedNow,
      0,
      'a second pass changes nothing',
    );
    // The owner restores one: it is never removed again.
    restoreCatalogWork(repository, 'c-crime', { now });
    assert.deepEqual(applyGenreFocus(repository, { now }), { removedNow: 0, removed: 2, kept: 1 });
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
