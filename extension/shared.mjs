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

export function requestPath(message, senderUrl) {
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
  if (message.type === 'bookflip:identify' || message.type === 'bookflip:collection') {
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
