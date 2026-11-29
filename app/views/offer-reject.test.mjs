import assert from 'node:assert/strict';
import test from 'node:test';

import { offerIsRejected, offerRejectMarkup } from './offer-reject.js';

const offer = (extra = {}) => ({ id: 'o1', identificationJob: { id: 'j1', status: 'completed' }, decisions: [], ...extra });

test('every offer with an identification job can be rejected from its panel, also one in the catalogue', () => {
  assert.match(offerRejectMarkup(offer(), null), /id="drawerReject"/);
  assert.match(offerRejectMarkup(offer(), { editionId: 'e', method: 'manual' }), /id="drawerRejectRule"/);
  assert.equal(offerRejectMarkup(offer({ identificationJob: null }), null), '');
});

test('a rejected offer shows its state instead of the button', () => {
  const rejected = offer({ decisions: [{ action: 'approved' }, { action: 'excluded' }] });
  assert.equal(offerIsRejected(rejected, null), true);
  assert.doesNotMatch(offerRejectMarkup(rejected, null), /drawerReject/);
  assert.match(offerRejectMarkup(rejected, null), /Odrzucona/);
  // Assigned again after the rejection: it can be rejected again.
  assert.equal(offerIsRejected(rejected, { editionId: 'e' }), false);
});
