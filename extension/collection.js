/* global document */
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

  // „kończy «X»” on a card: the collections the card's seller can finish (names from the server).
  function finishes(item) {
    const names = Array.isArray(item?.finishes)
      ? item.finishes.filter((name) => typeof name === 'string' && name).slice(0, 2)
      : [];
    return names.length ? names.join('», «') : '';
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

  // „Ten sprzedawca ma jeszcze N Twoich braków” from /api/extension/seller-gaps (saved offers of the
  // catalogue, certain matches only). Rows { text, url?, hit? }; the caller sets text with textContent
  // and the link only for an https address. `profile`: the wording of the seller's profile page.
  function gapNoun(n) {
    return n === 1
      ? 'Twój brak'
      : n % 10 >= 2 && n % 10 <= 4 && (n < 12 || n > 14)
        ? 'Twoje braki'
        : 'Twoich braków';
  }
  function volumesNoun(n) {
    return n === 1 ? 'tom' : n % 10 >= 2 && n % 10 <= 4 && (n < 12 || n > 14) ? 'tomy' : 'tomów';
  }
  // „Kupując N tomów u tego sprzedawcy kończysz «X»”: the seller's gaps are every missing volume of a collection.
  // `open` volumes are the open listing's own: „ten i jeszcze N”.
  function completes(list) {
    return (Array.isArray(list) ? list : []).map((item) => {
      const others = item.count - (item.open > 0 ? item.open : 0);
      if (item.open > 0)
        return others > 0
          ? 'Kupując ten i jeszcze ' +
              others +
              ' ' +
              volumesNoun(others) +
              ' u tego sprzedawcy kończysz «' +
              item.collection +
              '»'
          : 'Kupując ten tom kończysz «' + item.collection + '»';
      return (
        'Kupując ' +
        item.count +
        ' ' +
        volumesNoun(item.count) +
        ' u tego sprzedawcy kończysz «' +
        item.collection +
        '»'
      );
    });
  }
  // A lot (one book filling several volumes) is named as one set.
  function gapName(item) {
    const list = Array.isArray(item.volumes) ? item.volumes : [];
    if (list.length < 2) return item.volumeTitle + ' · tom ' + item.number + ', ' + item.collection;
    const names = [...new Set(list.map((volume) => volume.collection))];
    return names.length === 1
      ? 'zestaw: tomy ' + list.map((volume) => volume.number).join(', ') + ' z «' + names[0] + '»'
      : 'zestaw: ' +
          list
            .map((volume) => 'tom ' + volume.number + ' z «' + volume.collection + '»')
            .join(', ');
  }
  function gaps(data, profile = false) {
    if (data?.status !== 'ok' || !(data.count > 0)) return [];
    const noun = data.count + ' ' + gapNoun(data.count);
    let head = profile ? noun + ' u tego sprzedawcy' : 'Ten sprzedawca ma jeszcze ' + noun;
    head += ' (razem ' + money(data.totalPrice) + ', zapisane ceny, sprawdź aktualne)';
    if (data.inPrice > 0) head += ' · w Twojej cenie: ' + data.inPrice;
    if (data.sellerBy === 'page') head += ' (sprzedawca wg strony)';
    const out = [{ text: head }];
    for (const text of completes(data.completes)) out.push({ text, done: true });
    for (const item of Array.isArray(data.items) ? data.items : [])
      out.push({
        text:
          gapName(item) +
          ' · ' +
          money(item.price) +
          (item.inPrice ? ' · w Twojej cenie (do ' + money(item.maxPrice) + ')' : ''),
        url: item.url,
        hit: Boolean(item.inPrice),
      });
    if (data.more > 0) out.push({ text: 'i jeszcze ' + data.more + ' w katalogu' });
    return out;
  }

  // Popup section „Dokup do mety”: one seller offers every missing volume (1–2) of a collection.
  function finishRows(data) {
    if (data?.status !== 'ok' || !Array.isArray(data.finish)) return [];
    return data.finish
      .filter((entry) => /^\d{1,20}$/.test(String(entry.sellerId)) && entry.count >= 1)
      .map((entry) => ({
        text:
          'Brakuje ' +
          entry.count +
          ' ' +
          volumesNoun(entry.count) +
          ' do końca «' +
          entry.collection +
          '» · razem ' +
          money(entry.totalPrice),
        sub: 'Wszystkie ma jeden sprzedawca (zapisane ceny, sprawdź aktualne).',
        url: 'https://www.vinted.pl/member/' + entry.sellerId,
      }));
  }

  // Popup section: sellers with at least two of the owner's missing volumes on offer. Rows
  // { text, sub, url }; the profile link is a plain address the owner clicks.
  function gapSellers(data) {
    if (data?.status !== 'ok' || !Array.isArray(data.sellers)) return [];
    return data.sellers
      .filter((seller) => /^\d{1,20}$/.test(String(seller.sellerId)))
      .map((seller) => ({
        text:
          seller.count +
          ' ' +
          gapNoun(seller.count) +
          ' · razem ' +
          money(seller.totalPrice) +
          (seller.inPrice > 0 ? ' · w Twojej cenie: ' + seller.inPrice : ''),
        sub: [...completes(seller.completes), (seller.volumes || []).join('; ')]
          .filter(Boolean)
          .join(' · '),
        url: 'https://www.vinted.pl/member/' + seller.sellerId,
      }));
  }

  // Quick actions of the panel (the only writes of the extension). Offered only for a CERTAIN match
  // (the offer's match or an ISBN; never a title suggestion, never a non-Polish edition) and only when
  // a volume is missing. Without a pairing token one hint replaces the buttons. The server checks all
  // of this again; this only decides what to show. `pagePrice` is the visible price in grosze.
  const PAIR_HINT = 'Sparuj wtyczkę: npm run extension-token, wklej w opcjach';
  // A book that is no volume yet but fits a collection the owner keeps (the server's own list).
  function adoptActions(data, paired) {
    const fits = Array.isArray(data?.fits) ? data.fits.slice(0, 3) : [];
    if (data?.status !== 'none' || !fits.length) return [];
    if (!paired) return [{ hint: PAIR_HINT }];
    // The number of the volume is only in the server's confirmation; several candidates are proposals.
    return fits.map((fit) => ({
      action: 'adopt',
      collectionId: fit.collectionId,
      label:
        'Dodaj do «' +
        fit.collection +
        '»' +
        (fits.length > 1 ? ' (propozycja wg serii/etykiety)' : ''),
    }));
  }
  function actions(data, pagePrice, paired, market = null) {
    if (data?.status === 'none') return adoptActions(data, paired);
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
      !(data.works > 1) &&
      new Set(missing.map((volume) => volume.collection)).size === missing.length &&
      missing.some((volume) => volume.maxPrice == null)
    )
      out.push({
        action: 'limit',
        price: pagePrice,
        label: 'Ustaw Kupuję do ' + money(pagePrice),
        done: 'Zapisano „Kupuję do” ' + money(pagePrice) + '.',
      });
    const proposal = market?.status === 'ok' ? market.limitProposal : null;
    if (
      Number.isInteger(proposal) &&
      proposal > 0 &&
      proposal !== pagePrice &&
      !(data.works > 1) &&
      new Set(missing.map((volume) => volume.collection)).size === missing.length &&
      missing.some((volume) => volume.maxPrice == null)
    )
      out.push({
        action: 'limit',
        basis: 'median',
        label: 'Ustaw Kupuję do ' + money(proposal) + ' (mediana 4 tyg.)',
        done: 'Zapisano „Kupuję do” ' + money(proposal) + '.',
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
    if (answer.status !== 'done') return 'Nic do zmiany — już zapisane.';
    const names = (Array.isArray(answer.volumes) ? answer.volumes : [])
      .map((volume) => 'tom ' + volume.number + ' z «' + volume.collection + '»')
      .join(', ');
    // „Kupuję do”: the amount the server really saved, not the one on the button.
    if (answer.action === 'limit' && Number.isInteger(answer.price))
      return (
        'Zapisano „Kupuję do” ' + money(answer.price) + ': ' + (names || answer.changed + ' tom.')
      );
    return 'Zapisano: ' + (names || answer.changed + ' tom.');
  }

  // „Kupione — w drodze: cała paczka”: the offer the server named in seller-gaps (at least two offers).
  // Two clicks: the first only asks, the second sends one request; the text says how many volumes.
  const REASONS = {
    UNKNOWN_OFFER: 'oferta nieznana',
    OTHER_SELLER: 'inny sprzedawca',
    NOT_ACTIVE: 'oferta nieaktywna',
    NOT_CERTAIN: 'dopasowanie niepewne',
    ALREADY: 'tom już masz lub jest w drodze',
    DUPLICATE_VOLUME: 'ten sam tom w paczce',
    TOO_MANY: 'za dużo tomów naraz',
  };
  function bundle(data) {
    const info = data?.status === 'ok' ? data.bundle : null;
    if (
      !info ||
      !/^\d{1,20}$/.test(String(data.sellerId)) ||
      !Array.isArray(info.offerIds) ||
      info.offerIds.length < 2 ||
      info.offerIds.length > 10 ||
      !Number.isInteger(info.volumes) ||
      info.volumes < 1
    )
      return null;
    const noun = info.volumes + ' ' + volumesNoun(info.volumes);
    return {
      sellerId: String(data.sellerId),
      offerIds: info.offerIds.map(String),
      label: 'Kupione — w drodze: cała paczka (' + noun + ')',
      confirm:
        'Potwierdź: zapisać ' + noun + ' (' + info.offerIds.length + ' ofert) jako „w drodze”',
    };
  }
  function bundleResult(answer) {
    if (!answer || (answer.status !== 'done' && answer.status !== 'nothing'))
      return 'Nie zapisano.';
    const rejected = Array.isArray(answer.rejected) ? answer.rejected : [];
    const why = rejected.length
      ? ' Pominięto ' +
        rejected.length +
        ': ' +
        rejected.map((item) => REASONS[item.reason] ?? 'odrzucona').join(', ') +
        '.'
      : '';
    if (answer.status !== 'done') return 'Nic do zmiany — już zapisane.' + why;
    return 'Zapisano ' + answer.changed + ' ' + volumesNoun(answer.changed) + ' w drodze.' + why;
  }
  // Puts the two-click button into `container` (textContent only). `send(message)` is the worker call;
  // `paired` false shows nothing. The armed state falls back after 8 s; the second click sends once.
  function mountBundle(container, data, paired, send, onDone) {
    const offer = paired ? bundle(data) : null;
    if (!offer) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = offer.label;
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.textContent = 'Anuluj';
    cancel.hidden = true;
    const note = document.createElement('p');
    let armed = false;
    let timer;
    const disarm = () => {
      armed = false;
      clearTimeout(timer);
      button.textContent = offer.label;
      cancel.hidden = true;
    };
    cancel.addEventListener('click', disarm);
    button.addEventListener('click', async () => {
      if (button.disabled) return;
      if (!armed) {
        armed = true;
        button.textContent = offer.confirm;
        cancel.hidden = false;
        timer = setTimeout(disarm, 8000);
        return;
      }
      clearTimeout(timer);
      button.disabled = true;
      cancel.hidden = true;
      const answer = await send({
        type: 'bookflip:bundle',
        sellerId: offer.sellerId,
        offerIds: offer.offerIds,
      });
      note.textContent = answer?.ok
        ? bundleResult(answer.data)
        : (answer?.error ?? 'Nie zapisano.');
      if (answer?.ok) {
        button.hidden = true;
        onDone?.();
      } else {
        button.disabled = false;
        disarm();
      }
    });
    container.append(button, cancel, note);
  }

  // The seller's profile id from the links of the page. Each entry: { href, area } where area is the
  // lowercase chain of data-testid values and header/nav/footer tags around the link. Only links inside
  // a seller/profile block, outside menus and comments, count; exactly one profile or no hint at all.
  function sellerFromLinks(entries) {
    const ids = new Set();
    for (const entry of Array.isArray(entries) ? entries : []) {
      const area = String(entry?.area ?? '').toLowerCase();
      if (!/seller|profile|user-info|owner/.test(area)) continue;
      if (/header|nav|footer|comment|feedback|review|menu|account|similar|related/.test(area))
        continue;
      const id = /\/member\/(\d{1,20})(?:-|\/|\?|$)/.exec(String(entry?.href ?? ''))?.[1];
      if (id) ids.add(id);
    }
    return ids.size === 1 ? [...ids][0] : null;
  }

  globalThis.bookflipCollection = {
    sellerFromLinks,
    lines,
    badge,
    finishes,
    inPrice,
    market,
    gaps,
    gapSellers,
    completes,
    finishRows,
    actions,
    actionResult,
    bundle,
    bundleResult,
    mountBundle,
  };
})();
