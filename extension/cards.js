/* global chrome, document, location, window, IntersectionObserver, MutationObserver */
(() => {
  const selector = 'a[href*="/items/"]';
  const cache = new Map();
  const cards = new Map();
  const visible = new Set();
  const pending = new Set();
  const ttl = 120000;
  const labels = {
    deal: 'Okazja',
    fair: 'Cena zbliżona',
    expensive: 'Powyżej wyceny',
    stale: 'Nieaktualne dane',
    uncertain: 'Niska pewność',
    unknown: 'Brak wyceny',
    missing: 'Poza bazą',
    suggestion: 'Sugestia wydania',
    ambiguous: 'Kilka wydań',
    bundle: 'Możliwy zestaw',
  };
  const money = (n) => (Number.isFinite(n) ? (n / 100).toFixed(2).replace('.', ',') + ' zł' : '—');
  const idOf = (anchor) => {
    try {
      const url = new URL(anchor.href);
      if (url.origin !== location.origin) return null;
      return url.pathname.match(/^\/items\/(\d{1,20})(?:-|\/|$)/)?.[1] ?? null;
    } catch {
      return null;
    }
  };
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:2147483646';
  const shadow = host.attachShadow({ mode: 'closed' });
  const bar = document.createElement('div');
  bar.style.cssText =
    'background:white;color:#173335;border:1px solid #ccc;border-radius:10px;padding:10px;box-shadow:0 3px 16px #0002;font:13px system-ui;display:flex;gap:8px;align-items:center;flex-wrap:wrap;max-width:85vw';
  const status = document.createElement('span');
  const filter = document.createElement('select');
  for (const [value, label] of [
    ['all', 'Wszystkie'],
    ['deal', 'Wyróżnij okazje'],
    ['known', 'Wyróżnij wycenione'],
  ]) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    filter.append(option);
  }
  filter.setAttribute('aria-label', 'Filtr BookFlip');
  const retry = document.createElement('button');
  retry.textContent = 'Odśwież';
  retry.type = 'button';
  bar.append(status, filter, retry);
  shadow.append(bar);
  let page = '';
  let epoch = 0;
  let busy = false;
  let error = '';
  let timer;
  let scanTimer;
  let pausedUntil = 0;
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) visible.add(entry.target);
        else visible.delete(entry.target);
      }
      schedule();
    },
    { rootMargin: '150px' },
  );

  function remove(anchor) {
    const card = cards.get(anchor);
    if (!card) return;
    observer.unobserve(anchor);
    visible.delete(anchor);
    card.badge.remove();
    cards.delete(anchor);
  }

  function paint(card) {
    const cached = cache.get(card.id);
    const item = cached?.item;
    const state =
      item && (Date.now() - cached.at > ttl || error) && item.status === 'deal'
        ? 'stale'
        : item?.status;
    const text = item
      ? 'BF: ' +
        (labels[state] || 'Brak danych') +
        (item.estimate != null ? ' · ~' + money(item.estimate) : '') +
        (item.suggestedTitle ? ' · ' + item.suggestedTitle : '') +
        (item.price != null ? ' · baza ' + money(item.price) : '')
      : 'BF: oczekuje';
    if (card.badge.textContent !== text) card.badge.textContent = text;
    card.badge.style.background =
      state === 'deal' ? '#d9f5e5' : state === 'expensive' ? '#ffe5df' : '#f0f3f3';
    card.badge.style.color = '#173335';
    card.badge.style.outline =
      filter.value !== 'all' &&
      (filter.value === 'deal' ? state === 'deal' : item?.estimate != null)
        ? '3px solid #008b70'
        : 'none';
    card.badge.title =
      state === 'suggestion' || state === 'ambiguous'
        ? 'Sugestia katalogowa, niepotwierdzone wydanie. Otwórz ofertę, aby sprawdzić.'
        : 'Cena z lokalnej bazy, nie cena bieżąca. Ostatnia obserwacja: ' +
          (item?.lastSeenAt ?? 'brak') +
          '. Porównaj z ceną na Vinted przed zakupem.';
  }

  function update() {
    const ids = new Set([...cards.values()].map((card) => card.id));
    let known = 0,
      deals = 0;
    for (const id of ids) {
      const item = cache.get(id)?.item;
      if (item?.estimate != null) known++;
      if (item?.status === 'deal' && !error && Date.now() - cache.get(id).at <= ttl) deals++;
    }
    status.textContent =
      error || 'BookFlip · ' + known + '/' + ids.size + ' wycen · ' + deals + ' okazji z bazy';
    for (const card of cards.values()) paint(card);
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(flush, 150);
  }

  async function flush() {
    if (busy || Date.now() < pausedUntil) return;
    const now = Date.now();
    const ids = [...new Set([...visible].map((anchor) => cards.get(anchor)?.id).filter(Boolean))]
      .filter((id) => !pending.has(id) && now - (cache.get(id)?.at ?? 0) > ttl)
      .slice(0, 8);
    if (!ids.length) return;
    busy = true;
    const run = epoch;
    for (const id of ids) pending.add(id);
    try {
      const titles = ids.flatMap((id) => {
        const card = [...cards.values()].find((item) => item.id === id);
        return card?.title ? [[id, card.title]] : [];
      });
      const response = await chrome.runtime.sendMessage({ type: 'bookflip:cards', ids, titles });
      if (run !== epoch) return;
      if (!response?.ok || !Array.isArray(response.data?.items))
        throw Error(response?.error || 'Brak odpowiedzi BookFlip');
      for (const item of response.data.items) {
        if (ids.includes(item.id)) cache.set(item.id, { item, at: Date.now() });
      }
      if (ids.some((id) => !cache.has(id))) throw Error('Niepełna odpowiedź BookFlip');
      while (cache.size > 1000) cache.delete(cache.keys().next().value);
      error = '';
    } catch (e) {
      if (run === epoch) {
        error = String(e.message || e);
        pausedUntil = Date.now() + 30000;
      }
    } finally {
      for (const id of ids) pending.delete(id);
      busy = false;
      update();
      if (!error) schedule();
    }
  }

  function scan() {
    const nextPage = location.pathname + location.search;
    if (page !== nextPage) {
      page = nextPage;
      epoch++;
      for (const anchor of cards.keys()) remove(anchor);
      error = '';
      pausedUntil = 0;
    }
    for (const [anchor, card] of cards) {
      if (!anchor.isConnected || idOf(anchor) !== card.id || !card.badge.isConnected)
        remove(anchor);
    }
    // Search results and wardrobes only. Require an image link to avoid annotating navigation.
    if (!/^\/(?:catalog|member|favorites)(?:\/|$)/.test(location.pathname)) {
      host.remove();
      return;
    }
    const seen = new Set();
    for (const anchor of document.querySelectorAll(selector)) {
      const id = idOf(anchor);
      if (!id || !anchor.querySelector('img') || seen.has(id)) continue;
      seen.add(id);
      if (cards.has(anchor)) continue;
      const badge = document.createElement('span');
      badge.style.cssText =
        'display:block;padding:4px 6px;border-radius:5px;font:11px/1.4 system-ui;pointer-events:none;overflow-wrap:anywhere';
      // Adjacent to the link, never nested in a clickable Vinted control.
      anchor.after(badge);
      const alt = anchor.querySelector('img')?.getAttribute('alt')?.trim() || '';
      const title =
        alt.length >= 4 &&
        alt.length <= 120 &&
        !/^(?:zdjęcie|image|photo|item|produkt)\b/i.test(alt)
          ? alt
          : '';
      cards.set(anchor, { id, badge, title });
      observer.observe(anchor);
      paint(cards.get(anchor));
    }
    if (cards.size && !host.isConnected) document.documentElement.append(host);
    if (!cards.size) host.remove();
    update();
    schedule();
  }
  filter.addEventListener('change', update);
  retry.addEventListener('click', () => {
    cache.clear();
    pausedUntil = 0;
    error = '';
    update();
    schedule();
  });
  const mutations = new MutationObserver((records) => {
    if (
      !records.some(
        (record) =>
          record.type === 'attributes' ||
          [...record.addedNodes, ...record.removedNodes].some(
            (n) => n.nodeType === 1 && (n.matches?.(selector) || n.querySelector?.(selector)),
          ),
      )
    )
      return;
    clearTimeout(scanTimer);
    scanTimer = setTimeout(scan, 250);
  });
  mutations.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['href'],
  });
  window.addEventListener('popstate', scan);
  setInterval(() => {
    if (page !== location.pathname + location.search) scan();
    if (error && Date.now() >= pausedUntil) {
      error = '';
      schedule();
    } else if (
      !error &&
      !busy &&
      [...visible].some((anchor) => {
        const id = cards.get(anchor)?.id;
        return id && Date.now() - (cache.get(id)?.at ?? 0) > ttl;
      })
    ) {
      update();
      schedule();
    }
  }, 1000);
  scan();
})();
