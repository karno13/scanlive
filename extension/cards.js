/* global chrome, document, location, window, IntersectionObserver, MutationObserver */
(() => {
  const sel = globalThis.bookflipSelectors;
  const selector = sel.itemLink;
  const cache = new Map();
  const cards = new Map();
  const visible = new Set();
  const pending = new Set();
  const ttl = 120000;
  // Frames around whole offer cards and the badge colours, as one page stylesheet (attribute rules).
  const sheet = document.createElement('style');
  sheet.textContent = `
    [data-bookflip-frame] {
      border-radius: 12px;
      outline: 2px solid var(--bookflip-edge);
      outline-offset: -2px;
    }
    [data-bookflip-frame="deal"] {
      --bookflip-edge: #00ac78;
      box-shadow: 0 0 0 2px #96f2bd, 0 5px 16px #00785224;
    }
    [data-bookflip-frame="diamond"] {
      --bookflip-edge: #2681d9;
      box-shadow: 0 0 0 2px #a5eaff, 0 0 0 4px #dcd0ff, 0 5px 16px #4167db38;
    }
    [data-bookflip-frame="weak"] { --bookflip-edge: #dc505b; }
    [data-bookflip-frame="neutral"] { --bookflip-edge: #9aa5ae; }
    [data-bookflip-badge] {
      display: block; padding: 4px 6px; border-radius: 6px; margin-block: 3px;
      font: 11px/1.4 system-ui; font-variant-numeric: tabular-nums;
      color: #173335; background: #f0f3f3; overflow-wrap: anywhere; pointer-events: none;
    }
    [data-bookflip-badge="deal"] { color: #073f31; background: linear-gradient(110deg,#8ff1b6,#dcfaaf); }
    [data-bookflip-badge="diamond"] {
      color: #182b64; background: linear-gradient(110deg,#a4ebff,#e6d7ff 72%,#f7f5ff);
    }
    [data-bookflip-badge="diamond"] [data-bookflip-difference] { color: #edf7ff; background: #263d83; }
    [data-bookflip-badge="weak"] { color: #762f39; background: #ffe3e0; }
    [data-bookflip-difference] {
      display: table; margin-top: 4px; padding: 2px 6px; border-radius: 5px;
      background: #103c32; color: #e5ffd3; font-weight: 700;
    }
    [data-bookflip-difference][hidden] { display: none; }
    @media (prefers-reduced-motion: no-preference) {
      [data-bookflip-frame="deal"], [data-bookflip-frame="diamond"] {
        animation: bookflip-deal-appear 460ms ease-out;
      }
      @keyframes bookflip-deal-appear { from { box-shadow: 0 0 0 4px #96f2bd, 0 4px 18px #00785233; } }
    }
  `;
  const {
    money,
    evaluate: evaluateCard,
    view,
    rankRow: rankCard,
    jumpTarget,
    nextJump,
    commandFrom,
  } = globalThis.bookflipCardState;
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
  const legend = document.createElement('span');
  legend.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px 10px;font-size:11px';
  for (const [label, color] of [
    ['Diamentowa', '#2681d9'],
    ['Dobra', '#00ac78'],
    ['Słaba', '#dc505b'],
    ['Brak pewnej oceny', '#9aa5ae'],
  ]) {
    const key = document.createElement('span');
    key.textContent = '● ' + label;
    key.style.color = color;
    legend.append(key);
  }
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
  // Answer of the shortcut „następny brak” (Alt+Shift+N).
  const jump = document.createElement('span');
  jump.setAttribute('aria-live', 'polite');
  bar.append(
    status,
    jump,
    legend,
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
    const prices = new Set(
      [...card.querySelectorAll(sel.cardPrice)]
        .filter((element) => element.getClientRects().length)
        .map((element) => visiblePrice(element.innerText || ''))
        .filter((price) => price != null),
    );
    return prices.size === 1 ? prices.values().next().value : null;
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
    card.frame.removeAttribute('data-bookflip-frame');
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
    if (card.label.textContent !== shown.text) card.label.textContent = shown.text;
    card.difference.textContent = shown.differenceText;
    card.difference.hidden = !shown.differenceText;
    card.badge.setAttribute('data-bookflip-badge', shown.tone);
    card.badge.style.background = shown.background;
    card.badge.style.fontWeight = shown.bold ? '700' : '400';
    card.badge.style.outline = shown.outline;
    if (shown.frame) card.frame.setAttribute('data-bookflip-frame', shown.frame);
    else card.frame.removeAttribute('data-bookflip-frame');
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
    }
    for (const card of cards.values()) if (evaluate(card).state === 'deal') deals++;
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
      jump.textContent = '';
      lastJump = null;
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
    // Search results, wardrobes and the home page feed. Require an image link to avoid annotating
    // navigation.
    if (!sel.cardPage(location.pathname)) {
      problemSince = 0;
      layoutWarning = false;
      host.remove();
      return;
    }
    const seen = new Set();
    for (const anchor of document.querySelectorAll(selector)) {
      const id = idOf(anchor);
      if (!id || seen.has(id)) continue;
      const image = sel.imageForLink(anchor);
      if (!image) continue;
      seen.add(id);
      if (cards.has(anchor)) continue;
      const badge = document.createElement('span');
      const label = document.createElement('span');
      const difference = document.createElement('span');
      difference.setAttribute('data-bookflip-difference', '');
      difference.hidden = true;
      badge.append(label, difference);
      badge.setAttribute('data-bookflip-badge', 'neutral');
      // The frame goes around the whole card when it holds only this offer, else around the link.
      const container = anchor.closest(sel.card);
      const frame = container?.querySelectorAll(selector).length === 1 ? container : anchor;
      // Adjacent to the link, never nested in a clickable Vinted control.
      (container ?? anchor).after(badge);
      const title = sel.titleFromAlt(image.getAttribute('alt'));
      // The price is read when the card scrolls into view (and again until it is there).
      cards.set(anchor, {
        id,
        badge,
        label,
        difference,
        frame,
        title,
        anchor,
        pagePrice: null,
        key: '',
      });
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
    if (cards.size && !sheet.isConnected) document.documentElement.append(sheet);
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
  // Keyboard shortcuts (manifest „commands”, relayed by the worker). Alt+Shift+B folds the bar to its
  // status line; Alt+Shift+N scrolls to the next checked card that is a missing volume or in the
  // owner's price. Only scrolling: no request is made for it.
  let collapsed = false;
  let lastJump = null;
  function applyCollapse() {
    for (const child of bar.children)
      if (child !== status && child !== jump) child.style.display = collapsed ? 'none' : '';
    status.title = collapsed ? 'Pasek zwinięty — Alt+Shift+B rozwija' : '';
  }
  function jumpNext() {
    const height = window.innerHeight || 0;
    const entries = [...cards.values()].filter((card) => card.anchor.isConnected);
    const rows = entries.map((card) => {
      const box = card.anchor.getBoundingClientRect();
      const entry = evaluate(card);
      return {
        top: box.top,
        left: box.left,
        known: Boolean(entry.cached),
        wanted: jumpTarget(entry),
      };
    });
    // The last stop counts only while it is still on screen; after a manual scroll, start at the top.
    let after = null;
    if (lastJump?.isConnected) {
      const box = lastJump.getBoundingClientRect();
      if (box.bottom > 0 && box.top < height) after = { top: box.top, left: box.left };
    }
    const found = nextJump(rows, after);
    if (found.index < 0) {
      jump.textContent =
        found.reason === 'unchecked'
          ? 'Kolejne karty czekają na sprawdzenie. Przewiń listę i spróbuj ponownie.'
          : 'Na tej liście nie ma braków ani ofert w Twojej cenie.';
      return;
    }
    const card = entries[found.index];
    // The previous stop loses its marker (a repaint), the new one keeps it until its badge changes.
    const previous = lastJump && cards.get(lastJump);
    if (previous) {
      previous.key = '';
      paint(evaluate(previous));
    }
    lastJump = card.anchor;
    card.anchor.scrollIntoView({ block: 'center', behavior: 'smooth' });
    card.badge.style.outline = '3px solid #b26b00';
    const total = rows.filter((row) => row.known && row.wanted).length;
    const tail = total % 10 >= 2 && total % 10 <= 4 && (total % 100 < 12 || total % 100 > 14);
    jump.textContent =
      (found.wrapped ? 'Od początku listy · ' : '') +
      (card.title || 'Oferta') +
      ' · ' +
      total +
      ' ' +
      (total === 1 ? 'brak' : tail ? 'braki' : 'braków') +
      ' wśród sprawdzonych';
  }
  function onCommand(message, sender) {
    const command = commandFrom(message, sender, chrome.runtime.id);
    if (!command || !host.isConnected) return;
    if (command === 'toggle-panel') {
      collapsed = !collapsed;
      applyCollapse();
    } else jumpNext();
  }
  chrome.runtime.onMessage?.addListener(onCommand);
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
    try {
      chrome.runtime?.onMessage?.removeListener(onCommand);
    } catch {
      // The extension context is gone; nothing to detach from.
    }
    for (const card of cards.values()) {
      card.frame.removeAttribute('data-bookflip-frame');
      card.badge.remove();
    }
    cards.clear();
    host.remove();
    sheet.remove();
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
