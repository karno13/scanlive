import assert from 'node:assert/strict';
import test from 'node:test';

import { ACTIONS, actionsMarkup, counterLabel, previewMarkup, reviewAction } from './deal-review.js';

const escapeHtml = (value) => String(value).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const money = (grosze) => `${grosze / 100} zł`;
const item = {
  offerId: 'o1',
  title: 'Mort <b>',
  source: 'Vinted',
  url: 'https://example.test/o1',
  price: 2000,
  workId: 'w',
  workTitle: 'Mort',
  worth: 4000,
  worthLow: 3500,
  worthHigh: 4500,
  saving: 2000,
  discount: 50,
  confidence: 'medium',
  confidenceLabel: 'średnia',
};

test('keys map to actions in either case and unknown keys to nothing', () => {
  assert.deepEqual(
    ['k', 'K', 'l', 'o', 'n', 's', 'z', 'Z', 'Escape', 'x', undefined].map(reviewAction),
    ['bought', 'bought', 'label', 'snooze', 'dismiss', 'skip', 'undo', 'undo', 'close', null, null],
  );
});

test('counter shows position, end and empty queue', () => {
  assert.equal(counterLabel(0, 12), '1 z 12');
  assert.equal(counterLabel(12, 12), 'Koniec: 12 z 12');
  assert.equal(counterLabel(0, 0), 'Brak okazji do przeglądu');
});

test('preview carries price, valuation, saving and the link, and escapes the title', () => {
  const html = previewMarkup(item, { escapeHtml, money });
  assert.match(html, /20 zł/);
  assert.match(html, /warta ~40 zł/);
  assert.match(html, /−20 zł/);
  assert.match(html, /href="https:\/\/example\.test\/o1"/);
  assert.doesNotMatch(html, /Mort <b>/);
  assert.match(html, /&#60;b&#62;/);
});

test('every action has a visible key and a shortcut hint for assistive tech', () => {
  const html = actionsMarkup(escapeHtml);
  for (const [action, key] of ACTIONS) {
    assert.match(html, new RegExp(`data-review="${action}"[^>]*aria-keyshortcuts="${key}"><kbd>${key}</kbd>`));
  }
});
