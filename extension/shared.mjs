// Pure helpers shared by the extension worker and Node tests.
export function listingId(raw) {
  try {
    const url = new URL(raw);
    if (!['https://www.vinted.pl', 'https://vinted.pl'].includes(url.origin)) return null;
    return url.pathname.match(/^\/items\/(\d{1,20})(?:-|\/|$)/)?.[1] ?? null;
  } catch {
    return null;
  }
}

// The popup's own address (it has no tab and no frame id); content scripts on Vinted never match.
function fromPopup(senderUrl) {
  try {
    const url = new URL(senderUrl);
    return url.protocol === 'chrome-extension:' && url.pathname === '/popup.html';
  } catch {
    return false;
  }
}

const POPUP_PATHS = {
  'bookflip:shopping': '/api/extension/shopping',
  'bookflip:gap-sellers': '/api/extension/gap-sellers',
  'bookflip:in-transit': '/api/extension/in-transit',
};

// „Dotarło” from the popup: the copy ids the server itself listed in „W drodze” (never a price or a
// state). Only the popup may send it.
export function receivedBody(message, senderUrl) {
  if (message?.type !== 'bookflip:received' || !fromPopup(senderUrl)) return null;
  const ids = message.copyIds;
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    ids.length > 60 ||
    ids.some((id) => typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(id))
  )
    return null;
  return { action: 'received', copyIds: [...new Set(ids)] };
}

export function requestPath(message, senderUrl) {
  if (Object.hasOwn(POPUP_PATHS, message?.type)) {
    // Only the extension's own popup may ask for the shopping list, the sellers with many gaps and
    // the books on their way.
    return fromPopup(senderUrl) ? POPUP_PATHS[message.type] : null;
  }
  if (message?.type === 'bookflip:seller-gaps') {
    // On a profile the seller is the page's own address; on a listing the id of the listing plus the
    // profile id the page links to (a hint the server uses only when it does not know the offer).
    try {
      const url = new URL(senderUrl);
      if (!['https://vinted.pl', 'https://www.vinted.pl'].includes(url.origin)) return null;
      const member = url.pathname.match(/^\/member\/(\d{1,20})(?:-|\/|$)/)?.[1];
      if (member) return '/api/extension/seller-gaps?' + new URLSearchParams({ seller: member });
      const id = listingId(senderUrl);
      if (!id || message.id !== id) return null;
      const query = new URLSearchParams({ id });
      if (message.seller != null) {
        if (typeof message.seller !== 'string' || !/^\d{1,20}$/.test(message.seller)) return null;
        query.set('seller', message.seller);
      }
      return '/api/extension/seller-gaps?' + query;
    } catch {
      return null;
    }
  }
  if (message?.type === 'bookflip:wardrobe') {
    try {
      const url = new URL(senderUrl);
      if (!['https://vinted.pl', 'https://www.vinted.pl'].includes(url.origin)) return null;
      const id = url.pathname.match(/^\/member\/(\d{1,20})(?:-|\/|$)/)?.[1];
      return id ? '/api/extension/wardrobe?' + new URLSearchParams({ id }) : null;
    } catch {
      return null;
    }
  }
  if (message?.type === 'bookflip:cards') {
    try {
      const sender = new URL(senderUrl);
      if (!['https://vinted.pl', 'https://www.vinted.pl'].includes(sender.origin)) return null;
      if (!Array.isArray(message.ids) || !message.ids.length || message.ids.length > 20)
        return null;
      if (message.ids.some((id) => typeof id !== 'string' || !/^\d{1,20}$/.test(id))) return null;
      const query = new URLSearchParams({ ids: [...new Set(message.ids)].join(',') });
      if (message.titles != null) {
        if (
          !Array.isArray(message.titles) ||
          message.titles.length > 8 ||
          message.titles.some(
            (pair) =>
              !Array.isArray(pair) ||
              pair.length !== 2 ||
              !message.ids.includes(pair[0]) ||
              typeof pair[1] !== 'string' ||
              pair[1].length > 120,
          )
        )
          return null;
        if (new Set(message.titles.map((pair) => pair[0])).size !== message.titles.length)
          return null;
        query.set('titles', JSON.stringify(message.titles));
      }
      return '/api/extension/cards?' + query;
    } catch {
      return null;
    }
  }
  const id = listingId(senderUrl);
  if (!id || !message || message.id !== id) return null;
  if (message.type === 'bookflip:offer') return '/api/offers/' + encodeURIComponent('Vinted:' + id);
  if (
    message.type === 'bookflip:identify' ||
    message.type === 'bookflip:collection' ||
    message.type === 'bookflip:edition-market'
  ) {
    const title = message.title ?? '';
    const isbnText = message.isbnText ?? '';
    if (
      typeof title !== 'string' ||
      title.length > 250 ||
      typeof isbnText !== 'string' ||
      isbnText.length > 180
    )
      return null;
    const query = new URLSearchParams({ id, title, isbnText });
    if (message.type === 'bookflip:identify' && message.cover === true) query.set('cover', '1');
    return (
      (message.type === 'bookflip:collection'
        ? '/api/extension/collection?'
        : message.type === 'bookflip:edition-market'
          ? '/api/extension/edition-market?'
          : '/api/extension/identify?') + query
    );
  }
  if (message.type !== 'bookflip:isbn') return null;
  const isbn = String(message.isbn ?? '')
    .trim()
    .replace(/[-\s]/g, '')
    .toUpperCase();
  if (!/^(?:97[89]\d{10}|\d{9}[\dX])$/.test(isbn)) return null;
  const query = new URLSearchParams({ isbn });
  if (message.price != null && message.price !== '') {
    const price = String(message.price).trim().replace(',', '.');
    if (!/^\d{1,5}(?:\.\d{1,2})?$/.test(price) || Number(price) <= 0) return null;
    query.set('price', price);
  }
  return '/api/hunter?' + query.toString();
}

// BookFlip sends last_seen_at as an ISO string (older shapes used epoch ms); content scripts
// get one number of milliseconds, or null when the value is missing or unreadable.
export function parseObservedAt(value) {
  if (value == null || value === '' || typeof value === 'boolean') return null;
  const ms = typeof value === 'number' ? value : Date.parse(String(value));
  return Number.isFinite(ms) && ms > 0 ? ms : null;
}

// One Polish message per failure kind, so the panel says what actually went wrong.
export function failureMessage(error) {
  const name = error?.name;
  if (name === 'TimeoutError' || name === 'AbortError')
    return 'BookFlip nie odpowiedział w ciągu 10 s. Spróbuj ponownie za chwilę.';
  if (name === 'SyntaxError')
    return 'BookFlip zwrócił odpowiedź, której nie da się odczytać (nieprawidłowy JSON).';
  return 'Brak połączenia z BookFlip (127.0.0.1:4317). Sprawdź, czy aplikacja działa.';
}

// Connection state for the diagnostic report: only a short code, never the response.
// 'ok' | '403' | 'timeout' | 'brak' (no connection) | 'http' (another status).
export function connectionState({ status, error } = {}) {
  if (Number.isInteger(status))
    return status === 403 ? '403' : status >= 200 && status < 300 ? 'ok' : 'http';
  const name = error?.name;
  return name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'brak';
}

// Counts of keyboard-shortcut uses (numbers only), plus one for `command` when it is a known name.
// Anything else in storage is dropped, so the report never carries more than two integers.
export function shortcutUses(previous, command) {
  const uses = {};
  for (const name of ['toggle-panel', 'next-wanted']) {
    const value = previous?.[name];
    const count = Number.isSafeInteger(value) && value >= 0 ? Math.min(value, 999999) : 0;
    uses[name] = count + (name === command && count < 999999 ? 1 : 0);
  }
  return uses;
}

export function summarizeOffer(data) {
  const match = data.matches?.findLast((entry) => entry.status === 'active');
  return {
    title: match?.editionTitle ?? data.title ?? null,
    matched: Boolean(match),
    isbn: data.observedIsbn ?? null,
    storedPrice: data.currency === 'PLN' ? data.currentPrice : null,
    lastSeenAt: parseObservedAt(data.lastSeenAt),
    worth: data.worth
      ? {
          estimate: data.worth.worth,
          low: data.worth.worthLow,
          high: data.worth.worthHigh,
          confidenceLabel: data.worth.confidenceLabel,
          sold: data.worth.sold,
          live: data.worth.live,
        }
      : null,
  };
}

export function summarizeHunter(data) {
  const value = data.value ?? data.market?.value;
  return {
    title: data.edition?.title ?? data.market?.title ?? null,
    found: Boolean(data.found),
    reason: data.reason ?? null,
    value: value
      ? {
          estimate: value.estimate,
          low: value.low,
          high: value.high,
          confidenceLabel: value.confidenceLabel,
          sold: value.sold,
        }
      : null,
    price: data.price ?? null,
    verdict: data.verdict?.label ?? null,
    target: data.target ?? null,
    inStock: data.inStock ?? null,
    chance: data.liquidity?.chance ?? null,
  };
}

// Search phrase for a missing volume: its title and the author's surname (never an ISBN — the
// title is only a search phrase, not evidence). The surname is left out when the title has it.
export function searchPhrase(title, author) {
  const clean = String(title ?? '')
    .replace(/^[.…\s]+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  const name = String(author ?? '').trim();
  const surname = name.includes(',') ? name.split(',')[0].trim() : name.split(/\s+/).pop();
  if (!clean) return '';
  return surname && !clean.toLowerCase().includes(surname.toLowerCase())
    ? clean + ' ' + surname
    : clean;
}

// A plain Vinted search link; only the owner opens it (a click in the popup), the extension fetches nothing.
export function vintedSearchUrl(title, author) {
  const phrase = searchPhrase(title, author);
  return phrase
    ? 'https://www.vinted.pl/catalog?' + new URLSearchParams({ search_text: phrase })
    : null;
}

// Toolbar badge for the shopping list: the number of missing volumes with an offer in the owner's price.
export function badgeFor(data) {
  const count = Number(data?.inPrice);
  return Number.isInteger(count) && count > 0
    ? { text: count > 99 ? '99+' : String(count) }
    : { text: '' };
}

export const TOKEN_KEY = 'bookflipToken';
// The pairing token is a base64url string of 43 characters; anything else is not pasted in.
export const tokenShape = (value) =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{20,100}$/.test(value);

// Body of the one write the extension makes (POST /api/extension/action): the listing it is on, the
// visible title and ISBN text (as for the collection lookup) and the action. Null for anything else.
export function actionBody(message, senderUrl) {
  const id = listingId(senderUrl);
  if (!id || !message || message.type !== 'bookflip:action' || message.id !== id) return null;
  if (!['ordered', 'limit', 'adopt'].includes(message.action)) return null;
  const title = message.title ?? '';
  const isbnText = message.isbnText ?? '';
  if (typeof title !== 'string' || title.length > 250) return null;
  if (typeof isbnText !== 'string' || isbnText.length > 180) return null;
  const body = { action: message.action, id, title, isbnText };
  if (message.action === 'adopt') {
    if (
      typeof message.collectionId !== 'string' ||
      !/^[A-Za-z0-9_-]{1,80}$/.test(message.collectionId)
    )
      return null;
    body.collectionId = message.collectionId;
  }
  // The proposal from the edition's prices: the server recomputes the amount, none is sent.
  if (message.action === 'limit' && message.basis === 'median') body.basis = 'median';
  else if (message.action === 'limit') {
    if (!Number.isInteger(message.price) || message.price < 1 || message.price > 999999)
      return null;
    body.price = message.price;
  }
  return body;
}

// Body of „Kupione — w drodze: cała paczka”: one seller and at most 10 of their offers (ids the panel
// took from the server's own seller-gaps answer). On a profile page the seller must be that profile;
// the server checks every offer again. Null for anything else.
export function bundleBody(message, senderUrl) {
  if (message?.type !== 'bookflip:bundle') return null;
  try {
    const url = new URL(senderUrl);
    if (!['https://vinted.pl', 'https://www.vinted.pl'].includes(url.origin)) return null;
    const member = url.pathname.match(/^\/member\/(\d{1,20})(?:-|\/|$)/)?.[1];
    if (!member && !listingId(senderUrl)) return null;
    if (typeof message.sellerId !== 'string' || !/^\d{1,20}$/.test(message.sellerId)) return null;
    if (member && member !== message.sellerId) return null;
    const ids = message.offerIds;
    if (
      !Array.isArray(ids) ||
      !ids.length ||
      ids.length > 10 ||
      ids.some((id) => typeof id !== 'string' || !/^\d{1,20}$/.test(id))
    )
      return null;
    // On a listing the open listing is part of the parcel the panel offered.
    const current = listingId(senderUrl);
    if (!member && !ids.includes(current)) return null;
    return { action: 'ordered_bundle', sellerId: message.sellerId, offerIds: [...new Set(ids)] };
  } catch {
    return null;
  }
}
