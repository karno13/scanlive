import assert from 'node:assert/strict';
import test from 'node:test';

import { collectionDetail, deleteCollection } from '../src/collector.mjs';
import {
  collectionFromLabel,
  labelsForCollections,
  labelVolumes,
  mainTitle,
} from '../src/collector-import.mjs';
import { addToLabel, createLabel, labelBooks, setLabelVolume } from '../src/label-collections.mjs';
import { assignToGroup, createGroup } from '../src/label-groups.mjs';
import { SqliteCatalogRepository } from '../src/sqlite-catalog-repository.mjs';

test('a volume title drops the catalogue subtitle after „ : ” only', () => {
  assert.equal(mainTitle('Galaktyka w ogniu : herezja odsłania oblicze'), 'Galaktyka w ogniu');
  assert.equal(mainTitle('Mroczne Imperium: Boska Śnieć'), 'Mroczne Imperium: Boska Śnieć');
  assert.equal(mainTitle(' : x'), ': x');
});

test('label volumes: one per title, the owner’s numbers first, the rest in the label’s order, sub-labels kept', () => {
  const work = (id, title, volume = null, groupId = null) => ({ id, title, volume, groupId });
  assert.deepEqual(
    labelVolumes({
      groups: [{ id: 7, name: 'Straż' }],
      works: [
        work('a', 'Kolor magii'),
        work('b', 'Straż! Straż!', 8, 7),
        work('c', 'Muzyka duszy'),
        work('d', 'Muzyka Duszy : opowieść', 2),
        work('e', 'Blask fantastyczny', 8),
      ],
    }),
    [
      { number: 2, title: 'Muzyka duszy', works: ['c', 'd'], section: null },
      { number: 8, title: 'Straż! Straż!', works: ['b'], section: 'Straż' },
      { number: 9, title: 'Kolor magii', works: ['a'], section: null },
      { number: 10, title: 'Blask fantastyczny', works: ['e'], section: null },
    ],
  );
});

test('a label becomes a collection with its books linked by hand; the label stays; no second one', () => {
  const repository = new SqliteCatalogRepository(':memory:');
  try {
    for (const [id, title] of [
      ['w1', 'Kolor magii'],
      ['w2', 'Blask fantastyczny'],
      ['w3', 'Straż! Straż!'],
      ['w4', 'Kolor Magii'],
    ])
      repository.createWork({ id, title, authors: ['Pratchett, Terry'] });
    createLabel(repository, { name: 'Świat Dysku' });
    addToLabel(repository, 'Świat Dysku', { workIds: ['w1', 'w2', 'w3', 'w4'] });
    setLabelVolume(repository, 'Świat Dysku', 'w2', { volume: 2 });
    const group = createGroup(repository, 'Świat Dysku', { name: 'Straż Miejska' });
    assignToGroup(repository, 'Świat Dysku', { workIds: ['w3'], groupId: group.id });
    assert.deepEqual(
      labelsForCollections(repository).map((item) => [item.label, item.works]),
      [['Świat Dysku', 4]],
    );
    const made = collectionFromLabel(repository, 'świat dysku');
    assert.deepEqual([made.name, made.volumes, made.books], ['Świat Dysku', 3, 4]);
    const detail = collectionDetail(repository, made.id);
    assert.deepEqual(
      detail.volumes.map((volume) => [
        volume.number,
        volume.title,
        volume.section,
        volume.works.map((item) => `${item.workId}:${item.by}`).sort(),
      ]),
      [
        [2, 'Blask fantastyczny', null, ['w2:manual']],
        [3, 'Kolor magii', null, ['w1:manual', 'w4:manual']],
        [4, 'Straż! Straż!', 'Straż Miejska', ['w3:manual']],
      ],
    );
    assert.deepEqual(detail.sections, ['Straż Miejska']);
    assert.equal(labelBooks(repository, 'Świat Dysku').works.length, 4);
    assert.deepEqual(labelsForCollections(repository), []);
    assert.throws(() => collectionFromLabel(repository, 'Świat Dysku'), /COLLECTION_EXISTS/);
    assert.throws(() => collectionFromLabel(repository, 'Nie ma'), /LABEL_NOT_FOUND|NOT_FOUND/);
    deleteCollection(repository, made.id);
    assert.equal(labelsForCollections(repository).length, 1);
  } finally {
    repository.close();
  }
});
