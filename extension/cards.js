/* global chrome, document, location, window, IntersectionObserver, MutationObserver */
(() => {
  const selector = 'a[href*="/items/"]';
  const priceSelector =
    '[data-testid$="--price-text"], [data-testid$="--price"], [data-testid="item-price"]';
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
      display: block; padding: 5px 9px; margin-block: 3px; border-radius: 8px;
      font: 600 12px/1.45 system-ui; font-variant-numeric: tabular-nums;
      color: #43504e; background: #edf2f0; overflow-wrap: anywhere; pointer-events: none;
    }
    [data-bookflip-badge="deal"] { color: #073f31; background: linear-gradient(110deg,#8ff1b6,#dcfaaf); }
    [data-bookflip-badge="diamond"] {
      color: #182b64; background: linear-gradient(110deg,#a4ebff,#e6d7ff 72%,#f7f5ff);
    }
    [data-bookflip-badge="diamond"] [data-bookflip-difference] {
      color: #edf7ff; background: #263d83;
    }
    [data-bookflip-badge="weak"] { color: #762f39; background: #ffe3e0; }
    [data-bookflip-difference]:not([hidden]) {
      display: table; margin-top: 4px; padding: 2px 6px; border-radius: 5px;
      background: #103c32; color: #e5ffd3; font-weight: 750;
    }
    @media (prefers-reduced-motion: no-preference) {
      [data-bookflip-frame="deal"] { animation: bookflip-deal-appear 460ms ease-out; }
      @keyframes bookflip-deal-appear {
        from { box-shadow: 0 0 0 4px #96f2bd, 0 4px 18px #00785233; }
      }
    }
  `;
  document.documentElement.append(sheet);
  const cache = new Map();
  const cards = new Map();
  const visible = new Set();
  const pending = new Set();
  const ttl = 120000;
  const labels = {
    deal: 'Dobra okazja',
    fair: 'Słaba okazja · cena zbliżona',
    expensive: 'Słaba okazja · powyżej wyceny',
    stale: 'Brak świeżej ceny',
    expired: 'Odświeżanie wyceny',
    offline: 'BookFlip niedostępny',
    uncertain: 'Niska pewność',
    conflicting: 'Różne ceny na karcie',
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
  const shadow = host.attachShadow({ mode: 'closed' });
  const panelStyles = document.createElement('style');
  panelStyles.textContent = `
    :host {
      position: fixed; left: 16px; bottom: 16px; z-index: 2147483646;
      max-width: calc(100vw - 32px); color: #eaffee; color-scheme: dark;
      font: 13px/1.45 system-ui;
    }
    .panel {
      width: 350px; max-width: 100%; max-height: 55vh; overflow: auto;
      box-sizing: border-box; border-radius: 16px; border: 1px solid #376454;
      background: #112d25; box-shadow: 0 8px 26px #102e2450;
    }
    .panel:not([open]) { width: fit-content; }
    .panel > summary {
      padding: 10px 14px; cursor: pointer; color: #bcffb8; font-weight: 750;
      background: linear-gradient(110deg,#214b39,#112d25);
    }
    .controls { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 8px; padding: 10px; }
    .wide { grid-column: 1 / -1; }
    .status { color: #cae4d7; font-size: 12px; }
    .legend { display: flex; flex-wrap: wrap; gap: 4px 10px; font-size: 11px; }
    .legend span::before { content: '●'; margin-inline-end: 4px; color: var(--swatch); }
    button,input,select {
      min-width: 0; min-height: 36px; box-sizing: border-box; padding: 5px 8px;
      border: 1px solid #55786a; border-radius: 8px; background: #1d3a31; color: inherit; font: inherit;
    }
    button,select,.controls summary { cursor: pointer; }
    :focus-visible { outline: 2px solid #b5ffaf; outline-offset: 2px; }
    input::placeholder { color: #d3e2d9; }
    a { color: #b7ffc4; }
    ol,ul { padding-inline-start: 24px; }
    li + li { margin-top: 6px; }
    .report:empty { display: none; }
  `;
  const panel = document.createElement('details');
  panel.className = 'panel';
  panel.open = true;
  const panelToggle = document.createElement('summary');
  panelToggle.textContent = 'BookFlip';
  const bar = document.createElement('div');
  bar.className = 'controls';
  const status = document.createElement('span');
  status.className = 'status wide';
  const legend = document.createElement('div');
  legend.className = 'legend wide';
  for (const [label, color] of [
    ['Diamentowa', '#a5eaff'],
    ['Dobra', '#96f2bd'],
    ['Słaba', '#ff9399'],
    ['Brak pewnej oceny', '#c5cdd1'],
  ]) {
    const key = document.createElement('span');
    key.textContent = label;
    key.style.setProperty('--swatch', color);
    legend.append(key);
  }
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
  details.className = 'wide';
  const summary = document.createElement('summary');
  summary.textContent = 'Ranking okazji';
  const ranking = document.createElement('ol');
  details.append(summary, ranking);
  const wardrobe = document.createElement('button');
  wardrobe.type = 'button';
  wardrobe.textContent = 'Analizuj szafę';
  const report = document.createElement('div');
  report.className = 'report wide';
  report.setAttribute('aria-live', 'polite');
  bar.append(status, legend, filter, retry, maxPrice, minGain, details, wardrobe, report);
  panel.append(panelToggle, bar);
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
  function cardPrices(anchor) {
    const card = anchor.closest('[data-testid$="-item"]');
    const amounts = new Set();
    if (!card || card.querySelectorAll(selector).length !== 1) return amounts;
    for (const element of card.querySelectorAll(priceSelector)) {
      if (!element.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      const amount = visiblePrice(element.innerText || '');
      if (amount > 0) amounts.add(amount);
    }
    return amounts;
  }
  shadow.append(panelStyles, panel);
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
    card.frame.removeAttribute('data-bookflip-frame');
    card.badge.remove();
    cards.delete(anchor);
  }

  function paint(card) {
    const cached = cache.get(card.id);
    const item = cached?.item;
    const amounts = cardPrices(card.anchor);
    const conflicting = amounts.size > 1;
    const pagePrice = amounts.size === 1 ? [...amounts][0] : null;
    const price = conflicting ? null : (pagePrice ?? item?.price);
    let state = item?.status;
    if (item && Date.now() - cached.at > ttl) state = 'expired';
    else if (item && error) state = 'offline';
    else if (conflicting) state = 'conflicting';
    else if (
      pagePrice != null &&
      item?.estimate > 0 &&
      (state !== 'stale' || item.active === true) &&
      ['deal', 'fair', 'expensive', 'stale'].includes(state)
    ) {
      if (['medium', 'high'].includes(item.confidence)) {
        // Same price thresholds as classifyCard in extension-cards.mjs.
        if (pagePrice <= item.estimate * 0.75 && item.estimate - pagePrice >= 1000) state = 'deal';
        else state = pagePrice > item.estimate ? 'expensive' : 'fair';
      } else {
        state = 'uncertain';
      }
    }
    const difference =
      state === 'deal' && Number.isFinite(item.estimate) && Number.isFinite(price)
        ? item.estimate - price
        : null;
    const diamond = difference != null && difference >= 2000 && difference >= item.estimate / 2;
    let tone = 'neutral';
    if (diamond) tone = 'diamond';
    else if (difference > 0) tone = 'deal';
    else if (state === 'fair' || state === 'expensive') tone = 'weak';
    const highlighted =
      (filter.value !== 'deal' || state === 'deal') &&
      (filter.value !== 'known' || item?.estimate != null) &&
      meetsFilters(price, item?.estimate);
    if (highlighted) card.frame.setAttribute('data-bookflip-frame', tone);
    else card.frame.removeAttribute('data-bookflip-frame');
    let priceLabel = 'Brak ceny oferty';
    if (pagePrice != null) priceLabel = 'Cena na Vinted: ' + money(pagePrice);
    else if (conflicting) priceLabel = state === 'conflicting' ? '' : labels.conflicting;
    else if (item?.price != null) priceLabel = 'Cena zapisana w BookFlip: ' + money(item.price);
    const text = item
      ? (diamond ? '◆ Diamentowa okazja' : labels[state] || 'Brak danych') +
        (priceLabel ? ' · ' + priceLabel : '') +
        (item.estimate != null
          ? ' · wycena BookFlip ' +
            (item.low > 0 && item.high > item.low
              ? money(item.low) + '–' + money(item.high)
              : '~' + money(item.estimate))
          : '') +
        (['low', 'medium', 'high'].includes(item.confidence)
          ? ' · pewność wyceny: ' +
            { low: 'niska', medium: 'średnia', high: 'wysoka' }[item.confidence]
          : '') +
        (item.suggestedTitle ? ' · ' + item.suggestedTitle : '')
      : error
        ? 'BookFlip niedostępny'
        : 'BF: oczekuje';
    if (card.label.textContent !== text) card.label.textContent = text;
    card.difference.hidden = !highlighted || !(difference > 0);
    const differenceText = difference > 0 ? money(difference) + ' poniżej wyceny' : '';
    if (card.difference.textContent !== differenceText)
      card.difference.textContent = differenceText;
    card.badge.setAttribute('data-bookflip-badge', highlighted ? tone : 'neutral');
    card.badge.title =
      state === 'suggestion' || state === 'ambiguous'
        ? 'Sugestia katalogowa, niepotwierdzone wydanie. Otwórz ofertę, aby sprawdzić.'
        : conflicting
          ? 'Na karcie widnieje kilka cen. Sprawdź cenę w ofercie.'
          : 'Ostatnia obserwacja BookFlip: ' +
            (item?.lastSeenAt ?? 'brak') +
            '. Porównaj z ceną na Vinted przed zakupem.';
    return difference > 0 && meetsFilters(price, item.estimate) ? { card, gain: difference } : null;
  }

  function update() {
    const ids = new Set([...cards.values()].map((card) => card.id));
    let known = 0;
    for (const id of ids) {
      const item = cache.get(id)?.item;
      if (item?.estimate != null) known++;
    }
    const deals = [...cards.values()]
      .map(paint)
      .filter(Boolean)
      .sort((a, b) => b.gain - a.gain);
    status.textContent = error || known + '/' + ids.size + ' wycen · ' + deals.length + ' okazji';
    const rows = deals.slice(0, 10);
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
      if (run !== epoch || page !== location.pathname + location.search) return;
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

  function scan() {
    const nextPage = location.pathname + location.search;
    if (page !== nextPage) {
      page = nextPage;
      epoch++;
      for (const anchor of cards.keys()) remove(anchor);
      error = '';
      pausedUntil = 0;
      report.textContent = '';
    }
    wardrobe.hidden = !/^\/member\/\d/.test(location.pathname);
    for (const [anchor, card] of cards) {
      if (!anchor.isConnected || idOf(anchor) !== card.id || !card.badge.isConnected)
        remove(anchor);
    }
    // Search results and wardrobes only. Require an image link to avoid annotating navigation.
    if (
      location.pathname !== '/' &&
      !/^\/(?:catalog|member|favorites)(?:\/|$)/.test(location.pathname)
    ) {
      host.remove();
      return;
    }
    const seen = new Set();
    for (const anchor of document.querySelectorAll(selector)) {
      const id = idOf(anchor);
      const container = anchor.closest('[data-testid$="-item"]');
      const frame = container?.querySelectorAll(selector).length === 1 ? container : anchor;
      const image = frame.querySelector('img');
      if (!id || !image || seen.has(id)) continue;
      seen.add(id);
      if (cards.has(anchor)) continue;
      const badge = document.createElement('span');
      const label = document.createElement('span');
      const difference = document.createElement('span');
      difference.setAttribute('data-bookflip-difference', '');
      badge.append(label, difference);
      // Adjacent to the link, never nested in a clickable Vinted control.
      anchor.after(badge);
      const alt = image.getAttribute('alt')?.trim() || '';
      const title =
        alt.length >= 4 &&
        alt.length <= 120 &&
        !/^(?:zdjęcie|image|photo|item|produkt)\b/i.test(alt)
          ? alt
          : '';
      cards.set(anchor, { id, badge, label, difference, title, anchor, frame });
      observer.observe(anchor);
      paint(cards.get(anchor));
    }
    const showBar = cards.size > 0 || !wardrobe.hidden;
    if (showBar && !host.isConnected) document.documentElement.append(host);
    if (!showBar) host.remove();
    update();
    schedule();
  }
  filter.addEventListener('change', update);
  maxPrice.addEventListener('input', update);
  minGain.addEventListener('input', update);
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
      if (['all', 'deal', 'known'].includes(saved.mode)) filter.value = saved.mode;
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
          record.attributeName === 'href' ||
          (record.type === 'attributes' &&
            record.target.closest('[data-testid$="-item"]') &&
            record.target.querySelector(priceSelector)) ||
          (record.target.nodeType === 1 ? record.target : record.target.parentElement)?.closest(
            priceSelector,
          ) ||
          [...record.addedNodes, ...record.removedNodes].some(
            (n) =>
              n.nodeType === 1 &&
              (n.matches?.(priceSelector + ', ' + selector) ||
                n.querySelector?.(priceSelector + ', ' + selector)),
          ),
      )
    )
      return;
    clearTimeout(scanTimer);
    scanTimer = setTimeout(scan, 250);
  });
  mutations.observe(document.documentElement, {
    childList: true,
    characterData: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['href', 'hidden', 'class', 'style'],
  });
  window.addEventListener('popstate', scan);
  setInterval(() => {
    if (page !== location.pathname + location.search) scan();
    if (error && Date.now() >= pausedUntil) {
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
