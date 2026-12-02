// Two modes of the app, chosen on the start screen (2026-11-28, asked for by the owner):
// „Moja kolekcja” shows only the books of the labels the owner picked as „my series” (their market and the
// deals among them); „Cały rynek” is the whole app as before (broad market, all deals, scanner,
// queue, catalogue). Pure helpers plus the per-browser memory of the mode; no network.
export const MODES = {
  mine: {
    id: 'mine',
    label: 'Moja kolekcja',
    home: 'mine',
    groups: ['mine', 'deals', 'hunter', 'settings'],
    // „Okazje” in this mode: only the deals of my series and my „Kupuję do” prices.
    hiddenTabs: ['bundles', 'market', 'sniper'],
    // Reachable without a menu entry: the page of a book opened from my series or a deal.
    extraViews: ['catalog'],
  },
  sandbox: {
    id: 'sandbox',
    label: 'Cały rynek',
    home: 'today',
    groups: ['today', 'deals', 'hunter', 'queue', 'catalog', 'scanner', 'settings'],
    hiddenTabs: [],
    extraViews: [],
  },
};

const MODE_KEY = 'bookflip.appMode';
const PICKED_KEY = 'bookflip.modePicked';

export function modeOf(id) {
  return MODES[id] ?? MODES.sandbox;
}

/** True when the navigation group may be shown in the mode. */
export function groupAllowed(mode, group) {
  return modeOf(mode).groups.includes(group);
}

/** True when the view (its group given) may be opened in the mode. */
export function viewAllowed(mode, view, group) {
  const found = modeOf(mode);
  return found.groups.includes(group) || found.extraViews.includes(view);
}

/** True when the sub-view tab may be shown in the mode. */
export function tabAllowed(mode, tabId) {
  return !modeOf(mode).hiddenTabs.includes(tabId);
}

export function readMode(storage) {
  try {
    const value = storage?.getItem(MODE_KEY);
    return MODES[value] ? value : null;
  } catch {
    return null;
  }
}

export function writeMode(id, storage) {
  try {
    storage?.setItem(MODE_KEY, modeOf(id).id);
  } catch {}
}

/**
 * Whether the start screen asks for the mode: once per browser session (sessionStorage), not when
 * the address names a view (a notification or a bookmark opens straight where it points).
 */
export function shouldAskMode(search, session) {
  if (new URLSearchParams(search || '').get('view')) return false;
  try {
    return session?.getItem(PICKED_KEY) !== '1';
  } catch {
    return true;
  }
}

export function markModeAsked(session) {
  try {
    session?.setItem(PICKED_KEY, '1');
  } catch {}
}
