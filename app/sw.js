/* global self, caches */
// Service worker: keeps a whole copy of the app's own files (page, ~80 scripts, styles) so the page
// opens at once on a phone (no request for every file on every start, only for the data) and, with
// it, Łowca and its offline pack open where there is no connection (a cellar shop, a fair hall; the
// phone reaches the computer through Tailscale, which needs the internet).
// One build, one cache: the page names its build (<meta name=bookflip-build>) and lists its files
// (modulepreload and stylesheet links). A start is answered from the newest COMPLETE cache; a few
// seconds later the worker asks the computer for the page, and when its build differs it downloads
// the whole new set into a new cache and drops the old one, so the next start shows the new
// version and never a mix of two. Without any complete cache (first visit) the files come from the
// network, as before. API answers, images and anything else are never kept.
const PREFIX = 'bookflip-build-';
const REFRESH_AFTER_MS = 4000;
const KEPT = new Set(['document', 'script', 'style']);

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => !key.startsWith(PREFIX)).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
      // The first visit has no worker yet when the page loads: fill the copy once it is active.
      .then(() => refresh()),
  ),
);

/** The newest complete cache (it holds "/", which is stored last), or null. */
async function currentCache() {
  const names = (await caches.keys()).filter((key) => key.startsWith(PREFIX));
  for (const name of names.reverse()) {
    const cache = await caches.open(name);
    if (await cache.match('/')) return cache;
  }
  return null;
}

/** The kept copy of a request; any address of the app opens its page (views live in index.html). */
async function keptCopy(request) {
  const cache = await currentCache();
  if (!cache) return undefined;
  const kept = await cache.match(request, { ignoreSearch: true });
  if (kept || request.mode !== 'navigate') return kept;
  return cache.match('/');
}

/** A whole, plain answer of the app itself (not an error page, a redirect or a part of a file). */
const keepable = (response) => response.status === 200 && response.type === 'basic' && !response.headers.has('Content-Range');

let refreshing = false;
/** Downloads the current build when it is not the kept one; the old caches go only after it is whole. */
async function refresh() {
  if (refreshing) return;
  refreshing = true;
  try {
    await new Promise((resolve) => setTimeout(resolve, REFRESH_AFTER_MS));
    const page = await fetch('/', { cache: 'no-cache' });
    if (!keepable(page)) return;
    const html = await page.clone().text();
    const build = /<meta name=bookflip-build content=([\w-]+)>/.exec(html)?.[1];
    if (!build) return;
    const name = PREFIX + build;
    if ((await caches.keys()).includes(name) && (await (await caches.open(name)).match('/'))) return;
    const urls = new Set(['/app.js']);
    for (const match of html.matchAll(/<link rel=(?:modulepreload|stylesheet) href=(\/[^\s>]+)>/g)) urls.add(match[1]);
    await caches.delete(name);
    const cache = await caches.open(name);
    try {
      for (const url of urls) {
        const response = await fetch(url, { cache: 'no-cache' });
        if (!keepable(response)) throw Error('INCOMPLETE');
        await cache.put(url, response);
      }
      await cache.put('/', page); // last: its presence says the copy is whole
    } catch {
      await caches.delete(name);
      return;
    }
    for (const key of await caches.keys()) if (key.startsWith(PREFIX) && key !== name) await caches.delete(key);
  } catch {
    // offline or the computer is off: the kept copy stays
  } finally {
    refreshing = false;
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || !KEPT.has(request.destination)) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') event.waitUntil(refresh());
  event.respondWith(
    (async () => {
      const kept = await keptCopy(request);
      if (kept) return kept;
      try {
        return await fetch(request);
      } catch {
        return Response.error();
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
