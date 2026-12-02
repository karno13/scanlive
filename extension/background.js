/* global chrome */
import {
  TOKEN_KEY,
  actionBody,
  badgeFor,
  bundleBody,
  connectionState,
  failureMessage,
  receivedBody,
  requestPath,
  shortcutUses,
  summarizeHunter,
  summarizeOffer,
} from './shared.mjs';
import { NOTIFICATION_ID, STATE_KEY, runNotify } from './notify.mjs';

const BASE = 'http://127.0.0.1:4317';
const ALARM = 'bookflip-shopping';
const REFRESH_MINUTES = 15;

// The pairing token lives in chrome.storage.local and only this worker (and the options page that
// writes it) may touch it: content scripts on Vinted pages get no access to that storage.
chrome.storage.local.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' });
async function readToken() {
  const stored = await chrome.storage.local.get(TOKEN_KEY);
  return typeof stored[TOKEN_KEY] === 'string' ? stored[TOKEN_KEY] : '';
}

// The one write: a quick action on the open listing. One POST per click, token in the header; the
// server decides what is certain and changes nothing it cannot prove.
async function sendAction(body) {
  const token = await readToken();
  if (!token) return { ok: false, error: 'Wtyczka nie jest sparowana (opcje wtyczki).' };
  const response = await fetch(BASE + '/api/extension/action', {
    method: 'POST',
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'X-BookFlip-Token': token },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  if (response.status === 403)
    return {
      ok: false,
      error: 'Token odrzucony — uruchom npm run extension-token i wklej nowy w opcjach.',
    };
  if (response.status === 409)
    return { ok: false, error: 'Dopasowanie nie jest pewne — nic nie zapisano.' };
  if (!response.ok) return { ok: false, error: 'BookFlip: HTTP ' + response.status };
  return { ok: true, data: await response.json() };
}

// Toolbar badge: missing volumes with an offer in the owner's price. One GET every 15 minutes (and
// when the popup opens); BookFlip off leaves it empty, a refused pairing shows „!”.
async function refreshBadge() {
  try {
    const response = await fetch(BASE + '/api/extension/shopping', {
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    });
    if (response.status === 403) return setBadge('!', 'BookFlip odrzucił dostęp (parowanie).');
    if (!response.ok) return setBadge('', '');
    const data = await response.json();
    applyBadge(data);
    // The same refresh decides about a notification; a failure there never touches the badge.
    await runNotify({ api: chrome, data }).catch(() => 0);
  } catch {
    setBadge('', '');
  }
}
// A click opens the one offer (its https link from the catalogue) or BookFlip itself; the target was
// stored with the notification. Nothing is fetched from Vinted.
chrome.notifications?.onClicked.addListener(async (id) => {
  if (id !== NOTIFICATION_ID) return;
  const stored = await chrome.storage.local.get(STATE_KEY);
  const target = stored[STATE_KEY]?.target;
  chrome.notifications.clear(id);
  chrome.tabs.create({
    url:
      typeof target === 'string' && target.startsWith('https://') ? target : BASE + '/?view=mine',
  });
});
function applyBadge(data) {
  const { text } = badgeFor(data);
  setBadge(text, text ? text + ' brakujących tomów w Twojej cenie' : '');
}
function setBadge(text, title) {
  chrome.action.setBadgeText({ text });
  if (text) chrome.action.setBadgeBackgroundColor({ color: text === '!' ? '#b3261e' : '#1a7f64' });
  chrome.action.setTitle({ title: 'BookFlip — lista zakupowa' + (title ? ' · ' + title : '') });
}
function schedule() {
  chrome.alarms.create(ALARM, { periodInMinutes: REFRESH_MINUTES });
  refreshBadge();
}
chrome.runtime.onInstalled.addListener(schedule);
chrome.runtime.onStartup.addListener(schedule);
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM) refreshBadge();
});

// Keyboard shortcuts: the worker only relays the command name to the content scripts of the active
// tab (no new permission: the tab id comes with the command). Uses are counted, numbers only, so the
// diagnostic report can tell whether the shortcuts are used at all.
const COMMANDS = ['toggle-panel', 'next-wanted'];
const USES_KEY = 'bookflipShortcutUses';
chrome.commands?.onCommand.addListener(async (command, tab) => {
  if (!COMMANDS.includes(command) || !Number.isInteger(tab?.id)) return;
  try {
    await chrome.tabs.sendMessage(tab.id, { type: 'bookflip:command', command });
  } catch {
    return; // Not a Vinted tab (no content script listens there).
  }
  const stored = await chrome.storage.local.get(USES_KEY).catch(() => ({}));
  await chrome.storage.local
    .set({ [USES_KEY]: shortcutUses(stored[USES_KEY], command) })
    .catch(() => {});
});

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  // The popup has no tab and no frame id; content scripts must come from the top frame.
  if (sender.id !== chrome.runtime.id || sender.frameId > 0) return false;
  if (message?.type === 'bookflip:paired') {
    readToken().then((token) => respond({ ok: true, paired: token !== '' }));
    return true;
  }
  if (message?.type === 'bookflip:status') {
    // Diagnostic report: pairing and the state of the connection, as codes only. One GET of the
    // shopping list (the badge's own request); nothing of the answer is passed on.
    (async () => {
      const paired = (await readToken()) !== '';
      const stored = await chrome.storage.local.get(USES_KEY).catch(() => ({}));
      const uses = shortcutUses(stored[USES_KEY]);
      try {
        const response = await fetch(BASE + '/api/extension/shopping', {
          credentials: 'omit',
          redirect: 'error',
          cache: 'no-store',
          signal: AbortSignal.timeout(10000),
        });
        respond({
          ok: true,
          paired,
          uses,
          connection: connectionState({ status: response.status }),
        });
      } catch (error) {
        respond({ ok: true, paired, uses, connection: connectionState({ error }) });
      }
    })();
    return true;
  }
  if (message?.type === 'bookflip:received') {
    // „Dotarło”: one POST, popup only; the server checks each copy is still on its way.
    const body = receivedBody(message, sender.url);
    if (!body) {
      respond({ ok: false, error: 'Nieprawidłowe dane przesyłki.' });
      return false;
    }
    sendAction(body).then(respond, (error) => respond({ ok: false, error: failureMessage(error) }));
    return true;
  }
  if (message?.type === 'bookflip:bundle') {
    // One POST for the whole parcel: the server checks each offer and writes in one transaction.
    const body = bundleBody(message, sender.url);
    if (!body) {
      respond({ ok: false, error: 'Nieprawidłowe dane paczki.' });
      return false;
    }
    sendAction(body).then(respond, (error) => respond({ ok: false, error: failureMessage(error) }));
    return true;
  }
  if (message?.type === 'bookflip:action') {
    const body = actionBody(message, sender.url);
    if (!body) {
      respond({ ok: false, error: 'Nieprawidłowe dane akcji.' });
      return false;
    }
    sendAction(body).then(respond, (error) => respond({ ok: false, error: failureMessage(error) }));
    return true;
  }
  const path = requestPath(message, sender.url);
  if (!path) {
    respond({ ok: false, error: 'Nieprawidłowe dane ogłoszenia lub ISBN.' });
    return false;
  }
  (async () => {
    try {
      const response = await fetch(BASE + path, {
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(10000),
      });
      if (response.status === 404 && message.type === 'bookflip:offer')
        return respond({ ok: true, missing: true });
      if (response.status === 403) {
        if (message.type === 'bookflip:shopping')
          setBadge('!', 'BookFlip odrzucił dostęp (parowanie).');
        return respond({
          ok: false,
          error: 'BookFlip odrzucił dostęp. Sprawdź instrukcję parowania.',
        });
      }
      if (!response.ok) return respond({ ok: false, error: 'BookFlip: HTTP ' + response.status });
      const data = await response.json();
      if (message.type === 'bookflip:shopping') applyBadge(data);
      respond({
        ok: true,
        data: [
          'bookflip:cards',
          'bookflip:identify',
          'bookflip:wardrobe',
          'bookflip:collection',
          'bookflip:edition-market',
          'bookflip:shopping',
          'bookflip:in-transit',
          'bookflip:seller-gaps',
          'bookflip:gap-sellers',
        ].includes(message.type)
          ? data
          : message.type === 'bookflip:offer'
            ? summarizeOffer(data)
            : summarizeHunter(data),
      });
    } catch (error) {
      respond({ ok: false, error: failureMessage(error) });
    }
  })();
  return true;
});
