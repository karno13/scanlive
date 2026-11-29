import assert from 'node:assert/strict';
import test from 'node:test';

import { offerWorthMarkup } from './offer-worth.js';

const escapeHtml = (value) => String(value).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const worth = (extra) => ({ worth: 4000, worthLow: 3400, worthHigh: 4600, discount: 52, saving: 2080, confidence: 'medium', confidenceLabel: 'średnia', sold: 2, live: 2, ...extra });

test('the drawer line shows the worth, its range, the discount and the confidence', () => {
  const html = offerWorthMarkup(worth(), { escapeHtml });
  assert.match(html, /warta ~40 zł <small>\(34–46 zł\)<\/small> · <b>−52% od wyceny<\/b> · wiarygodność średnia/);
  assert.match(html, /class="drawer-worth is-below"/);
});

test('an offer above the worth says so, an equal one is at the worth, no valuation draws nothing', () => {
  assert.match(offerWorthMarkup(worth({ discount: -10 }), { escapeHtml }), /10% powyżej wyceny/);
  assert.match(offerWorthMarkup(worth({ discount: 0, worthLow: 4000, worthHigh: 4000 }), { escapeHtml }), /w cenie wyceny/);
  assert.equal(offerWorthMarkup(null, { escapeHtml }), '');
  assert.equal(offerWorthMarkup({ worth: 0 }, { escapeHtml }), '');
});

test('outside strings are escaped', () => {
  assert.doesNotMatch(offerWorthMarkup(worth({ confidenceLabel: '<b>x' }), { escapeHtml }), /<b>x/);
});
