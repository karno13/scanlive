import assert from 'node:assert/strict';
import test from 'node:test';

import { swipeIgnored, swipeIntent, swipeOffset, swipeRelease, swipeSide } from './deals-swipe.js';

test('direction is decided after the first 10 px: horizontal only when clearly sideways', () => {
  assert.equal(swipeIntent(4, 6), 'pending');
  assert.equal(swipeIntent(-14, 3), 'horizontal');
  assert.equal(swipeIntent(12, 2), 'horizontal');
  assert.equal(swipeIntent(3, 14), 'vertical');
  assert.equal(swipeIntent(11, 12), 'vertical'); // a diagonal scroll stays a scroll
  assert.equal(swipeIntent(0, -30), 'vertical');
});

test('the card follows the finger and stops at 70% of its width', () => {
  assert.equal(swipeOffset(50, 300), 50);
  assert.equal(swipeOffset(-500, 300), -210);
  assert.equal(swipeOffset(500, 300), 210);
  assert.equal(swipeOffset(10, 0), 0);
});

test('left is „Nie dla mnie”, right is „Obejrzane”, rest is nothing', () => {
  assert.equal(swipeSide(-1), 'dismissed');
  assert.equal(swipeSide(1), 'seen');
  assert.equal(swipeSide(0), null);
});

test('release commits past 35% of the width or on a quick flick, otherwise springs back', () => {
  assert.deepEqual(swipeRelease({ dx: -120, width: 300, elapsedMs: 900 }), { action: 'dismissed', progress: 1 });
  assert.equal(swipeRelease({ dx: 104, width: 300, elapsedMs: 900 }).action, null); // 105 px is the threshold
  assert.equal(swipeRelease({ dx: 105, width: 300, elapsedMs: 900 }).action, 'seen');
  assert.equal(swipeRelease({ dx: 60, width: 300, elapsedMs: 900 }).action, null);
  assert.equal(swipeRelease({ dx: 60, width: 300, elapsedMs: 900 }).progress, 60 / 105);
  assert.equal(swipeRelease({ dx: 60, width: 300, elapsedMs: 80 }).action, 'seen'); // flick
  assert.equal(swipeRelease({ dx: -60, width: 300, elapsedMs: 80 }).action, 'dismissed');
  assert.equal(swipeRelease({ dx: 30, width: 300, elapsedMs: 20 }).action, null); // fast but tiny: a twitch
  assert.equal(swipeRelease({ dx: 0, width: 300, elapsedMs: 0 }).action, null);
  assert.equal(swipeRelease({ dx: 80, width: 0, elapsedMs: 100 }).progress, 0);
});

test('a swipe never starts from a mouse, a second finger, a control or a card already set aside', () => {
  const ok = { pointerType: 'touch', isPrimary: true, onControl: false, hasTriage: true };
  assert.equal(swipeIgnored(ok), false);
  assert.equal(swipeIgnored({ ...ok, pointerType: 'mouse' }), true);
  assert.equal(swipeIgnored({ ...ok, pointerType: 'pen' }), true);
  assert.equal(swipeIgnored({ ...ok, isPrimary: false }), true);
  assert.equal(swipeIgnored({ ...ok, onControl: true }), true);
  assert.equal(swipeIgnored({ ...ok, hasTriage: false }), true);
  // the edge: the system back gesture
  assert.equal(swipeIgnored({ ...ok, clientX: 100, viewportWidth: 390 }), false);
  assert.equal(swipeIgnored({ ...ok, clientX: 23, viewportWidth: 390 }), true);
  assert.equal(swipeIgnored({ ...ok, clientX: 24, viewportWidth: 390 }), false);
  assert.equal(swipeIgnored({ ...ok, clientX: 367, viewportWidth: 390 }), true);
  assert.equal(swipeIgnored({ ...ok, clientX: 366, viewportWidth: 390 }), false);
});
