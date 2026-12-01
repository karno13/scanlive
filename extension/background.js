/* global chrome */
import {
  badgeFor,
  failureMessage,
  requestPath,
  summarizeHunter,
  summarizeOffer,
} from './shared.mjs';

const BASE = 'http://127.0.0.1:4317';
const ALARM = 'bookflip-shopping';
const REFRESH_MINUTES = 15;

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
    applyBadge(await response.json());
  } catch {
    setBadge('', '');
  }
}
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

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  // The popup has no tab and no frame id; content scripts must come from the top frame.
  if (sender.id !== chrome.runtime.id || sender.frameId > 0) return false;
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
