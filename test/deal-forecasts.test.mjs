import assert from 'node:assert/strict';
import test from 'node:test';

import { dealForecasts } from '../deal-forecasts.mjs';
import { SqliteCatalogRepository } from '../sqlite-catalog-repository.mjs';

const DAY = 86_400_000;
const NOW = Date.parse('2026-11-21T12:00:00Z');
const daysAgo = (days) => new Date(NOW - days * DAY).toISOString();

test('settled deals are compared with never-announced offers of the same weeks', () => {
  const repo = new SqliteCatalogRepository(':memory:');
  try {
    repo.createWork({ id: 'w', title: 'Mort', authors: ['Pratchett, Terry'] });
    repo.createEdition({ id: 'e', workId: 'w', title: 'Mort' });
    let n = 0;
    const add = (age, { soldAfterDays = null, alert = null } = {}) => {
      const id = `o${n++}`;
      repo.upsertOffer({
        id,
        source: 'Vinted',
        normalizedUrl: `https://example.test/${id}`,
        originalTitle: 'Mort',
        currentPrice: 2000,
        availability: soldAfterDays == null ? 'available' : 'sold',
        firstSeenAt: daysAgo(age),
      });
      if (soldAfterDays != null)
        repo.database
          .prepare('UPDATE offers SET availability_changed_at=? WHERE id=?')
          .run(daysAgo(age - soldAfterDays), id);
      repo.assignOfferToEdition(id, 'e', { id: `m${id}`, method: 'manual', status: 'active' });
      if (alert)
        repo.database
          .prepare(
            'INSERT INTO deal_alerts(offer_id, price, worth, saving, chance, alerted_at) VALUES (?,?,?,?,?,?)',
          )
          .run(id, 2000, 4000, 2000, alert, daysAgo(age));
    };
    // Four deals announced 40 days ago: three sold within a week, one still listed.
    add(40, { soldAfterDays: 3, alert: 0.6 });
    add(40, { soldAfterDays: 5, alert: 0.6 });
    add(40, { soldAfterDays: 7, alert: 0.6 });
    add(40, { alert: 0.6 });
    // Ten ordinary offers of the same weeks: two sold within the horizon, one only after 35 days.
    for (let i = 0; i < 7; i++) add(40);
    add(40, { soldAfterDays: 10 });
    add(40, { soldAfterDays: 20 });
    add(40, { soldAfterDays: 35 });
    // A deal announced yesterday is not settled yet and is left out.
    add(1, { alert: 0.5 });
    const report = dealForecasts(repo, { at: NOW });
    assert.deepEqual(report.announced, { n: 4, sold: 3, soldRate: 0.75 });
    assert.deepEqual(report.control, { n: 10, sold: 2, soldRate: 0.2 });
    assert.equal(report.meanForecast, 0.6);
    // (0.4^2 * 3 + 0.6^2) / 4 = 0.21
    assert.equal(report.brier, 0.21);
    assert.equal(report.baselineBrier, 0.188);
  } finally {
    repo.close();
  }
});

test('with no settled deals the report is empty, not an error', () => {
  const repo = new SqliteCatalogRepository(':memory:');
  try {
    const report = dealForecasts(repo, { at: NOW });
    assert.equal(report.announced.n, 0);
    assert.equal(report.control.n, 0);
    assert.equal(report.brier, null);
  } finally {
    repo.close();
  }
});
