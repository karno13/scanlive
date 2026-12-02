/* global document, location, navigator */
// Selector canary and diagnostic report. Needs selectors.js loaded first (reads it at call time).
(() => {
  const MIN_LINKS = 2;
  const MESSAGE = 'Wtyczka nie rozpoznaje kart — Vinted mógł zmienić układ.';
  const TYPES = { oferta: 'oferta', profil: 'profil sprzedawcy', lista: 'lista', inna: 'inna' };
  const CONNECTIONS = {
    ok: 'ok',
    403: 'odrzucone (403)',
    brak: 'brak połączenia',
    timeout: 'przekroczony czas',
    http: 'błąd HTTP',
  };

  /** True when the page is a list, offer links are present, but no card was recognised. */
  function layoutChanged({ pathname, cards, itemLinks }) {
    return (
      globalThis.bookflipSelectors.listPath.test(String(pathname)) &&
      Number(cards) === 0 &&
      Number.isFinite(itemLinks) &&
      itemLinks >= MIN_LINKS
    );
  }

  const count = (value) => (Number.isSafeInteger(value) && value >= 0 ? value : 0);
  const known = (table, key) => (Object.hasOwn(table, key) ? table[key] : 'nieznany');

  /**
   * The text of the diagnostic report. Only codes and counts: no page content, titles, prices,
   * offer ids or token. Every input is reduced to a fixed vocabulary or a non-negative integer.
   */
  function buildReport({ version, pageType, probes, connection, paired, canary, uses }) {
    const lines = [
      'Raport diagnostyczny BookFlip',
      'Wersja wtyczki: ' + (/^\d{1,3}(?:\.\d{1,3}){1,3}$/.test(String(version)) ? version : '?'),
      'Typ strony: ' + known(TYPES, pageType),
      'Selektory (trafienia):',
    ];
    for (const probe of Array.isArray(probes) ? probes : []) {
      const hits = count(probe?.count);
      // Names are fixed lowercase words; anything else (capitals, digits) is not a selector name.
      const name = /^[\p{Ll} ]{3,40}$/u.test(String(probe?.name)) ? probe.name : 'selektor';
      lines.push(
        '- ' + name + ': ' + hits + (hits === 0 && probe?.expected ? ' (podejrzany)' : ''),
      );
    }
    lines.push(
      'Połączenie z BookFlip: ' + known(CONNECTIONS, connection),
      'Sparowanie: ' + (paired === true ? 'tak' : 'nie'),
      'Kanarek układu: ' + (canary === true ? 'alarm (linki są, kart brak)' : 'ok'),
    );
    if (uses)
      lines.push(
        'Skróty: zwiń/rozwiń ' +
          count(uses['toggle-panel']) +
          ', następny brak ' +
          count(uses['next-wanted']),
      );
    return lines.join('\n');
  }

  /**
   * The „i” button of a panel: collects the report on click and copies it; when the clipboard is
   * refused, shows the text selected so the owner can copy it by hand. `ask` sends a worker message.
   */
  function diagnosticsControl({ ask, version }) {
    const selectors = globalThis.bookflipSelectors;
    const wrap = document.createElement('span');
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'i';
    button.title = 'Diagnostyka: skopiuj raport o selektorach (bez treści strony)';
    button.setAttribute('aria-label', 'Diagnostyka — skopiuj raport');
    button.style.cssText = 'min-width:28px;padding:4px 8px';
    const note = document.createElement('span');
    note.setAttribute('aria-live', 'polite');
    note.style.cssText = 'font-size:12px;margin-left:6px';
    const box = document.createElement('textarea');
    box.readOnly = true;
    box.hidden = true;
    box.rows = 11;
    box.style.cssText =
      'display:block;width:100%;box-sizing:border-box;margin-top:6px;font:11px monospace';
    wrap.append(button, note, box);
    button.addEventListener('click', async () => {
      button.disabled = true;
      note.textContent = 'Zbieram…';
      box.hidden = true;
      try {
        const status = await ask({ type: 'bookflip:status' });
        const probes = selectors.probe(document, location.pathname);
        const hits = (name) => probes.find((probe) => probe.name === name)?.count ?? 0;
        const text = buildReport({
          version,
          pageType: selectors.pageType(location.pathname),
          probes,
          connection: status?.ok ? status.connection : 'brak',
          paired: status?.paired === true,
          uses: status?.ok ? status.uses : null,
          canary: layoutChanged({
            pathname: location.pathname,
            cards: hits(selectors.PROBE_NAMES.cards),
            itemLinks: hits(selectors.PROBE_NAMES.itemLinks),
          }),
        });
        try {
          await navigator.clipboard.writeText(text);
          note.textContent = 'Skopiowano raport.';
        } catch {
          box.value = text;
          box.hidden = false;
          box.focus();
          box.select();
          note.textContent = 'Zaznaczone — skopiuj (Ctrl+C).';
        }
      } finally {
        button.disabled = false;
      }
    });
    return wrap;
  }

  globalThis.bookflipPage = { layoutChanged, buildReport, diagnosticsControl, MESSAGE };
})();
