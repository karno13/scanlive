// Keyboard review of the „Okazje” list on a computer: the pure part (key -> action, which card is
// next, where the focus goes after a card leaves the list, when the keys must stay silent).
// No DOM here, so it is tested directly (deals-keys.test.mjs); the wiring is in deals.js.

const KEYS = {
  j: 'next',
  arrowdown: 'next',
  k: 'prev',
  arrowup: 'prev',
  o: 'open',
  enter: 'open',
  w: 'seen',
  l: 'snoozed',
  n: 'dismissed',
  b: 'bought',
  d: 'details',
  '?': 'help',
  escape: 'closeHelp',
};

/** The action of a key press ("j", "J", "ArrowDown", "?"), or null. Pure (tested). */
export const dealKeyAction = (key) => KEYS[String(key || '').toLowerCase()] || null;

/** The key shown on the buttons (aria-keyshortcuts) for a card action. */
export const DEAL_KEY_LABELS = { open: 'O', seen: 'W', snoozed: 'L', dismissed: 'N', bought: 'B', details: 'D' };

/** Index of the card after a move: J/K stop at the ends (no wrap), no current card starts at the first. Pure (tested). */
export function stepIndex(count, current, action) {
  if (!count) return -1;
  if (current < 0 || current >= count) return 0;
  return Math.max(0, Math.min(count - 1, current + (action === 'prev' ? -1 : 1)));
}

/**
 * Where the focus goes once a card left the list: the card that took its place (the next one),
 * the last card when it was the last, -1 when the list is empty. Pure (tested).
 */
export function indexAfterRemoval(countAfter, removedIndex) {
  if (!countAfter) return -1;
  return Math.max(0, Math.min(countAfter - 1, removedIndex));
}

/**
 * Whether a key press must be ignored: modifiers, repeats (a held key must not triage ten cards),
 * typing in a field, an open drawer or dialog, a phone (touch), a list that is not on screen.
 * `ctx`: { ctrlKey, metaKey, altKey, repeat, inField, drawerOpen, dialogOpen, touch, listVisible }. Pure (tested).
 */
export function dealKeysIgnored(ctx) {
  return Boolean(ctx.ctrlKey || ctx.metaKey || ctx.altKey || ctx.repeat || ctx.inField || ctx.drawerOpen || ctx.dialogOpen || ctx.touch || !ctx.listVisible);
}

/** Enter opens the listing only on the card or the page, never on a button or link that owns Enter. Pure (tested). */
export const enterOwnedByControl = (action, key, onControl) => action === 'open' && key === 'Enter' && onControl;

/** The keyboard mode (card keys armed) after an event: J/K arm it, a pointer press in the list disarms it. Pure (tested). */
export function nextKeyMode(mode, event) {
  if (event === 'pointer') return false;
  return event === 'next' || event === 'prev' ? true : mode;
}

export const BUY_CONFIRM_MS = 3000;

/**
 * „Kupiłem” by key needs the same key twice for the same deal within 3 s (a stray B must not write
 * a purchase). Returns { confirmed, pending }; `pending` is what to remember for the next press. Pure (tested).
 */
export function confirmPurchase(pending, offerId, now, windowMs = BUY_CONFIRM_MS) {
  if (pending && pending.offerId === offerId && now - pending.at <= windowMs) return { confirmed: true, pending: null };
  return { confirmed: false, pending: { offerId, at: now } };
}
