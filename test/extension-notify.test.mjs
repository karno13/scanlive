import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MIN_GAP_MS,
  NOTIFICATION_ID,
  PREFS_KEY,
  SEEN_LIMIT,
  STATE_KEY,
  cleanDeals,
  clickTarget,
  decide,
  isQuietHour,
  newDeals,
  normalizePrefs,
  notificationText,
  rememberSeen,
  runNotify,
} from '../extension/notify.mjs';

const deal = (n, extra = {}) => ({
  offerId: 'Vinted:' + n,
  title: 'Tom ' + n,
  price: 1800,
  url: 'https://www.vinted.pl/items/' + n + '-x',
  ...extra,
});
// Local times (the rule is local time): 12:00 is never quiet.
const at = (hour, minute = 0) => new Date(2026, 11, 1, hour, minute).getTime();
const on = { enabled: true, quiet: true };

test('new ids: only those not seen yet, each once, the seen list is bounded', () => {
  assert.deepEqual(
    newDeals(['a'], [deal(1, { offerId: 'a' }), deal(2)]).map((d) => d.offerId),
    ['Vinted:2'],
  );
  const many = Array.from({ length: SEEN_LIMIT + 40 }, (_, i) => 'id' + i);
  const kept = rememberSeen([], many);
  assert.equal(kept.length, SEEN_LIMIT);
  assert.equal(kept.at(-1), 'id' + (SEEN_LIMIT + 39), 'the newest ids stay');
  assert.deepEqual(rememberSeen(['a', 'b'], ['a', 'c']), ['b', 'a', 'c'], 'no duplicates');
  assert.equal(
    cleanDeals({ deals: [deal(1), deal(1), { title: 'x' }, deal(2, { url: 'http://x' })] }).length,
    2,
  );
  assert.equal(
    cleanDeals({ deals: [deal(2, { url: 'http://x' })] })[0].url,
    null,
    'https links only',
  );
  assert.deepEqual(cleanDeals({}), []);
});

test('the first run sets the baseline and announces nothing; the next new offer does', () => {
  const first = decide({ state: undefined, prefs: on, deals: [deal(1), deal(2)], now: at(12) });
  assert.deepEqual(first.announce, []);
  assert.equal(first.state.initialized, true);
  assert.deepEqual(first.state.seen, ['Vinted:1', 'Vinted:2']);
  const same = decide({
    state: first.state,
    prefs: on,
    deals: [deal(1), deal(2)],
    now: at(12, 20),
  });
  assert.deepEqual(same.announce, []);
  const next = decide({
    state: first.state,
    prefs: on,
    deals: [deal(1), deal(3)],
    now: at(12, 20),
  });
  assert.deepEqual(
    next.announce.map((d) => d.offerId),
    ['Vinted:3'],
  );
  assert.equal(next.state.lastAt, at(12, 20));
  assert.equal(next.state.target, 'https://www.vinted.pl/items/3-x', 'one offer: its page');
  // The same offer is not announced twice.
  const again = decide({ state: next.state, prefs: on, deals: [deal(3)], now: at(14) });
  assert.deepEqual(again.announce, []);
});

test('at most one notification per 30 minutes; the held offers come later, not lost', () => {
  const state = { initialized: true, seen: [], lastAt: at(12) };
  const early = decide({ state, prefs: on, deals: [deal(1)], now: at(12) + MIN_GAP_MS - 1 });
  assert.deepEqual(early.announce, []);
  assert.deepEqual(early.state.seen, [], 'not marked seen: it will be announced');
  const later = decide({
    state: early.state,
    prefs: on,
    deals: [deal(1)],
    now: at(12) + MIN_GAP_MS,
  });
  assert.equal(later.announce.length, 1);
});

test('quiet hours 22:00–7:00: 22:00 is quiet, 7:00 is not; held offers show after 7:00', () => {
  assert.equal(isQuietHour(at(21, 59)), false);
  assert.equal(isQuietHour(at(22, 0)), true);
  assert.equal(isQuietHour(at(0, 0)), true);
  assert.equal(isQuietHour(at(6, 59)), true);
  assert.equal(isQuietHour(at(7, 0)), false);
  const state = { initialized: true, seen: [], lastAt: 0 };
  const night = decide({ state, prefs: on, deals: [deal(1)], now: at(23) });
  assert.deepEqual(night.announce, []);
  const morning = decide({ state: night.state, prefs: on, deals: [deal(1)], now: at(7, 0) });
  assert.equal(morning.announce.length, 1);
  // The night switch off: announced at night too.
  const awake = decide({
    state,
    prefs: { enabled: true, quiet: false },
    deals: [deal(1)],
    now: at(23),
  });
  assert.equal(awake.announce.length, 1);
});

test('switched off: nothing is announced and switching on later does not flood', () => {
  const state = { initialized: true, seen: [], lastAt: 0 };
  const off = decide({
    state,
    prefs: { enabled: false, quiet: true },
    deals: [deal(1)],
    now: at(12),
  });
  assert.deepEqual(off.announce, []);
  assert.deepEqual(off.state.seen, ['Vinted:1']);
  assert.deepEqual(
    decide({ state: off.state, prefs: on, deals: [deal(1)], now: at(13) }).announce,
    [],
  );
  assert.deepEqual(normalizePrefs(undefined), { enabled: true, quiet: true });
  assert.deepEqual(normalizePrefs({ enabled: false }), { enabled: false, quiet: true });
});

test('text: count, up to two titles, the stored-price note; the click target', () => {
  assert.equal(
    notificationText([deal(1, { title: 'Mort' })]),
    'Nowa oferta w Twojej cenie: «Mort» — zapisana cena, sprawdź aktualną',
  );
  assert.match(
    notificationText([deal(1), deal(2)]),
    /^2 nowe oferty w Twojej cenie: «Tom 1», «Tom 2» — zapisana cena/,
  );
  assert.match(
    notificationText([deal(1), deal(2), deal(3)]),
    /^3 nowe oferty .*«Tom 2» … — zapisana/,
  );
  assert.match(notificationText(Array.from({ length: 5 }, (_, i) => deal(i))), /^5 nowych ofert/);
  assert.match(notificationText(Array.from({ length: 12 }, (_, i) => deal(i))), /^12 nowych ofert/);
  assert.equal(clickTarget([deal(1)]), 'https://www.vinted.pl/items/1-x');
  assert.equal(clickTarget([deal(1, { url: null })]), null);
  assert.equal(clickTarget([deal(1), deal(2)]), null, 'several: BookFlip itself');
});

test('the runner: fake chrome, baseline then one grouped notification, no data = no call', async () => {
  const store = {};
  const created = [];
  const api = {
    storage: {
      local: {
        get: async (keys) => Object.fromEntries([keys].flat().map((key) => [key, store[key]])),
        set: async (values) => Object.assign(store, values),
      },
    },
    notifications: { create: async (id, options) => created.push({ id, options }) },
    runtime: { getURL: (path) => 'chrome-extension://x/' + path },
  };
  const run = (deals, now) => runNotify({ api, data: { deals }, now });
  assert.equal(await run([deal(1)], at(12)), 0, 'baseline');
  assert.equal(created.length, 0);
  assert.equal(await run([deal(1), deal(2), deal(3)], at(13)), 2);
  assert.equal(created.length, 1, 'one grouped notification');
  assert.equal(created[0].id, NOTIFICATION_ID);
  assert.equal(created[0].options.iconUrl, 'chrome-extension://x/icons/icon-128.png');
  assert.match(created[0].options.message, /^2 nowe oferty w Twojej cenie/);
  assert.equal(store[STATE_KEY].target, null);
  assert.equal(await run([deal(4)], at(13, 10)), 0, 'within 30 minutes');
  store[PREFS_KEY] = { enabled: false };
  assert.equal(await run([deal(4)], at(14)), 0, 'switched off');
  assert.equal(created.length, 1);
  assert.equal(await runNotify({ api, data: null, now: at(15) }), 0, 'no answer: nothing');
  assert.equal(await runNotify({ api, data: { items: [] }, now: at(15) }), 0, 'old server');
});

function fakeChrome({ failCreate = false } = {}) {
  const store = {};
  const created = [];
  const api = {
    storage: {
      local: {
        get: async (keys) => Object.fromEntries([keys].flat().map((key) => [key, store[key]])),
        set: async (values) => Object.assign(store, values),
      },
    },
    notifications: {
      create: async (id, options) => {
        if (failCreate) throw Error('system refused');
        created.push({ id, options });
      },
    },
    runtime: { getURL: (path) => 'chrome-extension://x/' + path },
  };
  return { api, store, created };
}

test('the first read with an empty list already sets the baseline', async () => {
  const { api, store, created } = fakeChrome();
  assert.equal(await runNotify({ api, data: { deals: [] }, now: at(12) }), 0);
  assert.equal(store[STATE_KEY].initialized, true);
  // The first deal that ever shows up is announced, not swallowed as a baseline.
  assert.equal(await runNotify({ api, data: { deals: [deal(1)] }, now: at(13) }), 1);
  assert.equal(created.length, 1);
});

test('the state is saved before the notification; two refreshes at once announce once', async () => {
  const failing = fakeChrome({ failCreate: true });
  await runNotify({ api: failing.api, data: { deals: [deal(1)] }, now: at(12) });
  await assert.rejects(
    runNotify({ api: failing.api, data: { deals: [deal(1), deal(2)] }, now: at(13) }),
  );
  assert.ok(failing.store[STATE_KEY].seen.includes('Vinted:2'), 'seen even if create failed');
  const world = fakeChrome();
  await runNotify({ api: world.api, data: { deals: [deal(1)] }, now: at(12) });
  const data = { deals: [deal(1), deal(2)] };
  const results = await Promise.all([
    runNotify({ api: world.api, data, now: at(13) }),
    runNotify({ api: world.api, data, now: at(13) }),
  ]);
  assert.deepEqual(results.sort(), [0, 1]);
  assert.equal(world.created.length, 1, 'one notification');
});
