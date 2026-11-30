import assert from 'node:assert/strict';
import test from 'node:test';

import { createProductionCatalog } from '../src/catalog-production.mjs';
import {
  addCopy,
  collectorFairList,
  collectorHistory,
  collectorHunt,
  collectorMarkOrdered,
  collectorPhrases,
  collectorWantedWorkIds,
  collectorWorkIds,
  collectorWorkSeries,
  collectionDetail,
  collectorShelf,
  createCollection,
  deleteCollection,
  addVolume,
  deleteVolume,
  editSection,
  editVolume,
  renameCollection,
  ignoreWork,
  linkWork,
  matchCollection,
  updateCopy,
  updateVolume,
  volumeOffers,
  workOffers,
  volumeState,
  refreshCollectorLinks,
  markVolumesOrdered,
  collectorFitsOfWork,
  adoptWork,
  shelfSpines,
  finishLineOf,
} from '../src/collector.mjs';
import { setReading } from '../src/collector-reading.mjs';
import { createLocalAppServer } from '../src/local-app.mjs';
import { addToLabel, createLabel } from '../src/label-collections.mjs';
import { SqliteCatalogRepository } from '../src/sqlite-catalog-repository.mjs';

const AT = Date.parse('2026-11-28T12:00:00Z');
const LIST = `### Duchy Gaunta
1. Pierwszy i jedyny z Tanith (First and Only)
2. Komisarz Gaunt (Ghostmaker)
3. Nekropolia (Necropolis)
### Mroczne Imperium
4. Mroczne Imperium (Dark Imperium)
5. Boska Śnieć (Godblight)`;

/** Warhammer 40k books in the catalogue (universe metadata), one with an offer. */
function world(repository = new SqliteCatalogRepository(':memory:')) {
  const book = (id, title, original = null) => {
    repository.createWork({ id, title, authors: ['Abnett, Dan'] });
    repository.createEdition({ id: `e_${id}`, workId: id, title });
    if (original)
      repository.database
        .prepare('UPDATE editions SET original_title=? WHERE id=?')
        .run(original, `e_${id}`);
    repository.database
      .prepare(
        "INSERT INTO edition_series(edition_id, name, normalized_name, kind, source) VALUES (?, 'Warhammer 40.000', 'warhammer 40 000', 'universe', 'test')",
      )
      .run(`e_${id}`);
  };
  book('first', 'Pierwszy i jedyny z Tanith', 'First and only');
  book('gaunt', 'Komisarz Gaunt');
  book('dark', 'Mroczne imperium');
  book('blight', 'Mroczne Imperium: Boska Śnieć');
  book('other', 'Legion nieśmiertelnych');
  repository.upsertOffer({
    id: 'Vinted:1',
    source: 'Vinted',
    normalizedUrl: 'https://www.vinted.pl/items/1-gaunt',
    originalTitle: 'Komisarz Gaunt',
    currentPrice: 2500,
    conditionClass: 'good',
    availability: 'available',
    firstSeenAt: new Date(AT - 3_600_000).toISOString(),
  });
  repository.assignOfferToEdition('Vinted:1', 'e_gaunt', {
    id: 'm1',
    method: 'manual',
    status: 'active',
  });
  return repository;
}

test('a collection from a pasted list is matched to the catalogue of its universe; sections kept', () => {
  const repository = world();
  try {
    const made = createCollection(
      repository,
      { name: 'Warhammer 40k', text: LIST, universes: ['Warhammer 40.000'] },
      { now: () => new Date(AT) },
    );
    assert.deepEqual([made.volumes, made.matched], [5, 4]);
    assert.throws(
      () => createCollection(repository, { name: 'warhammer 40K', text: LIST }),
      /COLLECTION_EXISTS/,
    );
    assert.throws(() => createCollection(repository, { name: 'Pusta', text: '???' }), /NO_VOLUMES/);
    const detail = collectionDetail(repository, made.id, { at: AT });
    assert.deepEqual(
      detail.volumes.map((volume) => [
        volume.number,
        volume.section,
        volume.works.map((work) => `${work.workId}:${work.by}`),
      ]),
      [
        [1, 'Duchy Gaunta', ['first:original']],
        [2, 'Duchy Gaunta', ['gaunt:title']],
        [3, 'Duchy Gaunta', []],
        [4, 'Mroczne Imperium', ['dark:title']],
        [5, 'Mroczne Imperium', ['blight:title']],
      ],
    );
    assert.equal(detail.volumes[1].cheapest.price, 2500);
    assert.deepEqual(
      [
        detail.totals.volumes,
        detail.totals.missing,
        detail.totals.finishCost,
        detail.totals.missingNotInCatalogue,
      ],
      [5, 5, 2500, 1],
    );
  } finally {
    repository.close();
  }
});

test('copies: owned and on its way, condition, price paid, date; totals and the shelf follow', () => {
  const repository = world();
  try {
    const { id } = createCollection(repository, {
      name: 'WH',
      text: LIST,
      universes: ['Warhammer 40.000'],
    });
    const volumes = collectionDetail(repository, id, { at: AT }).volumes;
    addCopy(repository, volumes[0].id, {
      condition: 'very_good',
      pricePaid: 3000,
      acquiredOn: '2026-11-20',
      source: 'kiermasz',
    });
    const ordered = addCopy(repository, volumes[1].id, { status: 'ordered', pricePaid: 2500 });
    addCopy(repository, volumes[2].id, {});
    assert.throws(
      () => addCopy(repository, volumes[2].id, { condition: 'mint' }),
      /INVALID_CONDITION/,
    );
    assert.throws(
      () => addCopy(repository, volumes[2].id, { acquiredOn: '20.11.2026' }),
      /INVALID_DATE/,
    );
    updateVolume(repository, volumes[4].id, { skipped: true });
    updateVolume(repository, volumes[3].id, { priority: true, maxPrice: 2000, note: 'twarda' });
    assert.throws(
      () => updateVolume(repository, volumes[3].id, { maxPrice: 1.5 }),
      /INVALID_PRICE/,
    );
    let detail = collectionDetail(repository, id, { at: AT });
    assert.deepEqual(
      detail.volumes.map((volume) => volume.state),
      ['owned', 'ordered', 'owned', 'missing', 'skipped'],
    );
    assert.deepEqual(
      [detail.volumes[3].priority, detail.volumes[3].maxPrice, detail.volumes[3].note],
      [true, 2000, 'twarda'],
    );
    assert.deepEqual(
      [
        detail.totals.volumes,
        detail.totals.owned,
        detail.totals.ordered,
        detail.totals.percent,
        detail.totals.spent,
        detail.totals.complete,
      ],
      [4, 2, 1, 75, 5500, false],
    );
    updateCopy(repository, ordered.id, { status: 'owned' });
    addCopy(repository, volumes[3].id, {});
    detail = collectionDetail(repository, id, { at: AT });
    assert.equal(detail.totals.complete, true);
    const shelf = collectorShelf(repository, { at: AT });
    assert.equal(shelf.collections[0].totals.complete, true);
    assert.ok(shelf.presets.some((preset) => preset.id === 'herezja-horusa'));
    assert.equal(volumeState({ skipped: 1 }, [{ status: 'owned' }]), 'owned');
  } finally {
    repository.close();
  }
});

test('the owner’s link and removal win: matching again never brings a removed book back', () => {
  const repository = world();
  try {
    const { id } = createCollection(repository, {
      name: 'WH',
      text: LIST,
      universes: ['Warhammer 40.000'],
    });
    const volumes = collectionDetail(repository, id, { at: AT }).volumes;
    // „Legion nieśmiertelnych” is volume 3 for the owner; „Mroczne imperium” is not volume 4.
    linkWork(repository, volumes[2].id, { workId: 'other' });
    linkWork(repository, volumes[3].id, { workId: 'dark', exclude: true });
    matchCollection(repository, id);
    const detail = collectionDetail(repository, id, { at: AT });
    assert.deepEqual(
      detail.volumes[2].works.map((work) => `${work.workId}:${work.by}`),
      ['other:manual'],
    );
    assert.deepEqual(detail.volumes[3].works, []);
    // A manual link moves the book from another volume of the collection.
    linkWork(repository, volumes[0].id, { workId: 'gaunt' });
    const moved = collectionDetail(repository, id, { at: AT });
    assert.deepEqual(moved.volumes[1].works, []);
    assert.deepEqual(moved.volumes[0].works.map((work) => work.workId).sort(), ['first', 'gaunt']);
    deleteCollection(repository, id);
    assert.equal(
      repository.database.prepare('SELECT count(*) AS n FROM collector_volume_works').get().n,
      0,
    );
  } finally {
    repository.close();
  }
});

test('a ready list makes a collection with its universes', () => {
  const repository = world();
  try {
    const made = createCollection(repository, { presetId: 'warhammer-40k' });
    assert.equal(made.name, 'Warhammer 40,000 – polskie wydania');
    assert.equal(made.volumes, 46);
    assert.ok(made.matched >= 4);
    assert.throws(() => createCollection(repository, { presetId: 'nie-ma' }), /PRESET_NOT_FOUND/);
  } finally {
    repository.close();
  }
});

test('HTTP: shelf, create, detail, copy, volume, link, search and delete', async () => {
  const catalog = createProductionCatalog({ databasePath: ':memory:' });
  world(catalog.repository);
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
    assert.deepEqual((await call('/api/collector')).body.collections, []);
    const made = await call('/api/collector', 'POST', {
      name: 'WH',
      text: LIST,
      universes: ['Warhammer 40.000'],
    });
    assert.equal(made.status, 200);
    const detail = (await call(`/api/collector/series/${made.body.id}`)).body;
    const volume = detail.volumes[1];
    assert.equal(
      (
        await call(`/api/collector/volumes/${volume.id}/copies`, 'POST', {
          status: 'owned',
          pricePaid: 1999,
        })
      ).status,
      200,
    );
    assert.equal(
      (await call(`/api/collector/volumes/${volume.id}`, 'PUT', { priority: true })).body.priority,
      true,
    );
    assert.equal(
      (await call(`/api/collector/volumes/${volume.id}/link`, 'POST', { workId: 'nie-ma' })).status,
      404,
    );
    assert.deepEqual(
      (await call('/api/collector/works?q=legion')).body.items.map((item) => item.workId),
      ['other'],
    );
    assert.equal(
      (await call(`/api/collector/series/${made.body.id}/match`, 'POST')).body.matched,
      4,
    );
    const shelf = (await call('/api/collector')).body.collections[0];
    assert.deepEqual([shelf.totals.owned, shelf.totals.spent], [1, 1999]);
    assert.equal((await call(`/api/collector/series/${made.body.id}`, 'DELETE')).status, 200);
    assert.equal((await call(`/api/collector/series/${made.body.id}`)).status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    catalog.close?.();
  }
});

test('a volume lists every offer of its books; the owner picks one photo as the cover', () => {
  const repository = world();
  try {
    repository.database
      .prepare(
        "UPDATE offers SET image_url='https://images.vinted.net/t/1.jpg' WHERE id='Vinted:1'",
      )
      .run();
    const { id } = createCollection(repository, {
      name: 'WH',
      text: LIST,
      universes: ['Warhammer 40.000'],
    });
    const gaunt = collectionDetail(repository, id, { at: AT }).volumes[1];
    const offers = volumeOffers(repository, gaunt.id);
    assert.deepEqual(
      offers.items.map((item) => [item.offerId, item.price, item.buyable, item.work, item.cover]),
      [['Vinted:1', 2500, true, 'Komisarz Gaunt', false]],
    );
    assert.match(offers.items[0].image, /^\/api\/image\?u=.*&thumb=1$/);
    updateVolume(repository, gaunt.id, { coverOfferId: 'Vinted:1' });
    const after = collectionDetail(repository, id, { at: AT }).volumes[1];
    assert.equal(after.coverChosen, true);
    assert.match(after.cover, /^\/api\/image\?u=/);
    assert.equal(volumeOffers(repository, gaunt.id).items[0].cover, true);
    assert.throws(
      () => updateVolume(repository, gaunt.id, { coverOfferId: 'nie-ma' }),
      /OFFER_NOT_FOUND/,
    );
    updateVolume(repository, gaunt.id, { coverOfferId: null });
    assert.equal(collectionDetail(repository, id, { at: AT }).volumes[1].coverChosen, false);
  } finally {
    repository.close();
  }
});

test('label books no volume has are listed; „nie należy” hides one, a link takes another away', () => {
  const repository = world();
  try {
    createLabel(repository, { name: 'WH' });
    addToLabel(repository, 'WH', { workIds: ['first', 'other', 'gaunt'] });
    const { id } = createCollection(repository, {
      name: 'WH',
      text: LIST,
      universes: ['Warhammer 40.000'],
    });
    assert.deepEqual(
      collectionDetail(repository, id, { at: AT }).unassigned.map((book) => [
        book.workId,
        book.label,
      ]),
      [['other', 'WH']],
    );
    // Unpinned from its volume: back among the label books without a volume.
    const volumes = collectionDetail(repository, id, { at: AT }).volumes;
    linkWork(repository, volumes[1].id, { workId: 'gaunt', exclude: true });
    assert.deepEqual(
      collectionDetail(repository, id, { at: AT })
        .unassigned.map((book) => book.workId)
        .sort(),
      ['gaunt', 'other'],
    );
    // Its offers, to open the listing and check which volume it is.
    assert.deepEqual(
      workOffers(repository, 'gaunt').items.map((item) => [item.offerId, item.price]),
      [['Vinted:1', 2500]],
    );
    assert.deepEqual(workOffers(repository, 'other').items, []);
    assert.throws(() => workOffers(repository, 'nie-ma'), /WORK_NOT_FOUND/);
    ignoreWork(repository, id, { workId: 'other' });
    linkWork(repository, volumes[2].id, { workId: 'gaunt' });
    assert.deepEqual(collectionDetail(repository, id, { at: AT }).unassigned, []);
  } finally {
    repository.close();
  }
});

test('the builder: an empty collection, sub-series added, renamed, moved, deleted; volumes added, edited, removed', () => {
  const repository = world();
  try {
    const made = createCollection(repository, {
      name: 'Moje Gaunty',
      universes: ['Warhammer 40.000'],
    });
    assert.deepEqual([made.volumes, made.matched], [0, 0]);
    assert.throws(() => createCollection(repository, { name: 'Zła', text: '???' }), /NO_VOLUMES/);
    const id = made.id;
    editSection(repository, id, { action: 'add', name: 'Duchy Gaunta' });
    editSection(repository, id, { action: 'add', name: 'Mroczne Imperium' });
    assert.throws(
      () => editSection(repository, id, { action: 'add', name: 'Duchy Gaunta' }),
      /SECTION_EXISTS/,
    );
    // A sub-series with no volume yet is kept, in order.
    assert.deepEqual(collectionDetail(repository, id, { at: AT }).sections, [
      'Duchy Gaunta',
      'Mroczne Imperium',
    ]);
    const first = addVolume(repository, id, { title: 'Komisarz Gaunt', section: 'Duchy Gaunta' });
    assert.equal(first.number, 1);
    addVolume(repository, id, {
      title: 'Pierwszy i jedyny z Tanith',
      originalTitle: 'First and Only',
      section: 'Duchy Gaunta',
    });
    const blight = addVolume(repository, id, {
      number: 10,
      title: 'Boska Śnieć',
      aliases: 'Godblight / Boża Zaraza',
      isbns: '978-83-7319-603-2',
      section: 'Mroczne Imperium',
    });
    assert.deepEqual(
      [blight.aliases, blight.isbns],
      [['Godblight', 'Boża Zaraza'], ['9788373196032']],
    );
    assert.throws(() => addVolume(repository, id, { number: 1, title: 'X' }), /NUMBER_TAKEN/);
    assert.throws(() => addVolume(repository, id, { title: 'X', isbns: '123' }), /INVALID_ISBN/);
    assert.throws(() => addVolume(repository, id, { title: '' }), /INVALID_TITLE/);
    // Added volumes are matched to the catalogue at once.
    let detail = collectionDetail(repository, id, { at: AT });
    assert.deepEqual(
      detail.volumes.map((volume) => [
        volume.number,
        volume.section,
        volume.works.map((work) => work.workId),
      ]),
      [
        [1, 'Duchy Gaunta', ['gaunt']],
        [2, 'Duchy Gaunta', ['first']],
        [10, 'Mroczne Imperium', ['blight']],
      ],
    );
    editSection(repository, id, { action: 'rename', name: 'Duchy Gaunta', to: "Gaunt's Ghosts" });
    editSection(repository, id, { action: 'move', name: 'Mroczne Imperium', direction: 'up' });
    editVolume(repository, blight.id, { number: 3, section: null });
    detail = collectionDetail(repository, id, { at: AT });
    assert.deepEqual(detail.sections, ['Mroczne Imperium', "Gaunt's Ghosts"]);
    assert.deepEqual(
      detail.volumes.map((volume) => [volume.number, volume.section]),
      [
        [1, "Gaunt's Ghosts"],
        [2, "Gaunt's Ghosts"],
        [3, null],
      ],
    );
    editSection(repository, id, { action: 'delete', name: "Gaunt's Ghosts" });
    assert.deepEqual(
      collectionDetail(repository, id, { at: AT }).volumes.map((volume) => volume.section),
      [null, null, null],
    );
    deleteVolume(repository, first.id);
    assert.equal(collectionDetail(repository, id, { at: AT }).volumes.length, 2);
    // Where to look in the catalogue: without the universe nothing is found.
    renameCollection(repository, id, { name: 'Gaunt', description: 'Abnett', universes: '' });
    let renamed = collectionDetail(repository, id, { at: AT });
    assert.deepEqual(
      [renamed.name, renamed.description, renamed.universes],
      ['Gaunt', 'Abnett', ['Gaunt']],
    );
    // Long exact titles are found in the whole catalogue, with or without the universe.
    assert.deepEqual(
      renamed.volumes.map((volume) => volume.works.length),
      [1, 1],
    );
    renameCollection(repository, id, { universes: 'Warhammer 40.000 / Herezja Horusa' });
    renamed = collectionDetail(repository, id, { at: AT });
    assert.deepEqual(renamed.universes, ['Warhammer 40.000', 'Herezja Horusa', 'Gaunt']);
    assert.deepEqual(
      renamed.volumes.map((volume) => volume.works.length),
      [1, 1],
    );
  } finally {
    repository.close();
  }
});

test('a book outside the universes fills an empty volume by an exact long title, never a filled one or by one word', () => {
  const repository = world();
  try {
    const plain = (id, title, series = null) => {
      repository.createWork({ id, title, authors: [] });
      repository.createEdition({ id: `e_${id}`, workId: id, title });
      if (series)
        repository.database
          .prepare(
            "INSERT INTO edition_series(edition_id, name, normalized_name, kind, source) VALUES (?, ?, lower(?), 'cycle', 'test')",
          )
          .run(`e_${id}`, series, series);
    };
    plain('ghoul', 'Zabójca Ghuli. Przygody Gotreka Gurnissona'); // no series, no label
    plain('slaine', 'Komisarz Gaunt', 'Sláine'); // the same title as a volume that has its book
    plain('legion', 'Legion'); // one word
    const { id } = createCollection(repository, {
      name: 'Mieszana',
      text: '1. Zabójca Ghuli (Ghoulslayer)\n2. Komisarz Gaunt\n3. Legion',
      universes: ['Warhammer 40.000'],
    });
    const detail = collectionDetail(repository, id, { at: AT });
    assert.deepEqual(
      detail.volumes.map((volume) => [volume.number, volume.works.map((work) => work.workId)]),
      [
        [1, ['ghoul']],
        [2, ['gaunt']],
        // „Legion nieśmiertelnych” is a book of the universe (a near match); the one-word „Legion” outside is not.
        [3, ['other']],
      ],
    );
  } finally {
    repository.close();
  }
});

test('when the matching rules change, the shelf matches every collection again', () => {
  const repository = world();
  try {
    const { id } = createCollection(repository, {
      name: 'WH',
      text: LIST,
      universes: ['Warhammer 40.000'],
    });
    repository.database.prepare('DELETE FROM collector_volume_works').run();
    repository.database
      .prepare(
        "INSERT INTO app_preferences(key,value_json,updated_at) VALUES('collector_match_version','1','x') ON CONFLICT(key) DO UPDATE SET value_json='1'",
      )
      .run();
    assert.equal(
      collectorShelf(repository, { at: AT }).collections[0].totals.missingNotInCatalogue,
      1,
    );
    assert.equal(
      collectionDetail(repository, id, { at: AT }).volumes.filter((volume) => volume.works.length)
        .length,
      4,
    );
    // The same version: nothing is matched again (a removed link stays removed).
    repository.database.prepare('DELETE FROM collector_volume_works').run();
    collectorShelf(repository, { at: AT });
    assert.equal(
      collectionDetail(repository, id, { at: AT }).volumes.filter((volume) => volume.works.length)
        .length,
      0,
    );
  } finally {
    repository.close();
  }
});

test('the collection feeds the app: wanted books, sniper phrases, „Kupiłem”, the hunt', () => {
  const repository = world();
  try {
    const { id } = createCollection(repository, {
      name: 'WH',
      text: LIST,
      universes: ['Warhammer 40.000'],
    });
    const volumes = collectionDetail(repository, id, { at: AT }).volumes;
    addCopy(repository, volumes[0].id, {});
    updateVolume(repository, volumes[4].id, { skipped: true });
    updateVolume(repository, volumes[3].id, { priority: true });
    assert.deepEqual([...collectorWantedWorkIds(repository)].sort(), ['dark', 'gaunt']);
    assert.deepEqual([...collectorWorkIds(repository)].sort(), [
      'blight',
      'dark',
      'first',
      'gaunt',
    ]);
    // Wanted most first; a volume without a book is searched by its title.
    assert.deepEqual(collectorPhrases(repository), [
      'Mroczne imperium',
      'Komisarz Gaunt',
      'Nekropolia WH',
    ]);
    assert.deepEqual(collectorWorkSeries(repository).get('gaunt'), {
      series: ['WH t. 2'],
      priority: false,
    });
    // The hunt: only missing volumes with an offer.
    const hunt = collectorHunt(repository, { at: AT });
    assert.deepEqual(
      hunt.items.map((item) => [item.number, item.cheapest.price, item.inBudget]),
      [[2, 2500, false]],
    );
    assert.deepEqual(
      [hunt.summary.missing, hunt.summary.withOffer, hunt.summary.cost],
      [3, 1, 2500],
    );
    updateVolume(repository, volumes[1].id, { maxPrice: 3000 });
    assert.equal(collectorHunt(repository, { at: AT }).items[0].inBudget, true);
    // „Kupiłem” on the offer of volume 2: a copy on its way, once.
    assert.equal(collectorMarkOrdered(repository, ['e_gaunt', 'e_first']), 1);
    assert.equal(collectorMarkOrdered(repository, ['e_gaunt']), 0);
    const after = collectionDetail(repository, id, { at: AT }).volumes[1];
    assert.deepEqual([after.state, after.copies[0].editionId], ['ordered', 'e_gaunt']);
    assert.deepEqual(collectorHunt(repository, { at: AT }).items, []);
  } finally {
    repository.close();
  }
});

test('HTTP: „Okazje” of the Mój mode carry the collection, „Kupiłem” marks it, the hunt answers', async () => {
  const catalog = createProductionCatalog({ databasePath: ':memory:' });
  world(catalog.repository);
  catalog.repository.database
    .prepare('UPDATE offers SET current_price=1000 WHERE id=?')
    .run('Vinted:1');
  const { setPriceTarget } = await import('../src/price-targets.mjs');
  setPriceTarget(catalog.repository, { workId: 'gaunt', maxPrice: 5000 });
  const { id } = createCollection(catalog.repository, {
    name: 'WH',
    text: LIST,
    universes: ['Warhammer 40.000'],
  });
  const server = createLocalAppServer({ catalogProvider: () => catalog });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const deals = await (await fetch(base + '/api/deals?scope=mine')).json();
    assert.deepEqual(
      deals.items.map((item) => [item.workId, item.mySeries]),
      [['gaunt', ['WH t. 2']]],
    );
    const hunt = await (await fetch(base + '/api/collector/hunt')).json();
    assert.equal(hunt.items[0].title, 'Komisarz Gaunt');
    const bought = await fetch(base + '/api/stock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: base },
      body: JSON.stringify({ offerId: 'Vinted:1' }),
    });
    assert.equal((await bought.json()).collection, 1);
    assert.equal(collectionDetail(catalog.repository, id, { at: AT }).volumes[1].state, 'ordered');
    const after = await (await fetch(base + '/api/deals?scope=mine')).json();
    assert.deepEqual(after.items, []);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    catalog.close?.();
  }
});

test('the history: latest copies, 12 months with money, complete sub-series and collections, totals', () => {
  const repository = world();
  try {
    const { id } = createCollection(repository, {
      name: 'WH',
      text: LIST,
      universes: ['Warhammer 40.000'],
    });
    const volumes = collectionDetail(repository, id, { at: AT }).volumes;
    addCopy(repository, volumes[0].id, {
      pricePaid: 2000,
      acquiredOn: '2026-10-05',
      source: 'Vinted',
    });
    addCopy(repository, volumes[1].id, { pricePaid: 3000, acquiredOn: '2026-11-20' });
    addCopy(repository, volumes[2].id, { status: 'ordered', acquiredOn: '2026-11-27' });
    addCopy(repository, volumes[0].id, { pricePaid: 1000, acquiredOn: '2024-01-01' }); // older than a year
    const history = collectorHistory(repository, { at: AT });
    // Every row carries its volume's cover (null without one) for the thumbnails of the history.
    assert.ok(history.recent.every((copy) => 'cover' in copy));
    assert.deepEqual(
      history.recent.map((copy) => [copy.acquiredOn, copy.number, copy.status]),
      [
        ['2026-11-27', 3, 'ordered'],
        ['2026-11-20', 2, 'owned'],
        ['2026-10-05', 1, 'owned'],
        ['2024-01-01', 1, 'owned'],
      ],
    );
    assert.equal(history.months.length, 12);
    assert.deepEqual(history.months.at(-1), { month: '2026-11', copies: 2, spent: 3000 });
    assert.deepEqual(history.months.at(-2), { month: '2026-10', copies: 1, spent: 2000 });
    assert.deepEqual(history.totals, {
      copies: 4,
      owned: 3,
      ordered: 1,
      spent: 6000,
      average: 2000,
      shelfValue: 0,
    });
    // „Duchy Gaunta” is not complete: volume 3 is only on its way.
    assert.deepEqual(history.complete, []);
    updateCopy(repository, history.recent[0].id, { status: 'owned' });
    assert.deepEqual(collectorHistory(repository, { at: AT }).complete, [
      { collection: 'WH', section: 'Duchy Gaunta', volumes: 3 },
    ]);
  } finally {
    repository.close();
  }
});

test('the fair list: every missing volume by collection, the owner’s price before the valuation', () => {
  const repository = world();
  try {
    const { id } = createCollection(repository, {
      name: 'WH',
      text: LIST,
      universes: ['Warhammer 40.000'],
    });
    const volumes = collectionDetail(repository, id, { at: AT }).volumes;
    addCopy(repository, volumes[0].id, {});
    updateVolume(repository, volumes[2].id, { skipped: true });
    updateVolume(repository, volumes[3].id, { priority: true, maxPrice: 1500 });
    const fair = collectorFairList(repository, { at: AT });
    assert.deepEqual(fair.summary, { missing: 3, priority: 1, withPrice: 1 });
    assert.equal(fair.collections.length, 1);
    assert.equal(fair.collections[0].total, 5);
    assert.deepEqual(
      fair.collections[0].volumes.map((volume) => [
        volume.number,
        volume.section,
        volume.priority,
        volume.payUpTo,
        volume.payUpToFrom,
        volume.cheapest,
      ]),
      [
        [2, 'Duchy Gaunta', false, null, null, 2500],
        [4, 'Mroczne Imperium', true, 1500, 'own', null],
        [5, 'Mroczne Imperium', false, null, null, null],
      ],
    );
    // Nothing missing: no collection on the list.
    for (const volume of fair.collections[0].volumes) addCopy(repository, volume.id, {});
    assert.deepEqual(collectorFairList(repository, { at: AT }).collections, []);
  } finally {
    repository.close();
  }
});

test('reading: a status, the day, stars and a note per volume; the next book to read is the first owned unread one in the collection’s order', () => {
  const repository = world();
  const now = () => new Date(AT);
  try {
    const { id } = createCollection(repository, {
      name: 'WH',
      text: LIST,
      universes: ['Warhammer 40.000'],
    });
    let detail = collectionDetail(repository, id, { at: AT });
    assert.equal(detail.volumes[0].reading, null);
    assert.deepEqual(
      [detail.reading.read, detail.reading.base, detail.reading.next, detail.reading.reading],
      [0, 0, null, []],
    );
    const [v1, v2, v3, v4, v5] = detail.volumes.map((volume) => volume.id);
    // Volumes 1, 2, 4 and 5 are on the shelf; 3 is not.
    for (const volumeId of [v1, v2, v4, v5]) addCopy(repository, volumeId, {});
    // Nothing read yet: the next one is volume 1.
    detail = collectionDetail(repository, id, { at: AT });
    assert.equal(detail.reading.next.number, 1);
    assert.equal(detail.reading.base, 4);

    // Starting a book: the day is today, no finish day, no rating.
    assert.deepEqual(setReading(repository, v1, { status: 'reading' }, { now }), {
      status: 'reading',
      startedOn: '2026-11-28',
      finishedOn: null,
      rating: null,
      note: null,
    });
    detail = collectionDetail(repository, id, { at: AT });
    assert.deepEqual(
      detail.reading.reading.map((item) => item.number),
      [1],
    );
    assert.equal(detail.reading.next.number, 2, 'a book being read is not „next”');
    assert.throws(() => setReading(repository, v1, { rating: 5 }, { now }), /RATING_NEEDS_READ/);

    // Finishing: the finish day defaults to today, the start day stays; stars and a note.
    setReading(
      repository,
      v1,
      { status: 'read', rating: 4, note: '  Świetny   początek  ' },
      { now },
    );
    setReading(repository, v2, { status: 'read', finishedOn: '2026-10-05', rating: 5 }, { now });
    assert.deepEqual(collectionDetail(repository, id, { at: AT }).volumes[0].reading, {
      status: 'read',
      startedOn: '2026-11-28',
      finishedOn: '2026-11-28',
      rating: 4,
      note: 'Świetny początek',
    });
    detail = collectionDetail(repository, id, { at: AT });
    assert.deepEqual(
      [detail.reading.read, detail.reading.base, detail.reading.percent, detail.reading.average],
      [2, 4, 50, 4.5],
    );
    // Volume 3 is not owned, so the next owned unread volume in the collection's order is 4.
    assert.equal(detail.reading.next.number, 4);
    assert.equal(detail.reading.unread, 2);

    // A later field edit keeps the rest; a rating can be cleared.
    setReading(repository, v1, { note: 'Do powtórki' }, { now });
    setReading(repository, v1, { rating: null }, { now });
    const first = collectionDetail(repository, id, { at: AT }).volumes[0].reading;
    assert.deepEqual([first.note, first.rating, first.status], ['Do powtórki', null, 'read']);
    // Going back to „czytam” drops the finish day and the stars, keeps the note.
    setReading(repository, v2, { status: 'reading' }, { now });
    assert.deepEqual(collectionDetail(repository, id, { at: AT }).volumes[1].reading, {
      status: 'reading',
      startedOn: '2026-11-28',
      finishedOn: null,
      rating: null,
      note: null,
    });
    setReading(repository, v2, { status: 'read', finishedOn: '2026-10-05', rating: 5 }, { now });

    // Wrong input.
    assert.throws(() => setReading(repository, v3, { note: 'x' }, { now }), /STATUS_REQUIRED/);
    assert.throws(
      () => setReading(repository, v3, { status: 'kiedyś' }, { now }),
      /INVALID_STATUS/,
    );
    assert.throws(
      () => setReading(repository, v3, { status: 'read', rating: 6 }, { now }),
      /INVALID_RATING/,
    );
    assert.throws(
      () => setReading(repository, v3, { status: 'read', finishedOn: '2026-02-31' }, { now }),
      /INVALID_DATE/,
    );
    assert.throws(
      () => setReading(repository, v3, { status: 'read', finishedOn: '2027-01-01' }, { now }),
      /INVALID_DATE/,
    );
    assert.throws(
      () => setReading(repository, 'nie-ma', { status: 'read' }, { now }),
      /VOLUME_NOT_FOUND/,
    );

    // The history: this year, the average, the months, the spread of stars, the latest.
    setReading(repository, v3, { status: 'read', finishedOn: null, rating: 3 }, { now });
    const history = collectorHistory(repository, { at: AT }).reading;
    assert.deepEqual(
      [
        history.read,
        history.thisYear,
        history.reading,
        history.rated,
        history.average,
        history.toRead,
      ],
      [3, 2, 0, 2, 4, 2],
    );
    assert.deepEqual(history.months.at(-1), { month: '2026-11', read: 1 });
    assert.deepEqual(history.months.at(-2), { month: '2026-10', read: 1 });
    assert.deepEqual(
      history.collections.map((item) => [item.name, item.read, item.base, item.percent]),
      [['WH', 3, 5, 60]],
    );
    assert.deepEqual(
      history.ratings.map((item) => item.count),
      [0, 0, 1, 0, 1],
    );
    assert.deepEqual(
      history.recent.map((item) => item.number),
      [1, 2, 3],
    );

    // The shelf: what is being read, the next of each collection, the total progress.
    setReading(repository, v4, { status: 'reading' }, { now });
    const shelf = collectorShelf(repository, { at: AT });
    assert.deepEqual(
      shelf.reading.current.map((item) => [item.collection, item.number]),
      [['WH', 4]],
    );
    assert.deepEqual(
      shelf.reading.next.map((item) => [item.collection, item.number]),
      [['WH', 5]],
    );
    assert.deepEqual([shelf.reading.read, shelf.reading.base], [3, 5]);
    assert.equal(shelf.collections[0].reading.read, 3);

    // Unread removes the row; deleting a volume removes its reading with it.
    assert.equal(setReading(repository, v1, { status: 'unread' }, { now }), null);
    assert.equal(collectionDetail(repository, id, { at: AT }).volumes[0].reading, null);
    deleteVolume(repository, v2);
    assert.equal(
      repository.database
        .prepare('SELECT count(*) AS n FROM collector_reading WHERE volume_id=?')
        .get(v2).n,
      0,
    );
  } finally {
    repository.close();
  }
});

test('HTTP: PUT /api/collector/volumes/:id/reading sets, reads back in the detail and rejects wrong input', async () => {
  const catalog = createProductionCatalog({ databasePath: ':memory:' });
  world(catalog.repository);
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
    const made = await call('/api/collector', 'POST', {
      name: 'WH',
      text: LIST,
      universes: ['Warhammer 40.000'],
    });
    const detail = (await call(`/api/collector/series/${made.body.id}`)).body;
    const volume = detail.volumes[0];
    const set = await call(`/api/collector/volumes/${volume.id}/reading`, 'PUT', {
      status: 'read',
      finishedOn: '2026-09-01',
      rating: 5,
      note: 'Klasyka',
    });
    assert.equal(set.status, 200);
    assert.equal(set.body.reading.rating, 5);
    const after = (await call(`/api/collector/series/${made.body.id}`)).body;
    assert.deepEqual([after.volumes[0].reading.finishedOn, after.reading.read], ['2026-09-01', 1]);
    const bad = await call(`/api/collector/volumes/${volume.id}/reading`, 'PUT', {
      status: 'read',
      rating: 9,
    });
    assert.equal(bad.status, 400);
    assert.equal(
      (await call('/api/collector/volumes/nie-ma/reading', 'PUT', { status: 'read' })).status,
      404,
    );
    assert.equal((await call('/api/collector/history')).body.reading.read, 1);
    const unread = await call(`/api/collector/volumes/${volume.id}/reading`, 'PUT', {
      status: 'unread',
    });
    assert.deepEqual(unread.body, { reading: null });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    catalog.close?.();
  }
});

test('a book new to the catalogue joins its missing volume on its own; an unchanged catalogue is not matched again', () => {
  const repository = world();
  try {
    const { id } = createCollection(repository, {
      name: 'WH',
      text: LIST,
      universes: ['Warhammer 40.000'],
    });
    const linked = () =>
      collectionDetail(repository, id, { at: AT })
        .volumes.filter((volume) => volume.works.length)
        .map((volume) => volume.number);
    assert.equal(refreshCollectorLinks(repository), 1); // the first look stamps the catalogue
    assert.equal(refreshCollectorLinks(repository), 0);
    assert.deepEqual(linked(), [1, 2, 4, 5]);
    // The sniper found „Nekropolia” and the identification made its book.
    repository.createWork({ id: 'necro', title: 'Nekropolia', authors: ['Abnett, Dan'] });
    repository.createEdition({ id: 'e_necro', workId: 'necro', title: 'Nekropolia' });
    repository.database
      .prepare(
        "INSERT INTO edition_series(edition_id, name, normalized_name, kind, source) VALUES ('e_necro', 'Warhammer 40.000', 'warhammer 40 000', 'universe', 'test')",
      )
      .run();
    assert.equal(refreshCollectorLinks(repository), 1);
    assert.deepEqual(linked(), [1, 2, 3, 4, 5]);
    assert.equal(refreshCollectorLinks(repository), 0);
  } finally {
    repository.close();
  }
});

test('the stamp sees an ISBN added to a known edition and an original title filled in without updated_at', () => {
  const repository = new SqliteCatalogRepository(':memory:');
  try {
    // Two books outside any universe: only the ISBN or the original title can link them.
    repository.createWork({ id: 'a', title: 'Czarna księga', authors: ['X'] });
    repository.createEdition({ id: 'e_a', workId: 'a', title: 'Czarna księga' });
    repository.createWork({ id: 'b', title: 'Zupełnie inny tytuł', authors: ['Y'] });
    repository.createEdition({ id: 'e_b', workId: 'b', title: 'Zupełnie inny tytuł' });
    const { id } = createCollection(repository, {
      name: 'Próba',
      text: '1. Tom pierwszy (Book One)\n2. Tom drugi',
    });
    const volumes = collectionDetail(repository, id, { at: AT }).volumes;
    editVolume(repository, volumes[1].id, { title: 'Tom drugi', isbns: '978-83-7319-603-2' });
    refreshCollectorLinks(repository);
    const linked = () =>
      collectionDetail(repository, id, { at: AT })
        .volumes.filter((volume) => volume.works.length)
        .map((volume) => [volume.number, volume.works.map((work) => work.workId)]);
    assert.deepEqual(linked(), []);
    repository.attachIdentifier('e_a', 'isbn13', '9788373196032');
    assert.equal(refreshCollectorLinks(repository), 1);
    assert.deepEqual(linked(), [[2, ['a']]]);
    const before = repository.database
      .prepare("SELECT updated_at FROM editions WHERE id='e_b'")
      .get();
    repository.database
      .prepare("UPDATE editions SET original_title='Book One' WHERE id='e_b'")
      .run();
    assert.deepEqual(
      repository.database.prepare("SELECT updated_at FROM editions WHERE id='e_b'").get(),
      before,
    );
    assert.equal(refreshCollectorLinks(repository), 1);
    assert.deepEqual(linked(), [
      [1, ['b']],
      [2, ['a']],
    ]);
  } finally {
    repository.close();
  }
});

test('Braki: a book that is a volume of two collections is one row with the other volume, counted once in the cost', () => {
  const repository = world();
  try {
    createCollection(repository, { name: 'Duchy', text: LIST, universes: ['Warhammer 40.000'] });
    createCollection(repository, {
      name: 'Abnett',
      text: '7. Komisarz Gaunt',
      universes: ['Warhammer 40.000'],
    });
    const hunt = collectorHunt(repository, { at: AT });
    const rows = hunt.items.filter((item) => item.cheapest.offerId === 'Vinted:1');
    assert.equal(rows.length, 1);
    assert.deepEqual(
      [rows[0].collection, rows[0].number, rows[0].also.map((o) => [o.collection, o.number])],
      ['Duchy', 2, [['Abnett', 7]]],
    );
    assert.equal(hunt.summary.withOffer, 2);
    assert.equal(hunt.summary.books, 1);
    assert.equal(hunt.summary.cost, 2500);
    const shelf = collectorShelf(repository, { at: AT });
    assert.equal(shelf.finishAll, 2500);
    // On the fair list the book is one line in the first collection, the second still counts it.
    const fair = collectorFairList(repository, { at: AT });
    const duchy = fair.collections.find((item) => item.name === 'Duchy');
    assert.deepEqual(
      duchy.volumes.filter((volume) => volume.number === 2).map((volume) => volume.also),
      [['Abnett t. 7']],
    );
    assert.equal(
      fair.collections.find((item) => item.name === 'Abnett'),
      undefined,
    );
    assert.equal(fair.summary.missing, duchy.volumes.length);
    // „Kupiłem — w drodze” on the row: both volumes get a copy on its way, a second click adds none.
    const ids = [rows[0].volumeId, ...rows[0].also.map((other) => other.volumeId)];
    assert.deepEqual(markVolumesOrdered(repository, ids), { ordered: 2 });
    assert.deepEqual(markVolumesOrdered(repository, ids), { ordered: 0 });
    assert.equal(
      Number(
        repository.database
          .prepare("SELECT count(*) AS n FROM collector_copies WHERE status='ordered'")
          .get().n,
      ),
      2,
    );
    assert.throws(() => markVolumesOrdered(repository, []), /NO_VOLUMES/);
    assert.equal(
      shelf.collections.reduce((sum, item) => sum + item.totals.finishCost, 0),
      5000,
    );
  } finally {
    repository.close();
  }
});

test('Łowca: a book of the collection universe that no volume is fits it; adopting makes it the next volume with the copy', () => {
  const repository = world();
  try {
    const { id } = createCollection(repository, {
      name: 'WH',
      text: LIST,
      universes: ['Warhammer 40.000'],
    });
    createCollection(repository, { name: 'Inna', text: '1. Coś innego' });
    // „Legion nieśmiertelnych” is of the universe but no volume of the list.
    assert.deepEqual(
      collectorFitsOfWork(repository, 'other').map((fit) => [
        fit.collection,
        fit.byName,
        fit.number,
      ]),
      [['WH', false, 6]],
    );
    // A volume already: no fit.
    assert.deepEqual(collectorFitsOfWork(repository, 'gaunt'), []);
    repository.attachIdentifier('e_other', 'isbn13', '9788373196032');
    const adopted = adoptWork(repository, id, {
      workId: 'other',
      editionId: 'e_other',
      status: 'ordered',
      pricePaid: 1500,
    });
    assert.equal(adopted.number, 6);
    const volume = collectionDetail(repository, id, { at: AT }).volumes.find(
      (item) => item.id === adopted.volumeId,
    );
    assert.deepEqual(
      [
        volume.title,
        JSON.parse(
          repository.database
            .prepare('SELECT isbns_json FROM collector_volumes WHERE id=?')
            .get(volume.id).isbns_json,
        ),
        volume.state,
        volume.works.map((work) => [work.workId, work.by]),
      ],
      ['Legion nieśmiertelnych', ['9788373196032'], 'ordered', [['other', 'manual']]],
    );
    assert.deepEqual(collectorFitsOfWork(repository, 'other'), []);
    // Marked as not belonging: no fit either.
    repository.createWork({ id: 'more', title: 'Ksenos', authors: ['Abnett, Dan'] });
    repository.createEdition({ id: 'e_more', workId: 'more', title: 'Ksenos' });
    repository.database
      .prepare(
        "INSERT INTO edition_series(edition_id, name, normalized_name, kind, source) VALUES ('e_more', 'Warhammer 40.000', 'warhammer 40 000', 'universe', 'test')",
      )
      .run();
    assert.equal(collectorFitsOfWork(repository, 'more').length, 1);
    ignoreWork(repository, id, { workId: 'more' });
    assert.deepEqual(collectorFitsOfWork(repository, 'more'), []);
    assert.throws(() => adoptWork(repository, id, { workId: 'nope' }), /WORK_NOT_FOUND/);
  } finally {
    repository.close();
  }
});

test('adopting is safe: a second click, a volume listing the same ISBN, a bad price, a removed book or an edition of another book', () => {
  const repository = world();
  try {
    const { id } = createCollection(repository, {
      name: 'WH',
      text: LIST,
      universes: ['Warhammer 40.000'],
    });
    const count = () =>
      Number(
        repository.database
          .prepare('SELECT count(*) AS n FROM collector_volumes WHERE series_id=?')
          .get(id).n,
      );
    const before = count();
    // A bad price: nothing written.
    assert.throws(
      () => adoptWork(repository, id, { workId: 'other', status: 'owned', pricePaid: -5 }),
      /INVALID/,
    );
    assert.equal(count(), before);
    assert.throws(
      () => adoptWork(repository, id, { workId: 'other', editionId: 'e_gaunt' }),
      /EDITION_NOT_OF_WORK/,
    );
    const first = adoptWork(repository, id, { workId: 'other', status: 'ordered' });
    const again = adoptWork(repository, id, { workId: 'other', status: 'ordered' });
    assert.deepEqual(
      [first.added, again.added, again.volumeId === first.volumeId, again.copy, count()],
      [true, false, true, null, before + 1],
    );
    // A volume of the list already has the edition's ISBN: the book goes there, no new volume.
    repository.createWork({ id: 'necro', title: 'Nekropolia (wyd. 2)', authors: ['Abnett, Dan'] });
    repository.createEdition({ id: 'e_necro', workId: 'necro', title: 'Nekropolia' });
    repository.attachIdentifier('e_necro', 'isbn13', '9788373196032');
    const necropolis = collectionDetail(repository, id, { at: AT }).volumes.find(
      (volume) => volume.number === 3,
    );
    editVolume(repository, necropolis.id, { isbns: '978-83-7319-603-2' });
    assert.deepEqual(collectorFitsOfWork(repository, 'necro'), []);
    const into = adoptWork(repository, id, { workId: 'necro', editionId: 'e_necro' });
    assert.deepEqual([into.added, into.number, count()], [false, 3, before + 1]);
    // A book removed from the catalogue is neither suggested nor adopted.
    repository.createWork({ id: 'gone', title: 'Usunięta', authors: ['X'] });
    repository.database
      .prepare(
        "INSERT INTO removed_works(work_id, title, removed_at) VALUES ('gone', 'Usunięta', 'x')",
      )
      .run();
    assert.throws(() => adoptWork(repository, id, { workId: 'gone' }), /WORK_REMOVED/);
  } finally {
    repository.close();
  }
});

test('„Regał”: a spine per volume in the collection order, skipped left out, a deal under the valuation or the owner’s price', () => {
  const volume = (id, number, section, state, cheapest = null, extra = {}) => ({
    id,
    number,
    title: `T${number}`,
    section,
    state,
    cover: null,
    reading: null,
    priority: false,
    maxPrice: null,
    cheapest,
    ...extra,
  });
  const spines = shelfSpines({
    sections: ['B', 'A'],
    volumes: [
      volume('a1', 1, 'A', 'owned', null, { reading: { status: 'read' } }),
      volume('b2', 2, 'B', 'missing', { price: 3000, saving: 500 }),
      volume('b1', 1, 'B', 'missing', { price: 3000, saving: -100 }, { maxPrice: 3000 }),
      volume('x5', 5, null, 'missing', { price: 4000, saving: null }),
      volume('x1', 1, null, 'skipped'),
    ],
  });
  assert.deepEqual(
    spines.map((spine) => [spine.id, spine.price, spine.deal]),
    [
      ['x5', 4000, false],
      ['b1', 3000, true],
      ['b2', 3000, true],
      ['a1', null, false],
    ],
  );
  assert.equal(spines.at(-1).read, 'read');
});

test('„Blisko mety”: a started sub-series 1–3 offers from complete; the whole collection too; never one without offers', () => {
  const offer = (price) => ({
    price,
    url: `https://www.vinted.pl/items/${price}`,
    source: 'Vinted',
  });
  const v = (id, number, section, state, cheapest = null) => ({
    id,
    number,
    title: `T${number}`,
    section,
    state,
    cover: null,
    cheapest,
  });
  const lines = finishLineOf({
    id: 's',
    name: 'WH',
    sections: ['A', 'B', 'C'],
    volumes: [
      v('a1', 1, 'A', 'owned'),
      v('a2', 2, 'A', 'missing', offer(2000)),
      v('a3', 3, 'A', 'skipped'),
      v('b1', 1, 'B', 'owned'),
      v('b2', 2, 'B', 'missing', null),
      v('c1', 1, 'C', 'missing', offer(1000)),
      v('c2', 2, 'C', 'missing', offer(1000)),
    ],
  });
  assert.deepEqual(
    lines.map((line) => [
      line.section,
      line.have,
      line.total,
      line.cost,
      line.missing.map((item) => item.volumeId),
    ]),
    [['A', 1, 2, 2000, ['a2']]],
    'B has a volume without an offer, C is not started, the whole misses 4',
  );
  const whole = finishLineOf({
    id: 's',
    name: 'Mała',
    volumes: [
      v('x1', 1, null, 'owned'),
      v('x2', 2, null, 'ordered'),
      v('x3', 3, null, 'missing', offer(500)),
    ],
  });
  assert.deepEqual(
    whole.map((line) => [line.section, line.whole, line.have, line.total]),
    [[null, true, 2, 3]],
  );
});

test('„Blisko mety”: one line per set of volumes to buy; the volumes without a sub-series are named so', () => {
  const offer = (price) => ({
    price,
    url: `https://www.vinted.pl/items/${price}`,
    source: 'Vinted',
  });
  const v = (id, number, section, state, cheapest = null) => ({
    id,
    number,
    title: `T${number}`,
    section,
    state,
    cover: null,
    cheapest,
  });
  // One sub-series holds every volume: the sub-series and the whole are the same purchase.
  const one = finishLineOf({
    id: 's',
    name: 'WH',
    sections: ['A'],
    volumes: [v('a1', 1, 'A', 'owned'), v('a2', 2, 'A', 'missing', offer(100))],
  });
  assert.deepEqual(
    one.map((line) => [line.section, line.whole]),
    [[null, true]],
  );
  // Only one sub-series misses anything: the collection line, not both.
  const two = finishLineOf({
    id: 's',
    name: 'WH',
    sections: ['A', 'B'],
    volumes: [
      v('a1', 1, 'A', 'owned'),
      v('a2', 2, 'A', 'missing', offer(100)),
      v('b1', 1, 'B', 'owned'),
      v('b2', 2, 'B', 'ordered'),
    ],
  });
  assert.equal(two.length, 1);
  assert.equal(two[0].whole, true);
  assert.equal(two[0].owned, 2);
  assert.equal(two[0].have, 3);
  const loose = finishLineOf({
    id: 's',
    name: 'WH',
    sections: ['A'],
    volumes: [
      v('x1', 1, null, 'owned'),
      v('x2', 2, null, 'missing', offer(100)),
      v('a1', 1, 'A', 'missing'),
      v('a2', 2, 'A', 'missing'),
      v('a3', 3, 'A', 'missing'),
    ],
  });
  assert.deepEqual(
    loose.map((line) => [line.loose, line.whole]),
    [[true, false]],
  );
});

test('„Budżet miesiąca”: what this Polish month cost, the plan that fits the rest, set and cleared over HTTP', async () => {
  const { budgetPlan, collectorBudget, setBudget, spentInMonth } =
    await import('../src/collector-budget.mjs');
  const item = (n, price, extra = {}) => ({
    volumeId: `v${n}`,
    collectionId: 's',
    collection: 'WH',
    number: n,
    title: `T${n}`,
    cheapest: { price, url: `https://www.vinted.pl/items/${n}`, saving: 0 },
    ...extra,
  });
  const planned = budgetPlan(
    [item(1, 3000), item(2, 9000), item(3, 2000, { inBudget: true })],
    6000,
  );
  assert.deepEqual(
    planned.plan.map((row) => [row.volumeId, row.deal]),
    [
      ['v1', false],
      ['v3', true],
    ],
  );
  assert.equal(planned.total, 5000);
  const repository = new SqliteCatalogRepository(':memory:');
  try {
    const now = () => new Date('2026-11-29T10:00:00Z');
    assert.equal(collectorBudget(repository, [], { at: now().getTime() }), null);
    const created = createCollection(repository, { name: 'WH', text: 'Jeden\nDwa' }, { now });
    const detail = collectionDetail(repository, created.id);
    addCopy(
      repository,
      detail.volumes[0].id,
      { status: 'owned', pricePaid: 2500, acquiredOn: '2026-11-03' },
      { now },
    );
    addCopy(
      repository,
      detail.volumes[1].id,
      { status: 'owned', pricePaid: 9900, acquiredOn: '2026-10-31' },
      { now },
    );
    assert.deepEqual(spentInMonth(repository, '2026-11'), { spent: 2500, copies: 1 });
    setBudget(repository, 10000, { now });
    const budget = collectorBudget(repository, [item(5, 8000), item(6, 7000)], {
      at: now().getTime(),
    });
    assert.deepEqual(
      [budget.month, budget.spent, budget.left, budget.plan.map((row) => row.volumeId)],
      ['2026-11', 2500, 7500, ['v6']],
    );
    assert.throws(() => setBudget(repository, 1.5), /INVALID_BUDGET/);
    setBudget(repository, null);
    assert.equal(collectorBudget(repository, [], { at: now().getTime() }), null);
  } finally {
    repository.close?.();
  }
});
