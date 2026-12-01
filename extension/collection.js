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
      if (volume.state === 'missing') {
        let text = prefix + 'Brakuje Ci: ' + where + '.';
        if (volume.maxPrice != null) {
          text += ' Kupuję do ' + money(volume.maxPrice);
          if (!data.suggestion && pagePrice != null)
            text +=
              pagePrice <= volume.maxPrice
                ? ' — ta cena mieści się w limicie.'
                : ' — ta cena jest powyżej limitu.';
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
    return { missing: 'brakuje w kolekcji', owned: 'masz', ordered: 'w drodze' }[state] ?? null;
  }

  globalThis.bookflipCollection = { lines, badge };
})();
