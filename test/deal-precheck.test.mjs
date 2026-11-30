import assert from 'node:assert/strict';
import test from 'node:test';

import { PRECHECK_LIMIT, precheckDealAlerts, recordDealAlerts } from '../src/deal-alerts.mjs';
import { createMarketplaceGate } from '../src/marketplace-gate.mjs';
import { checkOffersNow } from '../src/offer-lifecycle.mjs';
import { setPriceTarget } from '../src/price-targets.mjs';
import { SqliteCatalogRepository } from '../src/sqlite-catalog-repository.mjs';

const AT = Date.parse('2026-11-20T12:00:00Z');
const hoursAgo = (hours) => new Date(AT - hours * 3_600_000).toISOString();

/** Vinted offers of one edition, all under the owner's target (so all are deals). */
function world(count) {
  const repository = new SqliteCatalogRepository(':memory:');
  repository.createWork({ id: 'w', title: 'Mort', authors: ['Pratchett, Terry'] });
  repository.createEdition({ id: 'e', workId: 'w', title: 'Mort', publisher: 'Prószyński' });
  const ids = [];
  for (let n = 1; n <= count; n++) {
    const id = `Vinted:${100 + n}`;
    repository.upsertOffer({
      id,
      source: 'Vinted',
      normalizedUrl: `https://www.vinted.pl/items/${100 + n}-mort`,
      originalTitle: `Mort ${n}`,
      currentPrice: 1000 + n,
      conditionClass: 'good',
      availability: 'available',
      firstSeenAt: hoursAgo(2),
    });
    repository.assignOfferToEdition(id, 'e', { id: 'm' + n, method: 'manual', status: 'active' });
    ids.push(id);
  }
  setPriceTarget(repository, { editionId: 'e', maxPrice: 5000 });
  return { repository, ids };
}

const page = (id, title) =>
  `{"data":{"item_id":"${id}","seller_id":"1","title":"${title}"},"exposures":[],"name":"buyer_item_status"}`;
const availability = (repository, id) =>
  repository.database.prepare('SELECT availability FROM offers WHERE id=?').get(id).availability;

test('a sold or reserved Vinted deal is not announced, an open one is', async () => {
  const { repository, ids } = world(3);
  try {
    const titles = { 101: 'Sprzedane', 102: 'Zarezerwowane', 103: 'Dostępne' };
    const fetchHtml = async (url) => {
      const id = url.match(/items\/(\d+)/)[1];
      return id === '103'
        ? '{"data":{"item_id":"103","can_buy":true},"exposures":[],"name":"ask_seller"}'
        : page(id, titles[id]);
    };
    const report = await precheckDealAlerts(repository, { at: AT, fetchHtml, env: {} });
    assert.equal(report.checked, 3);
    assert.equal(availability(repository, ids[0]), 'sold');
    assert.equal(availability(repository, ids[1]), 'reserved');
    const announced = recordDealAlerts(repository, { at: AT }).map((item) => item.offerId);
    assert.deepEqual(announced, [ids[2]]);
  } finally {
    repository.close();
  }
});

test('at most PRECHECK_LIMIT pages are read per pass; the rest is announced unchecked', async () => {
  const { repository } = world(PRECHECK_LIMIT + 2);
  try {
    let reads = 0;
    const fetchHtml = async () => {
      reads += 1;
      return '';
    };
    await precheckDealAlerts(repository, { at: AT, fetchHtml, env: {} });
    assert.equal(reads, PRECHECK_LIMIT);
    assert.equal(recordDealAlerts(repository, { at: AT }).length, PRECHECK_LIMIT + 2);
  } finally {
    repository.close();
  }
});

test('a refusal stops the pre-check without a retry and the deals are announced as before', async () => {
  const { repository } = world(3);
  try {
    let reads = 0;
    const fetchHtml = async () => {
      reads += 1;
      throw Object.assign(new Error('HTTP_429'), { status: 429 });
    };
    const report = await precheckDealAlerts(repository, { at: AT, fetchHtml, env: {} });
    assert.equal(reads, 1);
    assert.equal(report.errors, 1);
    assert.equal(recordDealAlerts(repository, { at: AT }).length, 3);
  } finally {
    repository.close();
  }
});

test('a timeout leaves that offer alone and the next one is still read', async () => {
  const { repository, ids } = world(2);
  try {
    let reads = 0;
    const fetchHtml = async () => {
      reads += 1;
      if (reads === 1) throw new Error('TIMEOUT');
      return page(102, 'Sprzedane');
    };
    await precheckDealAlerts(repository, { at: AT, fetchHtml, env: {} });
    assert.equal(reads, 2);
    assert.deepEqual(
      recordDealAlerts(repository, { at: AT }).map((item) => item.offerId),
      [ids[0]],
    );
  } finally {
    repository.close();
  }
});

test('BOOKFLIP_DEAL_PRECHECK=0 reads nothing', async () => {
  const { repository } = world(2);
  try {
    const fetchHtml = async () => assert.fail('no request expected');
    const report = await precheckDealAlerts(repository, {
      at: AT,
      fetchHtml,
      env: { BOOKFLIP_DEAL_PRECHECK: '0' },
    });
    assert.equal(report.checked, 0);
  } finally {
    repository.close();
  }
});

test('a pre-check that finds the offer still open does not move its time of change', async () => {
  const { repository, ids } = world(1);
  try {
    const before = repository.database
      .prepare('SELECT availability_changed_at AS at FROM offers WHERE id=?')
      .get(ids[0]).at;
    const fetchHtml = async () =>
      '{"data":{"item_id":"101","can_buy":true},"exposures":[],"name":"ask_seller"}';
    const report = await precheckDealAlerts(repository, { at: AT, fetchHtml, env: {} });
    assert.equal(report.checked, 1);
    const row = repository.database
      .prepare(
        'SELECT availability, availability_changed_at AS at, availability_checked_at AS checked FROM offers WHERE id=?',
      )
      .get(ids[0]);
    assert.equal(row.availability, 'available');
    assert.equal(row.at, before);
    assert.equal(row.checked, new Date(AT).toISOString());
  } finally {
    repository.close();
  }
});

test('no page is read while Vinted is paused or the gate would make the pass wait', async () => {
  const { repository, ids } = world(2);
  try {
    let reads = 0;
    const fetchHtml = async () => {
      reads += 1;
      return page('101', 'Sprzedane');
    };
    const paused = await precheckDealAlerts(repository, {
      at: AT,
      fetchHtml,
      env: {},
      paused: true,
    });
    assert.equal(paused.checked, 0);
    const gate = createMarketplaceGate();
    gate.cooldown('Vinted', 600, { now: () => AT });
    const waiting = await precheckDealAlerts(repository, {
      at: AT,
      fetchHtml,
      env: {},
      gate,
      now: () => AT,
    });
    assert.equal(waiting.checked, 0);
    assert.equal(reads, 0);
    assert.equal(recordDealAlerts(repository, { at: AT }).length, ids.length);
  } finally {
    repository.close();
  }
});

test('a refusal is reported as blocked, so the caller can pause the source', async () => {
  const { repository } = world(2);
  try {
    const report = await precheckDealAlerts(repository, {
      at: AT,
      env: {},
      fetchHtml: async () => {
        throw Object.assign(Error('HTTP_429'), { status: 429 });
      },
    });
    assert.equal(report.blocked, true);
  } finally {
    repository.close();
  }
});

test('a read hanging past the time budget ends the round', async () => {
  const { repository, ids } = world(2);
  try {
    // A ref'd timer, not AbortSignal.timeout: on Node 22 that one does not keep the test alive.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30);
    const signal = controller.signal;
    let reads = 0;
    const hang = () => {
      reads += 1;
      return new Promise((_, reject) =>
        signal.addEventListener('abort', () => reject(Error('ABORTED')), { once: true }),
      );
    };
    const offers = ids.map((id, n) => ({
      id,
      source: 'Vinted',
      url: `https://www.vinted.pl/items/${101 + n}-mort`,
      availability: 'available',
    }));
    const report = await checkOffersNow(repository, offers, { signal, fetchHtml: hang });
    assert.equal(reads, 1);
    assert.equal(report.checked, 0);
    clearTimeout(timer);
  } finally {
    repository.close();
  }
});
