/* global self, caches */
// Service worker: keeps a copy of the app's own files (page, scripts, styles) so the page, and with
// it Łowca and its offline pack, opens where there is no connection (a cellar shop, a fair hall;
// the phone reaches the computer through Tailscale, which needs the internet).
// Network first: with a connection every file comes fresh from the computer and the copy is
// refreshed. The copy is used when the request fails, or when it hangs longer than SLOW_MS and a
// copy exists (one bar of signal). API answers, images and anything else are never kept.
const CACHE = 'bookflip-shell-v2';
const SLOW_MS = 5000;
const KEPT = new Set(['document', 'script', 'style']);

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  ),
);

/** The kept copy of a request; any address of the app opens its page (views live in index.html). */
async function keptCopy(request) {
  const kept = await caches.match(request, { ignoreSearch: true });
  if (kept || request.mode !== 'navigate') return kept;
  return (await caches.match('/')) || (await caches.match('/index.html'));
}

/** A whole, plain answer of the app itself (not an error page, a redirect or a part of a file). */
const keepable = (response) => response.status === 200 && response.type === 'basic' && !response.headers.has('Content-Range');

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || !KEPT.has(request.destination)) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  const network = fetch(request).then((response) => {
    if (keepable(response)) {
      const copy = response.clone();
      event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {}));
    }
    return response;
  });
  network.catch(() => {}); // answered from the copy: a later failure needs no handler
  const slow = new Promise((resolve) => setTimeout(resolve, SLOW_MS)).then(() => keptCopy(request));
  event.respondWith(
    (async () => {
      try {
        // A hung connection: after SLOW_MS the copy answers, if there is one; else keep waiting.
        const first = await Promise.race([network, slow]);
        return first || (await network);
      } catch {
        return (await keptCopy(request)) || Response.error();
      }
    })(),
  );
});

// „Powiadomienia na telefonie” (push-notify.mjs): a new deal while the page is closed.
self.addEventListener('push', (event) => {
  let message = {};
  try {
    message = event.data ? event.data.json() : {};
  } catch {
    message = {};
  }
  const title = typeof message.title === 'string' ? message.title : 'BookFlip';
  // Only an address of the app itself ("//host" would be another site).
  const own = (value) => typeof value === 'string' && /^\/(?!\/)/.test(value);
  const offerUrl = httpsAddress(message.offerUrl);
  // Buttons the server may name; „Otwórz ogłoszenie” only with a safe https address of the source.
  const actions = (Array.isArray(message.actions) ? message.actions : [])
    .filter((item) => item && typeof item.title === 'string' && (item.action === 'deals' || (item.action === 'open' && offerUrl)))
    .slice(0, 2)
    .map((item) => ({ action: item.action, title: item.title.slice(0, 40) }));
  const options = {
    body: typeof message.body === 'string' ? message.body : 'Nowa okazja',
    tag: typeof message.tag === 'string' ? message.tag : 'bookflip',
    data: { url: own(message.url) ? message.url : '/', offerUrl },
  };
  if (actions.length) options.actions = actions;
  // The cover comes from the app itself (through Tailscale), never from the source's server.
  if (own(message.icon) && message.icon.startsWith('/api/image?')) options.icon = message.icon;
  event.waitUntil(self.registration.showNotification(title, options));
});

// Hosts of the sources a listing may open at; must match localSourceHosts (local-scan.mjs, minus
// "www."; a test compares them). The server filters too: this is the second check.
const SOURCE_DOMAINS = ["allegro.pl","empik.com","vinted.pl","allegrolokalnie.pl","olx.pl","tezeusz.pl","dedalus.pl","skupszop.pl","antykwariat-torun.pl","kulturawraca.pl","bookway.pl","antykwariatgryf.pl","blackbooks.pl","antykwariat-conroy.pl","szarlatan.pl","staradobraksiazka.pl","kroliczajama.pl","antykwariat-exlibris.com","antykwariatnws.pl","antykwariatgelber.pl","lagano.pl","vanaheim.pl","copcorp.pl","sklep.insignis.pl"];

/** An https address of a source (host or subdomain) without credentials or a port, else null. */
function httpsAddress(value) {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    const known = SOURCE_DOMAINS.some((domain) => host === domain || host.endsWith('.' + domain));
    return url.protocol === 'https:' && known && !url.username && !url.password && !url.port ? url.href : null;
  } catch {
    return null;
  }
}

// A tap opens the app (an open tab is focused and sent to the address); the button „Otwórz
// ogłoszenie” opens the listing itself, „Pokaż w Okazjach” (and the tap) the deal's card.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  if (event.action === 'open' && httpsAddress(data.offerUrl)) {
    event.waitUntil(self.clients.openWindow(data.offerUrl));
    return;
  }
  const url = new URL(data.url || '/', self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((client) => new URL(client.url).origin === self.location.origin);
      // navigate() is missing in some browsers and refused for a window this worker does not
      // control: then a new window opens at the address.
      if (open?.navigate)
        return open
          .focus()
          .then((client) => client.navigate(url))
          .catch(() => self.clients.openWindow(url));
      return self.clients.openWindow(url);
    }),
  );
});
