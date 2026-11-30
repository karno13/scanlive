import assert from 'node:assert/strict';
import test from 'node:test';

import { collectedWorkIds, setCollectionStatus } from '../src/collection.mjs';
import { createProductionCatalog } from '../src/catalog-production.mjs';
import { addToLabel, createLabel, deleteLabel, renameLabel } from '../src/label-collections.mjs';
import { createLocalAppServer } from '../src/local-app.mjs';
import { mySeriesOverview, mySeriesPhrases, saveMySeries } from '../src/my-series.mjs';
import {
  applyCanon,
  assignVolume,
  canonEditor,
  canonProposal,
  canonText,
  getCanon,
  parseCanon,
  polishMatch,
  titleRank,
  saveCanon,
  setVolumeStatus,
  titleKey,
  volumeAssignment,
  volumeStatuses,
} from '../src/series-canon.mjs';
import { SqliteCatalogRepository } from '../src/sqlite-catalog-repository.mjs';
import { PRESET_LIST, canonPart, presetsFor } from '../src/series-canon-presets.mjs';

const LIST = `01. Wywyższenie Horusa (Horus Rising)
02. Fałszywi Bogowie / Kłamliwi Bogowie (False Gods)
03. Galaktyka w płomieniach (Galaxy in Flames)
07. Legion (Legion)
40. Corax (Corax) 978-83-7319-603-2`;

test('a pasted list: numbers in any form, other Polish titles, the original title and ISBNs', () => {
  const { volumes, skipped } = parseCanon(
    `${LIST}\nTom 41: Władca Ludzkości\n42) Garro\nbez numeru\n02. Powtórka`,
  );
  assert.deepEqual(
    volumes.map((item) => [item.volume, item.title, item.aliases, item.originalTitle, item.isbns]),
    [
      [1, 'Wywyższenie Horusa', [], 'Horus Rising', []],
      [2, 'Fałszywi Bogowie', ['Kłamliwi Bogowie'], 'False Gods', []],
      [3, 'Galaktyka w płomieniach', [], 'Galaxy in Flames', []],
      [7, 'Legion', [], 'Legion', []],
      [40, 'Corax', [], 'Corax', ['9788373196032']],
      [41, 'Władca Ludzkości', [], null, []],
      [42, 'Garro', [], null, []],
      [43, 'bez numeru', [], null, []],
    ],
  );
  assert.deepEqual(skipped, ['02. Powtórka']);
});

test('titles compare without subtitle, article or a leading series name', () => {
  assert.equal(titleKey('Czas Horusa : ziarna herezji zostały zasiane'), 'czas horusa');
  assert.equal(titleKey('The Flight of the Eisenstein'), 'flight of the eisenstein');
  assert.equal(titleKey('Herezja Horusa: Corax', 'herezja horusa'), 'corax');
  assert.equal(titleKey('Wojna bez końca. Herezja woła o pomstę'), 'wojna bez konca');
});

/** The label „Herezja Horusa” with editions as the catalogue copy has them. */
function world(repository = new SqliteCatalogRepository(':memory:')) {
  const book = (id, title, original = null, isbn = null) => {
    repository.createWork({ id, title, authors: ['Abnett, Dan'] });
    if (isbn) repository.createEditionForISBN({ workId: id, isbn, title });
    else repository.createEdition({ id: `e_${id}`, workId: id, title, publisher: 'Copernicus' });
    if (original)
      repository.database
        .prepare('UPDATE editions SET original_title=? WHERE work_id=?')
        .run(original, id);
  };
  book(
    'czas',
    'Czas Horusa : ziarna herezji zostały zasiane',
    'Horus rising : the seeds of heresy are sown',
  );
  book('wyw', 'Wywyższenie Horusa cykl Herezja Horusa');
  book('klam', 'Herezja Horusa : Kłamliwi Bogowie');
  book('gal', 'Galaktyka w ogniu : herezja odsłania oblicze', 'Galaxy in flames');
  book('corax', 'Herezja Horusa: Corax');
  book('isbn', 'Zupełnie inny tytuł', null, '9788373196032');
  book('obca', 'Legion nieśmiertelnych'); // not in the label, no metadata: never matched by title
  createLabel(repository, { name: 'Herezja Horusa' });
  addToLabel(repository, 'Herezja Horusa', { workIds: ['czas', 'wyw', 'klam', 'gal'] });
  addToLabel(repository, 'Herezja Horusa', { workIds: ['corax'], volume: 12 });
  return repository;
}

test('matching: ISBN anywhere, original or Polish title in the label; apply adds and renumbers', () => {
  const repository = world();
  try {
    saveCanon(repository, 'herezja horusa', { text: LIST });
    assert.equal(getCanon(repository, 'Herezja Horusa').length, 5);
    assert.equal(
      canonText(getCanon(repository, 'Herezja Horusa')).split('\n')[1],
      '02. Fałszywi Bogowie / Kłamliwi Bogowie (False Gods)',
    );
    const proposal = canonProposal(repository, 'Herezja Horusa');
    const by = Object.fromEntries(
      proposal.volumes.map((item) => [
        item.volume,
        item.works.map((work) => `${work.workId}:${work.by}`).sort(),
      ]),
    );
    assert.deepEqual(by, {
      1: ['czas:original', 'wyw:title'],
      2: ['klam:title'],
      3: ['gal:original'],
      7: [],
      40: ['corax:title', 'isbn:isbn'],
    });
    assert.deepEqual(proposal.unmatched, []);
    assert.equal(proposal.changes, 6);
    assert.deepEqual(applyCanon(repository, 'Herezja Horusa'), {
      label: 'Herezja Horusa',
      added: 1,
      renumbered: 5,
      cleared: 0,
    });
    const volumes = repository.database
      .prepare(
        "SELECT work_id AS id, volume FROM work_labels WHERE normalized_label='herezja horusa' ORDER BY 1",
      )
      .all()
      .map((row) => [row.id, row.volume]);
    assert.deepEqual(volumes, [
      ['corax', 40],
      ['czas', 1],
      ['gal', 3],
      ['isbn', 40],
      ['klam', 2],
      ['wyw', 1],
    ]);
    assert.equal(canonProposal(repository, 'Herezja Horusa').changes, 0);
  } finally {
    repository.close();
  }
});

test('the collection counts volumes; a volume without a book has its own status, carried to its book later', () => {
  const repository = world();
  try {
    saveCanon(repository, 'Herezja Horusa', { text: LIST });
    applyCanon(repository, 'Herezja Horusa');
    saveMySeries(repository, { labels: ['Herezja Horusa'] });
    // Volume 1 has two books: one on the shelf makes the volume owned.
    setVolumeStatus(repository, { label: 'Herezja Horusa', volume: 1, status: 'owned' });
    assert.ok(collectedWorkIds(repository).has('czas') && collectedWorkIds(repository).has('wyw'));
    setVolumeStatus(repository, {
      label: 'Herezja Horusa',
      volume: 7,
      status: 'ordered',
      note: 'z Allegro',
    });
    assert.deepEqual(
      [...volumeStatuses(repository, 'Herezja Horusa')],
      [[7, { status: 'ordered', note: 'z Allegro' }]],
    );
    assert.throws(
      () => setVolumeStatus(repository, { label: 'Herezja Horusa', volume: 99, status: 'owned' }),
      /VOLUME_NOT_FOUND/,
    );
    const series = mySeriesOverview(repository).series[0];
    assert.deepEqual(
      series.canon.map((item) => [item.volume, item.status, item.works.length]),
      [
        [1, 'owned', 2],
        [2, null, 1],
        [3, null, 1],
        [7, 'ordered', 0],
        [40, null, 2],
      ],
    );
    assert.deepEqual(series.outside, []);
    assert.deepEqual(
      [
        series.progress.total,
        series.progress.owned,
        series.progress.ordered,
        series.progress.missing,
      ],
      [5, 1, 1, 3],
    );
    // Volume 7 has no book and is on its way: no phrase. Unmark it: the sniper looks for it.
    assert.ok(!mySeriesPhrases(repository).some((phrase) => phrase.startsWith('Legion')));
    setVolumeStatus(repository, { label: 'Herezja Horusa', volume: 7, status: null });
    assert.ok(mySeriesPhrases(repository).includes('Legion Herezja Horusa'));
    // A book of volume 7 appears (identified by ISBN, in the series metadata): matched, and the status follows.
    setVolumeStatus(repository, { label: 'Herezja Horusa', volume: 7, status: 'owned' });
    repository.createWork({ id: 'leg', title: 'Legion : tajemnice Alfa Legionu', authors: [] });
    repository.createEdition({ id: 'e_leg', workId: 'leg', title: 'Legion' });
    repository.database
      .prepare(
        "INSERT INTO edition_series(edition_id, name, normalized_name, kind, source) VALUES ('e_leg','Herezja Horusa','herezja horusa','cycle','test')",
      )
      .run();
    applyCanon(repository, 'Herezja Horusa');
    assert.ok(collectedWorkIds(repository).has('leg'));
    assert.equal(volumeStatuses(repository, 'Herezja Horusa').size, 0);
  } finally {
    repository.close();
  }
});

test('the canon follows its label: renamed with it, removed with it; a ready list is offered', () => {
  const repository = world();
  try {
    const editor = canonEditor(repository, 'Herezja Horusa');
    assert.equal(editor.text, '');
    assert.equal(editor.preset.volumes, 47);
    assert.deepEqual(editor.presets.map((item) => [item.id, item.suggested]).slice(0, 2), [
      ['herezja-horusa', true],
      ['warhammer-fantasy', false],
    ]);
    assert.equal(editor.proposal, null);
    saveCanon(repository, 'Herezja Horusa', { text: LIST });
    setVolumeStatus(repository, { label: 'Herezja Horusa', volume: 7, status: 'skipped' });
    assert.equal(canonEditor(repository, 'Herezja Horusa').preset, null);
    renameLabel(repository, 'Herezja Horusa', { name: 'Horus Heresy' });
    assert.equal(getCanon(repository, 'Horus Heresy').length, 5);
    assert.equal(volumeStatuses(repository, 'Horus Heresy').size, 1);
    deleteLabel(repository, 'Horus Heresy');
    const left = repository.database
      .prepare(
        'SELECT (SELECT count(*) FROM series_volumes) + (SELECT count(*) FROM series_volume_status) AS n',
      )
      .get().n;
    assert.equal(left, 0);
    assert.throws(() => saveCanon(repository, 'Nie ma', { text: LIST }), /LABEL_NOT_FOUND/);
  } finally {
    repository.close();
  }
});

test('HTTP: canon editor, save, apply and volume status', async () => {
  const catalog = createProductionCatalog({ databasePath: ':memory:' });
  world(catalog.repository);
  setCollectionStatus(catalog.repository, { workIds: ['gal'], status: 'owned' });
  const server = createLocalAppServer({ catalogProvider: () => catalog });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (path, method = 'GET', body) => {
    const response = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', Origin: base },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: await response.json() };
  };
  try {
    assert.equal(
      (await call('/api/my-series/canon?label=Herezja%20Horusa')).body.preset.volumes,
      47,
    );
    const saved = await call('/api/my-series/canon', 'PUT', {
      label: 'Herezja Horusa',
      text: LIST + '\n\n',
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.volumes, 5);
    assert.equal(saved.body.proposal.changes, 6);
    assert.equal(
      (await call('/api/my-series/canon', 'PUT', { label: 'Herezja Horusa', text: '???' })).body
        .error,
      'CANON_NOT_READ',
    );
    const applied = await call('/api/my-series/canon/apply', 'POST', { label: 'Herezja Horusa' });
    assert.deepEqual(
      [applied.body.added, applied.body.renumbered, applied.body.editor.proposal.changes],
      [1, 5, 0],
    );
    const volume = await call('/api/my-series/volume', 'PUT', {
      label: 'Herezja Horusa',
      volume: 7,
      status: 'owned',
    });
    assert.deepEqual([volume.status, volume.body.works], [200, 0]);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    catalog.close?.();
  }
});

test('a bibliography with headings: sections kept, rules and the title skipped; parts numbered again', () => {
  const text =
    '# WARHAMMER\n\n## I. WARHAMMER FANTASY\n\n### Gotrek i Felix\n1. Zabójca Trolli (Trollslayer)\n2. Zabójca Skavenów (Skavenslayer)\n---\n## II. WARHAMMER AGE OF SIGMAR\n### Gotrek Gurnisson\n3. Zabójca Ghuli (Ghoulslayer)\n## III. INNE\n4. Wizje Herezji';
  const { volumes, skipped } = parseCanon(text);
  assert.deepEqual(skipped, []);
  assert.deepEqual(
    volumes.map((item) => [item.volume, item.section]),
    [
      [1, 'Gotrek i Felix'],
      [2, 'Gotrek i Felix'],
      [3, 'Gotrek Gurnisson'],
      [4, 'Inne'],
    ],
  );
  assert.equal(
    canonPart(text, 3, 4, { renumber: true }),
    '### Gotrek Gurnisson\n1. Zabójca Ghuli (Ghoulslayer)\n## III. INNE\n2. Wizje Herezji',
  );
  const prymarchs = parseCanon(PRESET_LIST.find((item) => item.id === 'prymarchowie').text).volumes;
  assert.deepEqual(
    [prymarchs.length, prymarchs[0].volume, prymarchs[0].title, prymarchs[0].section],
    [14, 1, 'Roboute Guilliman: Władca Ultramaru', 'Prymarchowie'],
  );
  assert.equal(
    parseCanon(PRESET_LIST.find((item) => item.id === 'warhammer-fantasy').text).volumes.length,
    78,
  );
  // The owner's „Warhammer” label holds Warhammer 40,000: the 40k list, not the whole bibliography.
  assert.deepEqual(
    presetsFor('warhammer')
      .filter((item) => item.suggested)
      .map((item) => item.id),
    ['warhammer-40k'],
  );
  assert.equal(
    parseCanon(PRESET_LIST.find((item) => item.id === 'warhammer-40k').text).volumes.length,
    46,
  );
});

test('title matching: whole words inside for longer titles; a shared original title decides nothing', () => {
  assert.equal(polishMatch('david guymer miasto potepionych', 'miasto potepionych'), true);
  assert.equal(polishMatch('legion niesmiertelnych', 'legion'), true); // starts with: label books only
  assert.equal(polishMatch('wielki legion', 'legion'), false);
  const repository = new SqliteCatalogRepository(':memory:');
  try {
    const book = (id, title, original) => {
      repository.createWork({ id, title, authors: [] });
      repository.createEdition({ id: `e_${id}`, workId: id, title });
      repository.database
        .prepare('UPDATE editions SET original_title=? WHERE id=?')
        .run(original, `e_${id}`);
      repository.database
        .prepare(
          "INSERT INTO edition_series(edition_id, name, normalized_name, kind, source) VALUES (?,'Warhammer','warhammer','universe','test')",
        )
        .run(`e_${id}`);
    };
    book('smierc', 'Miasto śmierci', 'City of the damned');
    book('a', 'Zabójca Trolli', 'Trollslayer');
    book('b', 'Zabójca Skavenów', 'Skavenslayer');
    book('c', 'Zabójca Ludzi', null);
    book('imp', 'Imperium : księga druga Trylogii Sigmara', 'Empire');
    book('leg', 'Legion nieśmiertelnych', null); // in the universe, not in the label
    createLabel(repository, { name: 'Warhammer Fantasy' });
    addToLabel(repository, 'Warhammer Fantasy', { workIds: ['smierc', 'a', 'b', 'c'] });
    saveCanon(repository, 'Warhammer Fantasy', {
      text: '14. Miasto Potępionych (City of the Damned)\n17. Imperium (Empire)\n50. Miasto Śmierci (City of the Damned)\n80. Legion (Legion)',
    });
    const proposal = canonProposal(repository, 'Warhammer Fantasy');
    const by = Object.fromEntries(
      proposal.volumes.map((item) => [
        item.volume,
        item.works.map((work) => `${work.workId}:${work.by}:${work.inLabel}`),
      ]),
    );
    assert.deepEqual(by, { 14: [], 17: ['imp:original:false'], 50: ['smierc:title:true'], 80: [] });
    // The owner unticks the book from outside the label: only the label book is numbered.
    assert.deepEqual(applyCanon(repository, 'Warhammer Fantasy', { skip: ['imp'] }), {
      label: 'Warhammer Fantasy',
      added: 0,
      renumbered: 1,
      cleared: 0,
    });
  } finally {
    repository.close();
  }
});

test('a series name before the book title: the later, exact segment decides; the original title as the Polish one counts', () => {
  const work = (title, near = true) => ({
    key: titleKey(title),
    full: title,
    segments: title.split(': '),
    near,
  });
  const book = work('mroczne imperium: boska sniec');
  assert.ok(titleRank(book, ['boska sniec'], '') > titleRank(book, ['mroczne imperium'], ''));
  assert.equal(
    titleRank(work('eisenhorn omnibus'), ['omnibus eisenhorn'], 'eisenhorn omnibus'),
    10,
  );
  assert.equal(titleRank(work('legion niesmiertelnych', false), ['legion'], ''), 0);
  assert.equal(titleRank(work('legion niesmiertelnych', true), ['legion'], ''), 1);
});

test('„Inne”: a book with an old number no volume matches loses it; the owner’s assignment wins for good', () => {
  const repository = world();
  try {
    // „Kłamliwi Bogowie” carries an old number 3 from the label: before matching it shows nowhere.
    repository.database
      .prepare(
        "UPDATE work_labels SET volume=3 WHERE work_id='klam' AND normalized_label='herezja horusa'",
      )
      .run();
    saveCanon(repository, 'Herezja Horusa', {
      text: '01. Wywyższenie Horusa (Horus Rising)\n03. Galaktyka w płomieniach (Galaxy in Flames)',
    });
    assert.deepEqual([...volumeAssignment(repository, 'Herezja Horusa')].sort(), [
      ['czas', 1],
      ['gal', 3],
      ['wyw', 1],
    ]);
    saveMySeries(repository, { labels: ['Herezja Horusa'] });
    const series = mySeriesOverview(repository).series[0];
    assert.deepEqual(
      series.canon[1].works.map((work) => work.workId),
      ['gal'],
    );
    assert.deepEqual(series.outside.map((book) => book.workId).sort(), ['corax', 'klam']);
    const applied = applyCanon(repository, 'Herezja Horusa');
    assert.equal(applied.cleared, 2); // klam (3) and corax (12) go to „Inne”
    assert.equal(
      repository.database.prepare("SELECT volume FROM work_labels WHERE work_id='klam'").get()
        .volume,
      null,
    );
    // The owner: „Kłamliwi Bogowie” is volume 3 after all, and „Wywyższenie” is not volume 1.
    assignVolume(repository, { label: 'Herezja Horusa', workId: 'klam', volume: 3 });
    assignVolume(repository, { label: 'Herezja Horusa', workId: 'wyw', volume: null });
    assert.throws(
      () => assignVolume(repository, { label: 'Herezja Horusa', workId: 'klam', volume: 9 }),
      /VOLUME_NOT_FOUND/,
    );
    const proposal = canonProposal(repository, 'Herezja Horusa');
    assert.deepEqual(
      proposal.volumes.map((item) => [
        item.volume,
        item.works.map((work) => `${work.workId}:${work.by}`).sort(),
      ]),
      [
        [1, ['czas:original']],
        [3, ['gal:original', 'klam:manual']],
      ],
    );
    assert.deepEqual(proposal.unmatched.map((work) => [work.workId, work.manual]).sort(), [
      ['corax', false],
      ['wyw', true],
    ]);
    // Matching again changes neither.
    applyCanon(repository, 'Herezja Horusa');
    assert.deepEqual([...volumeAssignment(repository, 'Herezja Horusa')].sort(), [
      ['czas', 1],
      ['gal', 3],
      ['klam', 3],
    ]);
  } finally {
    repository.close();
  }
});
