import assert from 'node:assert/strict';
import test from 'node:test';

import {
  addCopy,
  collectionDetail,
  createCollection,
  deleteVolume,
  linkWork,
} from '../src/collector.mjs';
import {
  betterOffers,
  collectorUpgrades,
  setUpgradeWish,
  upgradeWishes,
} from '../src/collector-upgrade.mjs';
import { SqliteCatalogRepository } from '../src/sqlite-catalog-repository.mjs';

const AT = Date.parse('2026-11-29T12:00:00Z');

test('better offers: buyable, priced, at least the wanted condition, cheapest first; unknown never counts', () => {
  const offer = (price, condition, buyable = true) => ({ price, condition, buyable });
  const offers = [
    offer(3000, 'new'),
    offer(1500, 'good'),
    offer(1000, 'unknown'),
    offer(900, 'very_good', false),
    offer(2000, 'very_good'),
    offer(null, 'new'),
  ];
  assert.deepEqual(
    betterOffers(offers, 'very_good').map((item) => item.price),
    [2000, 3000],
  );
  assert.deepEqual(
    betterOffers(offers, 'good').map((item) => item.price),
    [1500, 2000, 3000],
  );
});

test('looking for a better copy: offers of the volume in that condition, the owner’s copy; a removed volume drops out', () => {
  const repository = new SqliteCatalogRepository(':memory:');
  try {
    repository.createWork({ id: 'w', title: 'Nekropolia', authors: ['Abnett'] });
    repository.createEdition({ id: 'e', workId: 'w', title: 'Nekropolia' });
    const { id } = createCollection(repository, { name: 'WH', text: '1. Nekropolia\n2. Zdrajca' });
    const [first, second] = collectionDetail(repository, id, { at: AT }).volumes;
    linkWork(repository, first.id, { workId: 'w' });
    addCopy(repository, first.id, { condition: 'satisfactory' });
    const offer = (n, price, condition) => {
      repository.upsertOffer({
        id: `Vinted:${n}`,
        source: 'Vinted',
        normalizedUrl: `https://www.vinted.pl/items/${n}`,
        originalTitle: 'Nekropolia',
        currentPrice: price,
        conditionClass: condition,
        availability: 'available',
        firstSeenAt: new Date(AT - 3_600_000).toISOString(),
      });
      repository.assignOfferToEdition(`Vinted:${n}`, 'e', {
        id: `m${n}`,
        method: 'manual',
        status: 'active',
      });
    };
    offer(1, 1200, 'satisfactory');
    offer(2, 2500, 'very_good');
    offer(3, 3900, 'new');
    assert.throws(
      () => setUpgradeWish(repository, first.id, { condition: 'poor' }),
      /INVALID_CONDITION/,
    );
    assert.throws(
      () => setUpgradeWish(repository, 'nope', { condition: 'good' }),
      /VOLUME_NOT_FOUND/,
    );
    setUpgradeWish(repository, first.id, { condition: 'very_good' });
    setUpgradeWish(repository, second.id, { condition: 'new' });
    const upgrades = collectorUpgrades(repository, { at: AT });
    assert.deepEqual(upgrades.summary, { wanted: 2, withOffer: 1 });
    assert.deepEqual(
      upgrades.items.map((item) => [
        item.number,
        item.own,
        item.wanted,
        item.offers,
        item.best?.price ?? null,
        item.best?.condition ?? null,
      ]),
      [
        [1, 'satisfactory', 'very_good', 2, 2500, 'very_good'],
        [2, null, 'new', 0, null, null],
      ],
    );
    setUpgradeWish(repository, first.id, { condition: null });
    deleteVolume(repository, second.id);
    assert.deepEqual(upgradeWishes(repository), { [second.id]: 'new' });
    assert.deepEqual(collectorUpgrades(repository, { at: AT }).items, []);
  } finally {
    repository.close();
  }
});
