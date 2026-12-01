// Notifications about NEW offers in the owner's price (0.12.0). Pure decisions plus one small runner
// that takes the chrome API as an argument, so Node tests and the browser smoke drive it with fakes.
// No imports: the smoke loads this file as it is. Nothing here reads Vinted; the data is the stored
// shopping list from the local BookFlip (the price is the stored one, not a live check).
export const STATE_KEY = 'bookflipNotifyState';
export const PREFS_KEY = 'bookflipNotifyPrefs';
export const SEEN_LIMIT = 500;
export const MIN_GAP_MS = 30 * 60 * 1000;
export const QUIET_FROM_HOUR = 22;
export const QUIET_TO_HOUR = 7;
export const NOTIFICATION_ID = 'bookflip-deals';
export const DEFAULT_PREFS = { enabled: true, quiet: true };

export function normalizePrefs(value) {
  return {
    enabled: value?.enabled !== false,
    quiet: value?.quiet !== false,
  };
}

// Local hour 22:00–6:59 is quiet; 22:00 sharp is quiet, 7:00 sharp is not.
export function isQuietHour(now) {
  const hour = new Date(now).getHours();
  return hour >= QUIET_FROM_HOUR || hour < QUIET_TO_HOUR;
}

// Deals of the server's answer that have a usable key (the offer id), once each.
export function cleanDeals(data) {
  const list = Array.isArray(data?.deals) ? data.deals : [];
  const seen = new Set();
  const result = [];
  for (const deal of list) {
    const offerId = typeof deal?.offerId === 'string' ? deal.offerId : '';
    if (!offerId || offerId.length > 80 || seen.has(offerId)) continue;
    seen.add(offerId);
    result.push({
      offerId,
      title: String(deal.title ?? '').slice(0, 80),
      price: Number.isFinite(deal.price) ? deal.price : null,
      url: typeof deal.url === 'string' && deal.url.startsWith('https://') ? deal.url : null,
    });
  }
  return result;
}

export const newDeals = (seenIds, deals) => {
  const seen = new Set(seenIds);
  return deals.filter((deal) => !seen.has(deal.offerId));
};

// The oldest ids drop first; the list stays at `limit` entries.
export function rememberSeen(seenIds, ids, limit = SEEN_LIMIT) {
  const merged = [...seenIds.filter((id) => !ids.includes(id)), ...ids];
  return merged.slice(-limit);
}

function plural(count) {
  if (count === 1) return 'Nowa oferta';
  const tail = count % 10;
  const teens = count % 100 >= 12 && count % 100 <= 14;
  return count + (tail >= 2 && tail <= 4 && !teens ? ' nowe oferty' : ' nowych ofert');
}

export function notificationText(deals) {
  const titles = deals.slice(0, 2).map((deal) => '«' + (deal.title || 'tom') + '»');
  const more = deals.length > 2 ? ' …' : '';
  return (
    plural(deals.length) +
    ' w Twojej cenie: ' +
    titles.join(', ') +
    more +
    ' — zapisana cena, sprawdź aktualną'
  );
}

// One deal opens its offer page; several (or none with a link) open BookFlip.
export const clickTarget = (deals) => (deals.length === 1 ? (deals[0].url ?? null) : null);

/**
 * The decision for one refresh. `state` = { initialized, seen: [ids], lastAt, target }.
 * Returns the next state and the deals to announce (empty = no notification).
 * - first run: only the baseline (everything now in price counts as seen), no notification;
 * - switched off: everything counts as seen, so switching on later does not flood;
 * - quiet hours and the 30-minute gap leave the new deals unseen, so they show up afterwards.
 */
export function decide({ state, prefs, deals, now }) {
  const current = {
    initialized: state?.initialized === true,
    seen: Array.isArray(state?.seen) ? state.seen.map(String) : [],
    lastAt: Number.isFinite(state?.lastAt) ? state.lastAt : 0,
    target: state?.target ?? null,
  };
  const ids = deals.map((deal) => deal.offerId);
  if (!current.initialized)
    return {
      state: { ...current, initialized: true, seen: rememberSeen(current.seen, ids) },
      announce: [],
    };
  const fresh = newDeals(current.seen, deals);
  if (!fresh.length) return { state: current, announce: [] };
  if (!prefs.enabled)
    return {
      state: { ...current, seen: rememberSeen(current.seen, ids) },
      announce: [],
    };
  if (prefs.quiet && isQuietHour(now)) return { state: current, announce: [] };
  if (now - current.lastAt < MIN_GAP_MS && now >= current.lastAt)
    return { state: current, announce: [] };
  return {
    state: {
      ...current,
      seen: rememberSeen(
        current.seen,
        fresh.map((deal) => deal.offerId),
      ),
      lastAt: now,
      target: clickTarget(fresh),
    },
    announce: fresh,
  };
}

/**
 * One refresh after a successful shopping answer. `api` is `chrome` (storage.local, notifications,
 * runtime.getURL). Returns the number of announced offers. Any failure leaves the state untouched.
 */
let refreshing = false;
export async function runNotify({ api, data, now = Date.now() }) {
  if (!Array.isArray(data?.deals)) return 0;
  // Two refreshes at once (start-up plus the alarm) must not both announce the same offers.
  if (refreshing) return 0;
  refreshing = true;
  try {
    return await notifyOnce({ api, data, now });
  } finally {
    refreshing = false;
  }
}

async function notifyOnce({ api, data, now }) {
  const stored = await api.storage.local.get([STATE_KEY, PREFS_KEY]);
  const result = decide({
    state: stored[STATE_KEY],
    prefs: normalizePrefs(stored[PREFS_KEY]),
    deals: cleanDeals(data),
    now,
  });
  // The state is saved BEFORE the notification: a failure of `create` loses one notification at worst,
  // it never announces the same offers twice.
  await api.storage.local.set({ [STATE_KEY]: result.state });
  if (result.announce.length) {
    await api.notifications.create(NOTIFICATION_ID, {
      type: 'basic',
      iconUrl: api.runtime.getURL('icons/icon-128.png'),
      title: 'BookFlip — oferta w Twojej cenie',
      message: notificationText(result.announce),
      priority: 0,
    });
  }
  return result.announce.length;
}
