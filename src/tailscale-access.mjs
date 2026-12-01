// @ts-check
// Tailscale Serve is the ONLY supported remote entry point. Never bind the
// BookFlip HTTP server to LAN/tailnet interfaces or accept Funnel traffic.
const hostPattern = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.[a-z0-9-]+(?:\.[a-z0-9-]+)*\.ts\.net$/;

export function tailscaleAccessFromEnv(env = process.env) {
  const rawHost = String(env.BOOKFLIP_TAILSCALE_HOST || '').trim();
  const rawUser = String(env.BOOKFLIP_TAILSCALE_USER || '').trim();
  if (!rawHost && !rawUser) return null;
  const host = rawHost.toLowerCase();
  const user = rawUser.toLowerCase();
  if (!hostPattern.test(host) || !user || user.length > 254 || /[\s\r\n]/.test(user))
    throw Error('INVALID_TAILSCALE_CONFIGURATION');
  return { host, user };
}

// ID of the bundled extension, fixed by the `key` in extension/manifest.json (a test recomputes it).
// Used when BOOKFLIP_EXTENSION_ID is unset; a valid value of the variable replaces it, any other
// value (e.g. "off") pairs no extension. Other IDs stay rejected.
export const DEFAULT_EXTENSION_ID = 'cgdopfjjkbcgiaekpmgediafpakiplaf';
const reportedExtensions = new Set();

function pairedExtensionId(env = process.env) {
  const raw = env.BOOKFLIP_EXTENSION_ID;
  if (raw == null || String(raw).trim() === '') return DEFAULT_EXTENSION_ID;
  const id = String(raw).trim();
  if (/^[a-p]{32}$/.test(id)) return id;
  // "off" is the documented way to pair nothing; any other value is most likely a typo.
  if (id.toLowerCase() !== 'off' && !reportedExtensions.has('invalid:' + id)) {
    reportedExtensions.add('invalid:' + id);
    console.warn(
      '[BookFlip] BOOKFLIP_EXTENSION_ID nie wygląda na identyfikator rozszerzenia (32 litery a–p); parowanie wyłączone. Usuń zmienną, by użyć domyślnego identyfikatora, albo ustaw "off".',
    );
  }
  return '';
}

// Once per process and extension: a refused extension origin is the usual first-run pairing
// problem, so the server log carries the ready-to-use setting.
function reportRefusedExtension(origin, pairedId) {
  const id = /^chrome-extension:[/][/]([a-p]{32})$/.exec(origin)?.[1];
  if (!id || id === pairedId || reportedExtensions.has(id)) return;
  reportedExtensions.add(id);
  console.warn(
    `[BookFlip] Rozszerzenie ${id} zostało odrzucone (403). Aby je sparować, uruchom z BOOKFLIP_EXTENSION_ID=${id}`,
  );
}

function isLoopback(address) {
  return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1';
}

// The only write the paired extension may make: quick actions on the listing it is looking at.
// Exact method and path; the server recomputes which volumes the listing certainly matches
// (extension-actions.mjs). Needs the pairing token (`npm run extension-token`). The token guards
// against a foreign copy of the extension loaded with the same public key (same id and origin); the
// route is open from the app's own origin like the app's other writes (tested).
const EXTENSION_WRITE_ROUTES = [{ method: 'POST', path: '/api/extension/action' }];

/**
 * @param {any} request
 * @param {{ host: string, user: string } | null} [access]
 * @param {((token: string) => boolean) | null} [verifyToken] checks the extension pairing token
 */
export function validateBookflipRequest(request, access = null, verifyToken = null) {
  const port = String(request.socket.localPort || 4317);
  const localHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  const host = String(request.headers.host || '').toLowerCase();
  const local = localHosts.has(host);
  // Serve injects this identity header and strips client-supplied copies.
  // Funnel does not provide it; reject Funnel even if exposed accidentally.
  const viaServe = Boolean(
    access &&
    host === access.host &&
    isLoopback(request.socket.remoteAddress) &&
    String(request.headers['tailscale-user-login'] || '').toLowerCase() === access.user,
  );
  if (!local && !viaServe) return { status: 403, error: 'INVALID_HOST' };
  const origin = request.headers.origin;
  if (origin) {
    let parsed;
    try {
      parsed = new URL(origin);
    } catch {
      return { status: 403, error: 'INVALID_ORIGIN' };
    }
    const localOrigin =
      local && parsed.protocol === 'http:' && localHosts.has(parsed.host.toLowerCase());
    const remoteOrigin = viaServe && parsed.origin === `https://${access.host}`;
    // Optional private extension pairing, only for the read-only lookups it needs.
    const extensionId = pairedExtensionId();
    const fromExtension =
      local &&
      isLoopback(request.socket.remoteAddress) &&
      extensionId !== '' &&
      origin === `chrome-extension://${extensionId}`;
    const extensionWrite =
      fromExtension &&
      EXTENSION_WRITE_ROUTES.some(
        (route) =>
          route.method === request.method &&
          route.path === String(request.url || '').split('?', 1)[0],
      );
    const extensionOrigin =
      fromExtension &&
      request.method === 'GET' &&
      /^\/api\/(?:hunter(?:\?|$)|extension\/(?:cards|identify|wardrobe|collection|edition-market|shopping|in-transit|seller-gaps|gap-sellers)(?:\?|$)|offers\/Vinted(?:%3A|:)\d{1,20}(?:\?|$))/i.test(
        String(request.url || ''),
      );
    if (!localOrigin && !remoteOrigin && !extensionOrigin && !extensionWrite) {
      if (local && isLoopback(request.socket.remoteAddress))
        reportRefusedExtension(origin, extensionId);
      return { status: 403, error: 'INVALID_ORIGIN' };
    }
  }
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) {
    if (!origin) return { status: 403, error: 'ORIGIN_REQUIRED' };
    // A write from the extension origin needs the pairing token; the app's own origins never send one.
    if (origin.startsWith('chrome-extension://')) {
      const token = request.headers['x-bookflip-token'];
      if (typeof token !== 'string' || !token)
        return { status: 403, error: 'EXTENSION_TOKEN_REQUIRED' };
      if (!verifyToken || !verifyToken(token))
        return { status: 403, error: 'EXTENSION_TOKEN_INVALID' };
    }
    const type = String(request.headers['content-type'] || '')
      .split(';', 1)[0]
      .trim()
      .toLowerCase();
    if (type !== 'application/json') return { status: 415, error: 'JSON_REQUIRED' };
  }
  return null;
}
