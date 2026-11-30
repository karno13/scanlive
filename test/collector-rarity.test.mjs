import assert from 'node:assert/strict';
import test from 'node:test';

import {
  addCopy,
  collectionDetail,
  collectorFairList,
  collectorHunt,
  createCollection,
  linkWork,
} from '../src/collector.mjs';
import { pulseOf, volumePulses } from '../src/collector-rarity.mjs';
import { SqliteCatalogRepository } from '../src/sqlite-catalog-repository.mjs';

const DAY = 86_400_000;
const AT = Date.parse('2026-11-29T12:00:00Z');

test('pulse: appearances in the window, how often, the last one, the median; no level while the app is young', () => {
  const seen = (days, price = 2000, buyable = false) => ({
    seenAt: AT - days * DAY,
    price,
    buyable,
  });
  const rare = pulseOf([seen(10, 3000, true), seen(100)], { at: AT, since: AT - 200 * DAY });
  assert.deepEqual(rare, {
    level: 'rare',
    listings: 2,
    windowDays: 200,
    everyDays: 100,
    lastDays: 10,
    median: 2500,
    buyable: 1,
  });
  const common = pulseOf(
    Array.from({ length: 10 }, (_, index) => seen(index * 3)),
    { at: AT, since: AT - 60 * DAY },
  );
  assert.equal(common.level, 'common');
  assert.equal(common.everyDays, 6);
  assert.equal(pulseOf([seen(5), seen(20)], { at: AT, since: AT - 60 * DAY }).level, 'uncommon');
  assert.equal(pulseOf([], { at: AT, since: AT - 90 * DAY }).level, 'unseen');
  assert.equal(
    pulseOf([], { at: AT, since: AT - 90 * DAY, linked: false }).level,
    null,
    'a volume without a catalogue book is unknown, not rare',
  );
  assert.equal(
    pulseOf([seen(3)], { at: AT, since: AT - 27 * DAY }).level,
    'rare',
    'one listing in the whole (young) window is rare',
  );
  assert.equal(pulseOf([], { at: AT, since: AT - 10 * DAY }).level, null, 'too early to say');
  assert.equal(pulseOf([], { at: AT, since: null }).level, null);
  const old = pulseOf([seen(500)], { at: AT, since: AT - 900 * DAY });
  assert.equal(old.windowDays, 365, 'the window is a year at most');
  assert.equal(old.listings, 0);
  assert.equal(old.lastDays, 500);
  assert.equal(old.level, 'unseen');
});

test('rarity of collection volumes: through the linked books’ editions only, in the detail, the hunt and the fair list', () => {
  const repository = new SqliteCatalogRepository(':memory:');
  try {
    for (const [id, title] of [
      ['w1', 'Nekropolia'],
      ['w2', 'Zdrajca'],
      ['w3', 'Inna'],
    ]) {
      repository.createWork({ id, title, authors: ['Abnett'] });
      repository.createEdition({ id: `e${id}`, workId: id, title });
    }
    const offer = (n, edition, daysAgo, price, availability = 'sold') => {
      repository.upsertOffer({
        id: `Vinted:${n}`,
        source: 'Vinted',
        normalizedUrl: `https://www.vinted.pl/items/${n}`,
        originalTitle: 'x',
        currentPrice: price,
        availability,
        firstSeenAt: new Date(AT - daysAgo * DAY).toISOString(),
      });
      repository.assignOfferToEdition(`Vinted:${n}`, edition, {
        id: `m${n}`,
        method: 'manual',
        status: 'active',
      });
    };
    // The app has seen offers for 120 days (offer 0 of an unrelated book).
    offer(0, 'ew3', 120, 1000);
    offer(1, 'ew1', 2, 4000, 'available');
    for (let n = 2; n < 16; n += 1) offer(n, 'ew2', n * 5, 2000);
    const { id } = createCollection(repository, {
      name: 'WH',
      text: '1. Nekropolia\n2. Zdrajca\n3. Nieznany',
    });
    const [first, second, third] = collectionDetail(repository, id, { at: AT }).volumes;
    linkWork(repository, first.id, { workId: 'w1' });
    linkWork(repository, second.id, { workId: 'w2' });
    const pulses = volumePulses(repository, [first.id, second.id, third.id], { at: AT });
    assert.deepEqual(
      [first, second, third].map((volume) => [
        pulses.get(volume.id)?.level,
        pulses.get(volume.id)?.listings,
      ]),
      [
        ['rare', 1],
        ['common', 14],
        [null, 0],
      ],
    );
    const detail = collectionDetail(repository, id, { at: AT });
    assert.equal(detail.volumes[0].pulse.everyDays, 120);
    assert.equal(detail.volumes[0].pulse.lastDays, 2);

    const hunt = collectorHunt(repository, { at: AT });
    assert.deepEqual(
      hunt.items.map((item) => [item.number, item.rare]),
      [[1, true]],
    );
    assert.equal(hunt.summary.rare, 1);
    const fair = collectorFairList(repository, { at: AT });
    assert.deepEqual(
      fair.collections[0].volumes.map((volume) => [volume.number, volume.rare]),
      [
        [1, true],
        [2, false],
        [3, false],
      ],
    );
    // A removed link stops counting; an owned volume is not missing any more but keeps its pulse.
    linkWork(repository, first.id, { workId: 'w1', exclude: true });
    assert.equal(volumePulses(repository, [first.id], { at: AT }).get(first.id)?.listings, 0);
    addCopy(repository, second.id, {});
    assert.equal(collectionDetail(repository, id, { at: AT }).volumes[1].pulse.level, 'common');
  } finally {
    repository.close();
  }
});
