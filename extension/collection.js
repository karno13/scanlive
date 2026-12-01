(() => {
  const CONDITIONS = {
    new: 'nowy',
    very_good: 'bardzo dobry',
    good: 'dobry',
    satisfactory: 'zadowalający',
    poor: 'słaby',
  };
  const condition = (value) => CONDITIONS[value] ?? 'stan nieznany';
  const money = (value) =>
    new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN' }).format(value / 100);

  // Lines of the „Kolekcja” block of the panel, from the answer of /api/extension/collection.
  // `pagePrice` is the price visible on the open listing in grosze (or null). A title-only match is a
  // suggestion and every line says so. Text only: the caller puts it in with textContent.
  function lines(data, pagePrice = null) {
    if (data?.status !== 'ok' || !Array.isArray(data.volumes)) return [];
    const prefix = data.suggestion ? 'Sugestia po tytule (niepotwierdzona): ' : '';
    const out = [];
    for (const volume of data.volumes) {
      const where = 'tom ' + volume.number + ' z «' + volume.collection + '»';
      if (data.foreign) {
        out.push({
          tone: 'skipped',
          text: prefix + 'Inne wydanie (język: ' + data.foreign + ') — ' + where + '.',
        });
        continue;
      }
      if (volume.state === 'missing') {
        let text = prefix + 'Brakuje Ci: ' + where + '.';
        if (volume.maxPrice != null) {
          text += ' Kupuję do ' + money(volume.maxPrice);
          if (!data.suggestion && pagePrice != null)
            text +=
              pagePrice <= volume.maxPrice
                ? ' — cena oferty (bez dostawy) mieści się w limicie.'
                : ' — cena oferty (bez dostawy) jest powyżej limitu.';
          else text += '.';
        }
        out.push({ tone: 'missing', text });
      } else if (volume.state === 'owned') {
        const copies = volume.ownedCopies > 1 ? ' ×' + volume.ownedCopies : '';
        out.push({
          tone: 'owned',
          text:
            prefix +
            'Masz już ten tom (' +
            where +
            '; egzemplarz: ' +
            condition(volume.ownCondition) +
            copies +
            ').',
        });
        if (volume.better)
          out.push({
            tone: 'better',
            text:
              'Lepszy egzemplarz niż Twój? Stan oferty: ' +
              condition(data.offerCondition) +
              ', Twój: ' +
              condition(volume.ownCondition) +
              '.',
          });
        else if (volume.wish && !data.suggestion)
          out.push({
            tone: 'better',
            text: 'Szukasz lepszego egzemplarza (co najmniej: ' + condition(volume.wish) + ').',
          });
      } else if (volume.state === 'ordered') {
        out.push({ tone: 'owned', text: prefix + 'Ten tom jest już w drodze: ' + where + '.' });
      } else {
        out.push({ tone: 'skipped', text: prefix + 'Pomijasz ten tom: ' + where + '.' });
      }
    }
    if (data.more > 0)
      out.push({ tone: 'skipped', text: 'Jeszcze ' + data.more + ' tomów w innych kolekcjach.' });
    return out;
  }

  // Short badge text for a list card; only a certain match carries a collection state.
  function badge(state) {
    return (
      {
        missing: 'brakuje w kolekcji',
        owned: 'masz',
        ordered: 'w drodze',
        partial: 'masz część tomów',
      }[state] ?? null
    );
  }

  // A list card is „w Twojej cenie” when its book is certainly a missing volume with a „Kupuję do”
  // limit and the visible price (or the stored one) is at or under it. Prices in grosze.
  function inPrice(item, price) {
    return (
      item?.collection === 'missing' &&
      Number.isFinite(item.collectionMax) &&
      Number.isFinite(price) &&
      price > 0 &&
      price <= item.collectionMax
    );
  }

  // „Taniej u…” and the 4-week spread from /api/extension/edition-market. `pagePrice` (grosze) is the
  // price visible on the listing, else the stored one. Returns { text, url? } rows; the caller sets
  // the text with textContent and the link only for an https address. Nothing without a certain edition.
  function age(hours) {
    if (hours == null) return 'czas obserwacji nieznany';
    if (hours < 1) return 'widziana przed chwilą';
    if (hours < 48) return 'widziana ' + hours + ' godz. temu';
    return 'widziana ' + Math.round(hours / 24) + ' dni temu';
  }
  function market(data, pagePrice = null) {
    if (data?.status !== 'ok') return [];
    const out = [];
    const reference = pagePrice ?? data.storedPrice ?? null;
    const cheapest = Array.isArray(data.cheapest) ? data.cheapest : [];
    if (reference != null && cheapest.length) {
      const cheaper = cheapest.filter((offer) => offer.price < reference);
      if (cheaper.length) {
        out.push({ text: 'Taniej u… (zapisane ceny, sprawdź aktualne):' });
        for (const offer of cheaper)
          out.push({
            text: money(offer.price) + ' · ' + offer.source + ' · ' + age(offer.ageHours),
            url: offer.url,
          });
      } else out.push({ text: 'Najtańsza znana oferta tego wydania.' });
    }
    const spread = data.spread;
    if (spread?.count)
      out.push({
        text:
          '4 tyg.: ' +
          spread.count +
          ' ' +
          (spread.count === 1 ? 'oferta' : spread.count < 5 ? 'oferty' : 'ofert') +
          ', ' +
          money(spread.min) +
          '–' +
          money(spread.max) +
          ', mediana ' +
          money(spread.median),
      });
    return out;
  }

  // Quick actions of the panel (the only writes of the extension). Offered only for a CERTAIN match
  // (the offer's match or an ISBN; never a title suggestion, never a non-Polish edition) and only when
  // a volume is missing. Without a pairing token one hint replaces the buttons. The server checks all
  // of this again; this only decides what to show. `pagePrice` is the visible price in grosze.
  const PAIR_HINT = 'Sparuj wtyczkę: npm run extension-token, wklej w opcjach';
  function actions(data, pagePrice, paired) {
    if (data?.status !== 'ok' || data.suggestion || data.foreign || !Array.isArray(data.volumes))
      return [];
    const missing = data.volumes.filter((volume) => volume.state === 'missing');
    if (!missing.length) return [];
    if (!paired) return [{ hint: PAIR_HINT }];
    const out = [];
    if (
      Number.isInteger(pagePrice) &&
      pagePrice > 0 &&
      pagePrice <= 999999 &&
      missing.some((volume) => volume.maxPrice == null)
    )
      out.push({
        action: 'limit',
        price: pagePrice,
        label: 'Ustaw Kupuję do ' + money(pagePrice),
        done: 'Zapisano „Kupuję do” ' + money(pagePrice) + '.',
      });
    out.push({
      action: 'ordered',
      label: 'Kupione — w drodze',
      done: 'Zapisano: tom w drodze.',
    });
    return out;
  }
  // The text after an answer of the action route: what changed, or that nothing was left to change.
  function actionResult(answer) {
    if (!answer || (answer.status !== 'done' && answer.status !== 'nothing'))
      return 'Nie zapisano.';
    return answer.status === 'done'
      ? 'Zapisano (' + answer.changed + ').'
      : 'Nic do zmiany — już zapisane.';
  }

  globalThis.bookflipCollection = { lines, badge, inPrice, market, actions, actionResult };
})();
