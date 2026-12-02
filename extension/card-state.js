// Pure card logic of the list view (state, badge text, colours, ranking), no DOM and no chrome API,
// so a test can run it. Prices are grosze. cards.js only reads the page and draws what this returns.
(() => {
  const labels = {
    deal: 'Okazja',
    fair: 'Cena zbliżona',
    expensive: 'Powyżej wyceny',
    stale: 'Sprzedana wg bazy',
    check: 'Sprawdź cenę na stronie',
    uncertain: 'Niska pewność',
    unknown: 'Brak wyceny',
    missing: 'Poza bazą',
    suggestion: 'Sugestia wydania',
    ambiguous: 'Kilka wydań',
    bundle: 'Możliwy zestaw',
  };
  const money = (n) => (Number.isFinite(n) ? (n / 100).toFixed(2).replace('.', ',') + ' zł' : '—');

  // The server's rule, applied to the price visible on Vinted (grosze).
  function judge(price, estimate) {
    if (price <= estimate * 0.75 && estimate - price >= 1000) return 'deal';
    if (price > estimate) return 'expensive';
    return 'fair';
  }

  // State of one card from cached data and its visible page price. No age criterion (owner,
  // 2026-12-01): stored prices are old, so the price visible on Vinted — the current one — is judged
  // against the valuation instead. A card visible on Vinted is on sale even if the database last saw
  // it sold. Without a visible price nothing is called a deal. Options are kept for callers.
  function evaluate(card, cached, options = {}) {
    const item = cached?.item;
    const pagePrice = card.pagePrice ?? null;
    let state = item?.status;
    if (['deal', 'fair', 'expensive', 'stale'].includes(state) && item.estimate > 0) {
      if (pagePrice != null) state = judge(pagePrice, item.estimate);
      else if (state === 'deal') state = 'check';
    }
    return { card, cached, item, pagePrice, state };
  }

  // Only a visible price counts for „w Twojej cenie” (a stored one may be old).
  function wanted(item, pagePrice) {
    return globalThis.bookflipCollection.inPrice(item, pagePrice);
  }

  // Everything the card paints. `filter`: { mode, active, meets } — `meets` is the price filter.
  function view({ item, pagePrice, state }, filter = { mode: 'all', active: false, meets: true }) {
    const collection = globalThis.bookflipCollection;
    const mine = wanted(item, pagePrice);
    const collectionBadge = collection.badge(item?.collection);
    // The seller's offers in the catalogue cover every missing volume of this collection.
    const finishes = collection.finishes(item);
    const text = item
      ? 'BF: ' +
        (mine ? '★ W Twojej cenie (do ' + money(item.collectionMax) + ') · ' : '') +
        (labels[state] || 'Brak danych') +
        (item.estimate != null ? ' · ~' + money(item.estimate) : '') +
        (item.suggestedTitle ? ' · ' + item.suggestedTitle : '') +
        (collectionBadge ? ' · ' + collectionBadge : '') +
        (finishes ? ' · kończy «' + finishes + '»' : '') +
        (pagePrice != null
          ? ' · Vinted ' + money(pagePrice)
          : item.price != null
            ? ' · baza ' + money(item.price)
            : '')
      : 'BF: oczekuje';
    const picked =
      filter.mode === 'all' ||
      (filter.mode === 'deal'
        ? state === 'deal'
        : filter.mode === 'missing'
          ? item?.collection === 'missing'
          : item?.estimate != null);
    const outline = filter.active && picked && filter.meets ? '3px solid #008b70' : 'none';
    const background = mine
      ? '#ffe9a8'
      : item?.collection === 'missing'
        ? '#fff6d6'
        : state === 'deal'
          ? '#d9f5e5'
          : state === 'expensive'
            ? '#ffe5df'
            : '#f0f3f3';
    const key = [text, state, outline, background, item?.lastSeenAt ?? ''].join('|');
    const title =
      state === 'suggestion' || state === 'ambiguous'
        ? 'Sugestia katalogowa, niepotwierdzone wydanie. Otwórz ofertę, aby sprawdzić.'
        : 'Cena z lokalnej bazy, nie cena bieżąca. Ostatnia obserwacja: ' +
          (item?.lastSeenAt ?? 'brak') +
          '. Porównaj z ceną na Vinted przed zakupem.' +
          (finishes
            ? ' „Kończy”: ten sprzedawca ma w bazie wszystkie Twoje brakujące tomy tej kolekcji.'
            : '');
    return { text, outline, background, bold: mine, key, title };
  }

  // A row of „Ranking okazji”: only a deal that passes the price filters.
  function rankRow({ card, item, pagePrice, state }, meets) {
    // A card the database does not know has no item: the state check comes before any read of it.
    if (state !== 'deal' || !item) return null;
    const price = pagePrice ?? item.price;
    return meets(price, item.estimate) ? { card, gain: item.estimate - price } : null;
  }

  // A card the shortcut „następny brak” stops at: a missing volume or an offer in the owner's price.
  function jumpTarget({ item, pagePrice }) {
    return item?.collection === 'missing' || wanted(item, pagePrice);
  }

  /**
   * The card the shortcut scrolls to. `rows`: [{ top, left, wanted, known }] in viewport pixels;
   * `after`: { top, left } of the card the last jump stopped at (null = the top of the viewport).
   * Cards on one line (top within 2 px) are read left to right. Returns { index, wrapped } or
   * { index: -1, reason }: 'unchecked' when cards further down are not checked yet (BookFlip asks
   * only for cards near the viewport, so there may be a gap among them), 'none' when there is none.
   */
  function nextJump(rows, after = null) {
    const line = (row) => Math.round(row.top / 3);
    const order = (a, b) => line(a) - line(b) || a.left - b.left;
    const sorted = rows
      .map((row, index) => ({ ...row, index }))
      .sort((a, b) => order(a, b) || a.index - b.index);
    const start = after ?? { top: 4, left: -Infinity };
    const ahead = sorted.filter((row) => (after ? order(row, start) > 0 : row.top >= start.top));
    const next = ahead.find((row) => !row.known || row.wanted);
    if (next)
      return next.known
        ? { index: next.index, wrapped: false }
        : { index: -1, reason: 'unchecked' };
    const first = sorted.find((row) => row.known && row.wanted);
    return first ? { index: first.index, wrapped: true } : { index: -1, reason: 'none' };
  }

  // A keyboard shortcut relayed by the worker (manifest „commands”): only this extension's worker
  // may send it (no tab in the sender), and only the two known names pass.
  const COMMANDS = ['toggle-panel', 'next-wanted'];
  function commandFrom(message, sender, runtimeId) {
    if (!sender || sender.id !== runtimeId || sender.tab) return null;
    if (message?.type !== 'bookflip:command') return null;
    return COMMANDS.includes(message.command) ? message.command : null;
  }

  globalThis.bookflipCardState = {
    labels,
    money,
    evaluate,
    wanted,
    view,
    rankRow,
    jumpTarget,
    nextJump,
    commandFrom,
    COMMANDS,
  };
})();
