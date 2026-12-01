// Pure card logic of the list view (state, badge text, colours, ranking), no DOM and no chrome API,
// so a test can run it. Prices are grosze. cards.js only reads the page and draws what this returns.
(() => {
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

  // State of one card from cached data and its visible page price. A deal needs a fresh
  // observation, no error, and a visible price equal to the stored one; without a visible price
  // nothing can be called a deal.
  function evaluate(card, cached, { error = '', now = Date.now(), ttl = 120000 } = {}) {
    const item = cached?.item;
    const pagePrice = card.pagePrice ?? null;
    const state =
      item?.status === 'deal' &&
      (now - cached.at > ttl || error || pagePrice == null || pagePrice !== item.price)
        ? 'stale'
        : item?.status;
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
    return state === 'deal' && meets(pagePrice ?? item.price, item.estimate)
      ? { card, gain: item.estimate - item.price }
      : null;
  }

  globalThis.bookflipCardState = { labels, money, evaluate, wanted, view, rankRow };
})();
