import assert from 'node:assert/strict';
import test from 'node:test';

import {
  addCopy,
  collectionDetail,
  collectorHunt,
  createCollection,
  linkWork,
  updateVolume,
} from '../src/collector.mjs';
import { SqliteCatalogRepository } from '../src/sqlite-catalog-repository.mjs';

const AT = Date.parse('2026-11-29T12:00:00Z');

test('one seller, several missing volumes: grouped per seller through the linked books’ editions, cheapest offer per volume, shipping saved', () => {
  const repository = new SqliteCatalogRepository(':memory:');
  try {
    for (const n of [1, 2, 3, 4]) {
      repository.createWork({ id: `w${n}`, title: `Tom ${n}`, authors: ['Abnett'] });
      repository.createEdition({ id: `e${n}`, workId: `w${n}`, title: `Tom ${n}` });
    }
    repository.createWork({ id: 'other', title: 'Obca', authors: ['X'] });
    repository.createEdition({ id: 'eo', workId: 'other', title: 'Obca' });
    let next = 0;
    const offer = (
      edition,
      seller,
      price,
      { shipping = null, availability = 'available' } = {},
    ) => {
      next += 1;
      repository.upsertOffer({
        id: `Vinted:${next}`,
        source: 'Vinted',
        normalizedUrl: `https://www.vinted.pl/items/${next}`,
        originalTitle: 'x',
        currentPrice: price,
        availability,
        sellerId: seller,
        sellerName: seller ? `Sklep ${seller}` : null,
        shippingCost: shipping,
        firstSeenAt: new Date(AT - 3_600_000).toISOString(),
      });
      repository.assignOfferToEdition(`Vinted:${next}`, edition, {
        id: `m${next}`,
        method: 'manual',
        status: 'active',
      });
    };
    const { id } = createCollection(repository, {
      name: 'WH',
      text: '1. Tom 1\n2. Tom 2\n3. Tom 3\n4. Tom 4',
    });
    const volumes = collectionDetail(repository, id, { at: AT }).volumes;
    volumes.forEach((volume, index) =>
      linkWork(repository, volume.id, { workId: `w${index + 1}` }),
    );
    updateVolume(repository, volumes[1].id, { priority: true });
    offer('e1', 'a', 3000, { shipping: 1099 });
    offer('e1', 'a', 2500, { shipping: 1299 }); // the cheaper offer of the same volume counts once
    offer('e2', 'a', 4000);
    offer('e3', 'a', 1000, { availability: 'sold' }); // sold: not buyable
    offer('e3', 'b', 2000);
    offer('e4', 'b', 2200);
    offer('e4', 'c', 1500); // only one volume at c
    offer('eo', 'c', 900); // not a volume
    offer('e2', null, 100); // no seller
    offer('e4', 'd', 1800);
    offer('e3', 'd', 1900);
    addCopy(repository, volumes[3].id, {}); // volume 4 is owned now: not missing

    const shape = () =>
      collectorHunt(repository, { at: AT }).sellers.map((seller) => [
        seller.sellerName,
        seller.books.map((book) => [
          book.price,
          book.volumes.map((volume) => `${volume.collection} ${volume.number}`),
        ]),
        seller.total,
        seller.priority,
        seller.shipping,
      ]);
    assert.deepEqual(shape(), [
      [
        'Sklep a',
        [
          [2500, ['WH 1']],
          [4000, ['WH 2']],
        ],
        6500,
        1,
        1099,
      ],
    ]);
    const [first] = collectorHunt(repository, { at: AT }).sellers;
    assert.equal(first.books[0].url, 'https://www.vinted.pl/items/2');
    assert.equal(first.sellerUrl, null, 'not a numeric Vinted member id');

    // The same book as a volume of a second collection is still one book in the parcel.
    const other = createCollection(repository, { name: 'Bibliografia', text: '7. Tom 1' });
    const [seven] = collectionDetail(repository, other.id, { at: AT }).volumes;
    linkWork(repository, seven.id, { workId: 'w1' });
    assert.deepEqual(shape()[0][1], [
      [2500, ['Bibliografia 7', 'WH 1']],
      [4000, ['WH 2']],
    ]);
    assert.equal(shape()[0][2], 6500);
  } finally {
    repository.close();
  }
});
