/* global chrome, document, location, window, IntersectionObserver, MutationObserver */
(() => {
  const sel = globalThis.bookflipSelectors;
  const selector = sel.itemLink;
  const cache = new Map();
  const cards = new Map();
  const visible = new Set();
  const pending = new Set();
  const ttl = 120000;
  const { money, evaluate: evaluateCard, view, rankRow: rankCard } = globalThis.bookflipCardState;
  const idOf = (anchor) => {
    try {
      const url = new URL(anchor.href);
      if (url.origin !== location.origin) return null;
      return sel.itemIdFromPath(url.pathname);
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
    ['missing', 'Wyróżnij brakujące tomy'],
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
  const maxPrice = document.createElement('input');
  maxPrice.type = 'number';
  maxPrice.min = '0';
  maxPrice.step = '0.01';
  maxPrice.placeholder = 'Cena do (zł)';
  maxPrice.setAttribute('aria-label', maxPrice.placeholder);
  const minGain = maxPrice.cloneNode();
  minGain.placeholder = 'Różnica od (zł)';
  minGain.setAttribute('aria-label', minGain.placeholder);
  const details = document.createElement('details');
  const summary = document.createElement('summary');
  summary.textContent = 'Ranking okazji';
  const ranking = document.createElement('ol');
  details.append(summary, ranking);
  const wardrobe = document.createElement('button');
  wardrobe.type = 'button';
  wardrobe.textContent = 'Analizuj szafę';
  const report = document.createElement('div');
  report.setAttribute('aria-live', 'polite');
  const gapsLine = document.createElement('div');
  gapsLine.setAttribute('aria-live', 'polite');
  gapsLine.style.cssText = 'flex-basis:100%';
  const diagnostics = globalThis.bookflipPage.diagnosticsControl({
    ask: (message) => chrome.runtime.sendMessage(message),
    version: chrome.runtime.getManifest?.().version,
  });
  bar.append(
    status,
    filter,
    maxPrice,
    minGain,
    retry,
    details,
    wardrobe,
    diagnostics,
    report,
    gapsLine,
  );
  const { grosze, visiblePrice } = globalThis.bookflipPurchase;
  let rankingKey = '';
  function meetsFilters(price, estimate) {
    const max = grosze(maxPrice.value);
    const min = grosze(minGain.value);
    return (
      (max == null || (price != null && price <= max)) &&
      (min == null || (price != null && estimate != null && estimate - price >= min))
    );
  }
  // Read once per card (innerText forces layout); refreshed when the card scrolls into view.
  function cardPrice(anchor) {
    const card = anchor.closest(sel.card);
    if (!card || card.querySelectorAll(selector).length !== 1) return null;
    const element = card.querySelector(sel.cardPrice);
    return element?.getClientRects().length ? visiblePrice(element.innerText || '') : null;
  }
  shadow.append(bar);
  let page = '';
  let epoch = 0;
  let busy = false;
  let error = '';
  let timer;
  let scanTimer;
  let filterTimer;
  let paintTimer;
  let pausedUntil = 0;
  let problemSince = 0;
  let layoutWarning = false;
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          visible.add(entry.target);
          const card = cards.get(entry.target);
          if (card) {
            card.pagePrice = cardPrice(entry.target);
            card.key = '';
          }
        } else visible.delete(entry.target);
      }
      // Cards that just came into view are painted from cache even when nothing needs fetching.
      clearTimeout(paintTimer);
      paintTimer = setTimeout(update, 50);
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

  function evaluate(card) {
    return evaluateCard(card, cache.get(card.id), { error, now: Date.now(), ttl });
  }

  function paint(entry) {
    const { card } = entry;
    const shown = view(entry, {
      mode: filter.value,
      active: filter.value !== 'all' || Boolean(maxPrice.value || minGain.value),
      meets: meetsFilters(entry.pagePrice ?? entry.item?.price, entry.item?.estimate),
    });
    // Same output as last time: no style writes.
    if (card.key === shown.key) return;
    card.key = shown.key;
    if (card.badge.textContent !== shown.text) card.badge.textContent = shown.text;
    card.badge.style.background = shown.background;
    card.badge.style.fontWeight = shown.bold ? '700' : '400';
    card.badge.style.color = '#173335';
    card.badge.style.outline = shown.outline;
    card.badge.title = shown.title;
  }

  function update() {
    const ids = new Set([...cards.values()].map((card) => card.id));
    let known = 0,
      deals = 0,
      wanted = 0;
    for (const id of ids) {
      const item = cache.get(id)?.item;
      if (item?.estimate != null) known++;
      if (item?.collection === 'missing') wanted++;
      if (item?.status === 'deal' && !error && Date.now() - cache.get(id).at <= ttl) deals++;
    }
    status.textContent =
      error ||
      (layoutWarning && !cards.size
        ? globalThis.bookflipPage.MESSAGE
        : 'BookFlip · ' +
          known +
          '/' +
          ids.size +
          ' wycen · ' +
          deals +
          ' okazji z bazy' +
          (wanted ? ' · ' + wanted + ' brakuje w kolekcji' : ''));
    const states = [...cards.values()].map(evaluate);
    // Only cards near the viewport touch the DOM; the rest repaint when they scroll into view.
    for (const entry of states) if (visible.has(entry.card.anchor)) paint(entry);
    const rows = states
      .map((entry) => rankCard(entry, meetsFilters))
      .filter(Boolean)
      .sort((a, b) => b.gain - a.gain)
      .slice(0, 10);
    const nextKey = JSON.stringify(
      rows.map(({ card, gain }) => [card.anchor.href, card.title, gain]),
    );
    if (nextKey === rankingKey) return;
    rankingKey = nextKey;
    ranking.replaceChildren(
      ...rows.map(({ card, gain }) => {
        const row = document.createElement('li');
        const link = document.createElement('a');
        link.href = card.anchor.href;
        link.textContent = (card.title || 'Oferta ' + card.id) + ' · ' + money(gain);
        row.append(link);
        return row;
      }),
    );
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
      const returned = new Set(response.data.items.map((item) => item.id));
      if (ids.some((id) => !returned.has(id))) throw Error('Niepełna odpowiedź BookFlip');
      for (const item of response.data.items) {
        if (ids.includes(item.id)) cache.set(item.id, { item, at: Date.now() });
      }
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

  // „N Twoich braków u tego sprzedawcy” on a profile: saved offers of the catalogue, one local GET
  // per visit of the profile; the seller is the profile's own address (the worker reads it).
  async function showGaps(run) {
    const url = location.href;
    try {
      const answer = await chrome.runtime.sendMessage({ type: 'bookflip:seller-gaps' });
      if (run !== epoch || url !== location.href || !answer?.ok) return;
      gapsLine.replaceChildren();
      for (const { text, url: link, hit } of globalThis.bookflipCollection.gaps(
        answer.data,
        true,
      )) {
        const row = document.createElement('div');
        if (link && link.startsWith('https://')) {
          const anchor = document.createElement('a');
          anchor.href = link;
          anchor.target = '_blank';
          anchor.rel = 'noopener noreferrer';
          anchor.textContent = text;
          if (hit) anchor.style.fontWeight = '700';
          row.append(anchor);
        } else row.textContent = text;
        gapsLine.append(row);
      }
      if (answer.data?.bundle) {
        const status = await chrome.runtime.sendMessage({ type: 'bookflip:paired' });
        if (run !== epoch || url !== location.href) return;
        globalThis.bookflipCollection.mountBundle(
          gapsLine,
          answer.data,
          status?.ok && status.paired === true,
          (message) => chrome.runtime.sendMessage(message),
        );
      }
      if (gapsLine.childElementCount && !host.isConnected) document.documentElement.append(host);
    } catch {
      /* BookFlip off: no line */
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
      report.textContent = '';
      gapsLine.replaceChildren();
      if (sel.memberIdFromPath(location.pathname)) showGaps(epoch);
    }
    wardrobe.hidden = !sel.memberIdFromPath(location.pathname);
    for (const [anchor, card] of cards) {
      if (visible.has(anchor) && card.pagePrice == null) {
        card.pagePrice = cardPrice(anchor);
        if (card.pagePrice != null) card.key = '';
      }
      if (!anchor.isConnected || idOf(anchor) !== card.id || !card.badge.isConnected)
        remove(anchor);
    }
    // Search results and wardrobes only. Require an image link to avoid annotating navigation.
    if (!sel.listPath.test(location.pathname)) {
      problemSince = 0;
      layoutWarning = false;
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
      const title = sel.titleFromAlt(anchor.querySelector('img')?.getAttribute('alt'));
      // The price is read when the card scrolls into view (and again until it is there).
      cards.set(anchor, { id, badge, title, anchor, pagePrice: null, key: '' });
      observer.observe(anchor);
    }
    const problem = globalThis.bookflipPage.layoutChanged({
      pathname: location.pathname,
      cards: cards.size,
      itemLinks: new Set([...document.querySelectorAll(selector)].map(idOf).filter(Boolean)).size,
    });
    if (!problem) problemSince = 0;
    else if (!problemSince) problemSince = Date.now();
    // Wait a moment: a list that is still rendering is not a layout change.
    layoutWarning = problem && Date.now() - problemSince >= 3000;
    const showBar = cards.size > 0 || !wardrobe.hidden || layoutWarning;
    if (showBar && !host.isConnected) document.documentElement.append(host);
    if (!showBar) host.remove();
    update();
    schedule();
  }
  // Typing in a filter must not repaint hundreds of cards on every keystroke.
  const refilter = () => {
    clearTimeout(filterTimer);
    filterTimer = setTimeout(() => {
      for (const card of cards.values()) card.key = '';
      update();
    }, 200);
  };
  filter.addEventListener('change', refilter);
  maxPrice.addEventListener('input', refilter);
  minGain.addEventListener('input', refilter);
  const storage = chrome.storage?.local;
  const preferences = 'vintedCardFilters';
  let changed = false;
  for (const input of [filter, maxPrice, minGain]) {
    input.addEventListener('input', () => {
      changed = true;
    });
    input.addEventListener('change', () => {
      changed = true;
      storage
        ?.set({
          [preferences]: { mode: filter.value, maxPrice: maxPrice.value, minGain: minGain.value },
        })
        .catch(() => {});
    });
  }
  storage
    ?.get(preferences)
    .then((values) => {
      const saved = values[preferences];
      if (changed || !saved) return;
      if (['all', 'deal', 'known', 'missing'].includes(saved.mode)) filter.value = saved.mode;
      if (grosze(saved.maxPrice) != null) maxPrice.value = saved.maxPrice;
      if (grosze(saved.minGain) != null) minGain.value = saved.minGain;
      update();
    })
    .catch(() => {});
  wardrobe.addEventListener('click', async () => {
    const run = epoch;
    const url = location.href;
    wardrobe.disabled = true;
    report.textContent = 'Sprawdzam oferty sprzedawcy zapisane w BookFlip…';
    try {
      const answer = await chrome.runtime.sendMessage({ type: 'bookflip:wardrobe' });
      if (run !== epoch || url !== location.href) return;
      if (!answer?.ok) throw Error(answer?.error || 'Brak odpowiedzi BookFlip');
      const { count, offers, bundle, bundlePrice, bundleWorth } = answer.data;
      report.textContent =
        'Wycenione oferty w bazie: ' +
        count +
        ' · Zestaw: ' +
        bundle.length +
        ' · Suma cen: ' +
        money(bundlePrice) +
        ' · Wycena: ' +
        money(bundleWorth);
      const list = document.createElement('ul');
      list.style.cssText = 'max-height:180px;overflow:auto';
      for (const offer of offers) {
        const row = document.createElement('li');
        const link = document.createElement('a');
        const id = /^Vinted:(\d{1,20})$/.exec(offer.offerId)?.[1];
        if (id) link.href = location.origin + '/items/' + id;
        link.textContent = offer.title + ' · ' + money(offer.price) + ' / ' + money(offer.worth);
        if (bundle.includes(offer.offerId)) link.textContent += ' · w zestawie';
        row.append(link);
        list.append(row);
      }
      report.append(list);
    } catch (failure) {
      if (run === epoch) report.textContent = failure.message;
    } finally {
      wardrobe.disabled = false;
    }
  });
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
          (record.type === 'attributes' &&
            (record.target.matches?.(selector) || cards.has(record.target))) ||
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
  // After the extension is reloaded or updated this orphaned script cannot talk to the worker.
  function teardown() {
    clearInterval(poll);
    clearTimeout(timer);
    clearTimeout(scanTimer);
    clearTimeout(filterTimer);
    clearTimeout(paintTimer);
    mutations.disconnect();
    observer.disconnect();
    window.removeEventListener('popstate', scan);
    for (const card of cards.values()) card.badge.remove();
    cards.clear();
    host.remove();
  }
  const poll = setInterval(() => {
    if (!chrome.runtime?.id) return teardown();
    if (problemSince) scan();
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
