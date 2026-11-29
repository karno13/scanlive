// Swipe triage of the „Okazje” cards on a phone: the pure part (which way the finger goes, how far the
// card follows, whether the release commits). No DOM here, so it is tested directly
// (deals-swipe.test.mjs); the pointer wiring is in deals.js.
//
// Why a gesture is fine here while the verification queue (review.js) has none for approving: a
// triage state only hides the deal and is undone with „Cofnij” in the toast; nothing is bought,
// rated or assigned. „Kupiłem” is deliberately not on a gesture.

export const SWIPE_SLOP_PX = 10; // the direction is decided on the first ~10 px of movement
export const SWIPE_COMMIT_RATIO = 0.35; // a release beyond 35% of the card width commits
export const SWIPE_FAST_PX_PER_MS = 0.5; // ...or a quick flick of at least SWIPE_FAST_MIN_PX
export const SWIPE_FAST_MIN_PX = 48;
export const SWIPE_MAX_RATIO = 0.7; // the card never follows further than this share of its width

/** Card actions on the two sides: left = „Nie dla mnie”, right = „Obejrzane” (existing triage states). */
export const SWIPE_ACTIONS = { left: 'dismissed', right: 'seen' };

/** 'pending' until the finger moved the slop, then 'horizontal' (our gesture) or 'vertical' (the list scrolls). Pure (tested). */
export function swipeIntent(dx, dy, slop = SWIPE_SLOP_PX) {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (Math.max(ax, ay) < slop) return 'pending';
  return ax > ay * 1.2 ? 'horizontal' : 'vertical';
}

/** How far the card is drawn for a finger offset: follows 1:1, capped at SWIPE_MAX_RATIO of the width. Pure (tested). */
export function swipeOffset(dx, width) {
  const limit = Math.max(0, width) * SWIPE_MAX_RATIO;
  return Math.max(-limit, Math.min(limit, dx));
}

/** The action a drag points at (by side only), or null at rest. Pure (tested). */
export const swipeSide = (dx) => (dx < 0 ? SWIPE_ACTIONS.left : dx > 0 ? SWIPE_ACTIONS.right : null);

/**
 * What a release does: `{ action, progress }`. `action` is a triage state when the card went past the
 * threshold or was flicked fast (the direction of the movement decides), else null (the card springs back).
 * `progress` is 0..1 of the threshold, for the strength of the colour underneath. Pure (tested).
 */
export function swipeRelease({ dx, width, elapsedMs }) {
  const distance = Math.abs(dx);
  const progress = width > 0 ? Math.min(1, distance / (width * SWIPE_COMMIT_RATIO)) : 0;
  const speed = elapsedMs > 0 ? distance / elapsedMs : 0;
  const farEnough = width > 0 && distance >= width * SWIPE_COMMIT_RATIO;
  const flicked = distance >= SWIPE_FAST_MIN_PX && speed >= SWIPE_FAST_PX_PER_MS;
  return { action: farEnough || flicked ? swipeSide(dx) : null, progress };
}

export const SWIPE_EDGE_PX = 24; // the system „back” gesture lives at the screen edge

/**
 * Whether a press must not start a swipe: not a finger (mouse keeps its buttons and selection),
 * a second finger, a press on a button, link or field, a card that is already set aside (or being
 * written), or a start within 24 px of the left or right window edge (system gesture). Pure (tested).
 */
export function swipeIgnored({ pointerType, isPrimary, onControl, hasTriage, clientX, viewportWidth }) {
  const nearEdge = Number.isFinite(clientX) && Number.isFinite(viewportWidth) && (clientX < SWIPE_EDGE_PX || clientX > viewportWidth - SWIPE_EDGE_PX);
  return pointerType !== 'touch' || isPrimary === false || Boolean(onControl) || !hasTriage || nearEdge;
}
