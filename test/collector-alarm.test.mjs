import assert from 'node:assert/strict';
import test from 'node:test';

import { collectorAlarms } from '../src/collector-alarm.mjs';
import { recordDealAlerts, listDealAlerts } from '../src/deal-alerts.mjs';
import { listDeals } from '../src/deals.mjs';
import { dealsForWorks } from '../src/my-series.mjs';
import { dealMessage } from '../src/push-notify.mjs';
import {
  addCopy,
  collectionDetail,
  collectorPhrases,
  collectorWantedWorkIds,
  createCollection,
  updateVolume,
} from '../src/collector.mjs';
import { SqliteCatalogRepository } from '../src/sqlite-catalog-repository.mjs';

const AT = Date.parse('2026-11-28T12:00:00Z');
const LIST = `### Herezja Horusa
1. Wschodzący Horus (Horus Rising)
2. Fałszywi bogowie (False Gods)
3. Nemezis (Nemesis)`;

/** Three Horus Heresy books (universe metadata); Nemesis has two offers, one by edition, one unassigned. */
function world(repository = new SqliteCatalogRepository(':memory:'), { language = null } = {}) {
  const book = (id, title, original, lang = null) => {
    repository.createWork({ id, title, authors: ['Abnett, Dan'] });
    repository.createEdition({ id: `e_${id}`, workId: id, title });
    repository.database
      .prepare('UPDATE editions SET original_title=?, language=? WHERE id=?')
      .run(original, lang, `e_${id}`);
    repository.database
      .prepare(
        "INSERT INTO edition_series(edition_id, name, normalized_name, kind, source) VALUES (?, 'Herezja Horusa', 'herezja horusa', 'universe', 'test')",
      )
      .run(`e_${id}`);
  };
  book('rising', 'Wschodzący Horus', 'Horus Rising');
  book('gods', 'Fałszywi bogowie', 'False Gods');
  book('nemesis', 'Nemezis', 'Nemesis', language);
  const offer = (id, title, price, edition) => {
    repository.upsertOffer({
      id,
      source: 'Vinted',
      normalizedUrl: `https://www.vinted.pl/items/${id.replace(':', '-')}`,
      originalTitle: title,
      currentPrice: price,
      conditionClass: 'good',
      availability: 'available',
      firstSeenAt: new Date(AT - 3_600_000).toISOString(),
    });
    if (edition)
      repository.assignOfferToEdition(id, edition, {
        id: `m_${id}`,
        method: 'manual',
        status: 'active',
      });
  };
  offer('Vinted:n1', 'Nemezis Abnett', 2200, 'e_nemesis');
  // Same title, no edition (no ISBN evidence): never reaches the volume.
  offer('Vinted:n2', 'Nemezis Abnett', 1000, null);
  offer('Vinted:r1', 'Wschodzący Horus', 2200, 'e_rising');
  return repository;
}

test('a missing volume with „Kupuję do” turns an offer of its book at or under that price into a deal, with no valuation', () => {
  const repository = world();
  try {
    const { id } = createCollection(repository, {
      name: 'Herezja Horusa',
      text: LIST,
      universes: ['Herezja Horusa'],
    });
    const volumes = collectionDetail(repository, id, { at: AT }).volumes;
    // No price set: nothing is a deal (one offer per edition = no market).
    assert.deepEqual(listDeals(repository, { at: AT }).items, []);
    updateVolume(repository, volumes[2].id, { maxPrice: 2500 });
    updateVolume(repository, volumes[0].id, { maxPrice: 2000 });
    const items = listDeals(repository, { at: AT }).items;
    // Nemezis 22 zł <= 25 zł; Wschodzący Horus 22 zł > 20 zł; the unassigned offer is never matched by title.
    assert.deepEqual(
      items.map((item) => [item.offerId, item.alarm]),
      [['Vinted:n1', { maxPrice: 2500, label: 't. 3 Nemezis (Herezja Horusa)' }]],
    );
    assert.equal(items[0].saving, 300);
    assert.equal(items[0].target, undefined, 'it is not the owner’s edition target');
    assert.equal(items[0].confidenceLabel, 'Twoja cena (alarm tomu)');
    // „Okazje” of the Mój mode keep it.
    const mine = dealsForWorks(
      { items },
      collectorWantedWorkIds(repository),
      new Map([['nemesis', { series: ['Herezja Horusa t. 3'] }]]),
    );
    assert.equal(mine.items.length, 1);
    assert.deepEqual(mine.items[0].mySeries, ['Herezja Horusa t. 3']);
  } finally {
    repository.close();
  }
});

test('the alarm is off when the volume is owned or skipped, the price is higher, or the edition is foreign', () => {
  const repository = world();
  try {
    const { id } = createCollection(repository, {
      name: 'Herezja Horusa',
      text: LIST,
      universes: ['Herezja Horusa'],
    });
    const volume = collectionDetail(repository, id, { at: AT }).volumes[2];
    updateVolume(repository, volume.id, { maxPrice: 2500 });
    const meets = () => collectorAlarms(repository)('e_nemesis', 'nemesis', 2200);
    assert.equal(meets()?.maxPrice, 2500);
    assert.equal(collectorAlarms(repository)('e_nemesis', 'nemesis', 2501), null);
    updateVolume(repository, volume.id, { skipped: true });
    assert.equal(meets(), null);
    updateVolume(repository, volume.id, { skipped: false });
    assert.equal(meets()?.maxPrice, 2500);
    repository.database.prepare("UPDATE editions SET language='en' WHERE id='e_nemesis'").run();
    assert.equal(meets(), null, 'only Polish editions, as the work targets');
    repository.database.prepare("UPDATE editions SET language='pl' WHERE id='e_nemesis'").run();
    assert.equal(meets()?.maxPrice, 2500);
    addCopy(repository, volume.id, {});
    assert.equal(meets(), null, 'a volume on the shelf needs no alarm');
  } finally {
    repository.close();
  }
});

test('the alarm is announced once, with its own text, and shown in the list of alerts', () => {
  const repository = world();
  try {
    const { id } = createCollection(repository, {
      name: 'Herezja Horusa',
      text: LIST,
      universes: ['Herezja Horusa'],
    });
    const volumes = collectionDetail(repository, id, { at: AT }).volumes;
    updateVolume(repository, volumes[2].id, { maxPrice: 2500 });
    const fresh = recordDealAlerts(repository, { at: AT });
    assert.deepEqual(
      fresh.map((item) => item.offerId),
      ['Vinted:n1'],
    );
    assert.deepEqual(
      recordDealAlerts(repository, { at: AT }),
      [],
      'the same listing is not announced again',
    );
    const message = dealMessage(fresh);
    assert.equal(message.title, '★ t. 3 Nemezis (Herezja Horusa) za 22 zł');
    assert.equal(message.body, 'Twoja cena do 25 zł · Vinted');
    const listed = listDealAlerts(repository).items[0];
    assert.deepEqual(listed.alarm, { maxPrice: 2500, label: 't. 3 Nemezis (Herezja Horusa)' });
    // In a batch the alarm goes first and says the price.
    const batch = dealMessage([
      { offerId: 'x', title: 'Mort', source: 'Vinted', price: 1000, worth: 5000, saving: 4000 },
      ...fresh,
    ]);
    assert.equal(batch.title, '2 nowe okazje');
    assert.equal(batch.body.split('\n')[0], '★ t. 3 Nemezis (Herezja Horusa) — 22 zł (do 25 zł)');
  } finally {
    repository.close();
  }
});

test('a title with the letter s keeps it in the notification', () => {
  const message = dealMessage([
    {
      offerId: 'a',
      title: 'x',
      workTitle: 'Nemezis sosnowa',
      source: 'Vinted',
      price: 1000,
      worth: 2000,
      saving: 1000,
    },
  ]);
  assert.equal(message.title, 'Okazja: Nemezis sosnowa');
});

test('sniper phrases: wanted most first, then volumes with a price, then the rest', () => {
  const repository = world();
  try {
    const { id } = createCollection(repository, {
      name: 'Herezja Horusa',
      text: LIST,
      universes: ['Herezja Horusa'],
    });
    const volumes = collectionDetail(repository, id, { at: AT }).volumes;
    assert.deepEqual(collectorPhrases(repository), [
      'Wschodzący Horus',
      'Fałszywi bogowie',
      'Nemezis Abnett',
    ]);
    updateVolume(repository, volumes[2].id, { maxPrice: 2500 });
    assert.equal(collectorPhrases(repository)[0], 'Nemezis Abnett');
    updateVolume(repository, volumes[1].id, { priority: true });
    assert.deepEqual(collectorPhrases(repository).slice(0, 2), [
      'Fałszywi bogowie',
      'Nemezis Abnett',
    ]);
  } finally {
    repository.close();
  }
});
