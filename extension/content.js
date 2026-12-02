/* global chrome, document, location */
(() => {
  const money = (value) =>
    Number.isFinite(value)
      ? new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN' }).format(value / 100)
      : '—';
  const node = (tag, text) => {
    const element = document.createElement(tag);
    if (text != null) element.textContent = text;
    return element;
  };
  const host = node('div');
  const root = host.attachShadow({ mode: 'closed' });
  const style = node(
    'style',
    `
      :host { all: initial; position: fixed; right: 16px; bottom: 16px; z-index: 2147483647;
        color: #172426; font: 14px/1.45 system-ui, sans-serif; }
      [hidden] { display: none !important; }
      section { width: min(320px, calc(100vw - 32px)); max-height: 75vh; overflow: auto;
        box-sizing: border-box; background: white; border: 1px solid #d5dedf;
        box-shadow: 0 8px 32px #0003; border-radius: 12px; padding: 14px; }
      header { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
      h2 { font-size: 15px; margin: 0; color: #006c70; }
      p { margin: 7px 0; overflow-wrap: anywhere; }
      button { cursor: pointer; border: 0; border-radius: 7px; padding: 8px 12px;
        background: #007b80; color: white; font: inherit; }
      button:disabled { opacity: .6; cursor: default; }
      input { width: 100%; box-sizing: border-box; margin: 4px 0 8px; border: 1px solid #b5c5c6;
        padding: 8px; border-radius: 5px; font: inherit; }
      label { display: block; font-size: 12px; }
      hr { border: 0; border-top: 1px solid #d5dedf; }
    `,
  );
  const panel = node('section');
  panel.setAttribute('aria-label', 'BookFlip – analiza oferty');
  const header = node('header');
  const close = node('button', 'Zwiń');
  close.type = 'button';
  header.append(node('h2', 'BookFlip Enhanced'), close);
  const info = node('div');
  info.setAttribute('aria-live', 'polite');
  const refresh = node('button', 'Odśwież wycenę');
  refresh.type = 'button';
  const form = node('form');
  const isbn = node('input');
  isbn.placeholder = '978…';
  isbn.maxLength = 30;
  isbn.required = true;
  isbn.id = 'isbn';
  const isbnLabel = node('label', 'ISBN (wpisz lub sprawdź na książce)');
  isbnLabel.htmlFor = 'isbn';
  const price = node('input');
  price.placeholder = 'np. 15,00';
  price.maxLength = 12;
  price.inputMode = 'decimal';
  price.id = 'price';
  const priceLabel = node('label', 'Cena oferty w zł (opcjonalna)');
  priceLabel.htmlFor = 'price';
  const submit = node('button', 'Sprawdź ISBN');
  submit.type = 'submit';
  const hunterInfo = node('div');
  hunterInfo.setAttribute('aria-live', 'polite');
  form.append(isbnLabel, isbn, priceLabel, price, submit, hunterInfo);
  const { grosze, visiblePrice, purchase, maxPurchasePrice } = globalThis.bookflipPurchase;
  const live = node('p');
  const tools = node('details');
  tools.append(node('summary', 'Kalkulator i szkic ogłoszenia'));
  const fields = [
    'Cena zakupu (zł)',
    'Dostawa i ochrona (zł)',
    'Koszty sprzedaży (zł)',
    'Cena odsprzedaży (zł)',
    'Oczekiwany zysk (zł)',
  ].map((name, index) => {
    const label = node('label', name);
    const input = node('input');
    input.inputMode = 'decimal';
    input.maxLength = 10;
    input.defaultValue = index === 1 || index === 2 ? '0' : '';
    label.append(input);
    tools.append(label);
    return input;
  });
  const totals = node('p');
  fields[4].placeholder = 'Opcjonalnie';
  const limit = node('p');
  limit.setAttribute('aria-live', 'polite');
  limit.hidden = true;
  const condition = node('label', 'Stan egzemplarza i ewentualne wady');
  const conditionText = node('input');
  conditionText.maxLength = 250;
  condition.append(conditionText);
  const draft = node('textarea');
  draft.rows = 6;
  draft.setAttribute('aria-label', 'Szkic ogłoszenia do skopiowania');
  const createDraft = node('button', 'Przygotuj szkic');
  createDraft.type = 'button';
  tools.append(totals, limit, condition, createDraft, draft);
  let bookTitle = '';
  let previousPrice = null;
  function calculate() {
    const amounts = fields.map(({ value }) => grosze(value));
    const result = purchase(amounts.slice(0, 3), amounts[3]);
    totals.textContent = result
      ? 'Koszt: ' +
        money(result.total) +
        ' · Zysk: ' +
        money(result.profit) +
        ' · ROI: ' +
        (result.roi == null ? '—' : result.roi.toFixed(1) + '%')
      : 'Uzupełnij ceny i koszty w zł.';
    limit.hidden = fields[4].value.trim() === '';
    if (limit.hidden) {
      limit.textContent = '';
      return;
    }
    const [, shipping, saleCosts, resale, targetProfit] = amounts;
    const maximum = maxPurchasePrice(resale, shipping, saleCosts, targetProfit);
    if (maximum == null) limit.textContent = 'Sprawdź cenę odsprzedaży, koszty i oczekiwany zysk.';
    else if (maximum < 0)
      limit.textContent = 'Nawet przy darmowym egzemplarzu zysk będzie niższy od oczekiwanego.';
    else limit.textContent = 'Maksymalna cena zakupu: ' + money(maximum);
  }
  function isVisible(element) {
    return element.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  }
  function syncPrice() {
    const candidates = document.querySelectorAll(
      'main [data-testid="item-price"], main [data-testid="item-price-value"], main [itemprop="price"]',
    );
    const amounts = new Set(
      [...candidates]
        .filter(isVisible)
        .map((element) => visiblePrice(element.innerText || ''))
        .filter((amount) => amount > 0),
    );
    const current = amounts.size === 1 ? [...amounts][0] : null;
    const label =
      current == null
        ? 'Cena na stronie: wpisz ręcznie'
        : 'Cena widoczna na Vinted: ' + money(current);
    if (live.textContent !== label) live.textContent = label;
    if (current !== previousPrice) {
      const old = previousPrice == null ? '' : (previousPrice / 100).toFixed(2);
      const next = current == null ? '' : (current / 100).toFixed(2);
      if (fields[0].value === old) fields[0].value = next;
      if (price.value === old) price.value = next;
      previousPrice = current;
      calculate();
    }
  }
  for (const input of fields) input.addEventListener('input', calculate);
  createDraft.addEventListener('click', () => {
    if (!ensureCurrentListing(currentId)) return;
    draft.value = [
      bookTitle || pageEvidence().title,
      isbn.value ? 'ISBN do potwierdzenia: ' + isbn.value : '',
      'Stan: ' + (conditionText.value.trim() || '[uzupełnij]'),
      fields[3].value ? 'Cena proponowana: ' + money(grosze(fields[3].value)) : '',
    ]
      .filter(Boolean)
      .join('\n');
  });
  const cover = node('details');
  cover.append(node('summary', 'Odczytaj okładkę lub kod kreskowy'));
  const coverFile = node('input');
  coverFile.type = 'file';
  coverFile.accept = 'image/*';
  coverFile.setAttribute('aria-label', 'Zdjęcie okładki lub kodu kreskowego');
  const coverText = node('input');
  coverText.placeholder = 'Wklej tekst OCR lub ISBN z okładki';
  coverText.setAttribute('aria-label', coverText.placeholder);
  coverText.maxLength = 250;
  const lookup = node('button', 'Szukaj w katalogu');
  lookup.type = 'button';
  const coverResult = node('p');
  coverResult.setAttribute('aria-live', 'polite');
  cover.append(coverFile, coverText, lookup, coverResult);
  let coverRun = 0;
  coverFile.addEventListener('change', async () => {
    const id = currentId;
    if (!ensureCurrentListing(id)) return;
    const run = ++coverRun;
    const file = coverFile.files[0];
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) {
      coverResult.textContent = 'Wybierz obraz do 12 MB.';
      return;
    }
    let bitmap;
    try {
      bitmap = await globalThis.createImageBitmap(file, { resizeWidth: 1600 });
      const Barcode = globalThis.BarcodeDetector;
      const Text = globalThis.TextDetector;
      const barcode =
        Barcode &&
        (await new Barcode({ formats: ['ean_13'] }).detect(bitmap)).find(({ rawValue }) =>
          /^97[89]\d{10}$/.test(rawValue),
        );
      const value =
        barcode?.rawValue ||
        (Text && (await new Text().detect(bitmap)).map(({ rawValue }) => rawValue).join(' '));
      if (run !== coverRun || !ensureCurrentListing(id)) return;
      if (value) coverText.value = value.slice(0, 250);
      coverResult.textContent = value
        ? 'Sprawdź odczyt i wyszukaj.'
        : 'Wklej tekst OCR lub wpisz ISBN ręcznie.';
    } catch {
      if (run === coverRun && ensureCurrentListing(id))
        coverResult.textContent = 'Odczyt niedostępny. Wklej tekst OCR lub wpisz ISBN.';
    } finally {
      bitmap?.close();
    }
  });
  lookup.addEventListener('click', async () => {
    const id = currentId;
    const text = coverText.value.trim();
    const run = ++coverRun;
    if (!ensureCurrentListing(id) || !text) return;
    const number = text.match(/(?:^|\b)(97[89]\d{10}|\d{9}[\dX])\b/i)?.[1];
    if (number) {
      isbn.value = number;
      form.requestSubmit();
      coverResult.textContent = 'Sprawdź wynik w sekcji ISBN.';
      return;
    }
    coverResult.textContent = 'Szukam w lokalnym katalogu…';
    const result = await send({ type: 'bookflip:identify', id, title: text, cover: true });
    if (run !== coverRun || !ensureCurrentListing(id)) return;
    coverResult.textContent = !result.ok
      ? result.error
      : (result.data.candidates || []).map((item) => item.title).join(' · ') || 'Brak dopasowania.';
  });
  panel.append(header, live, info, refresh, node('hr'), form, tools, cover);
  const open = node('button', 'BookFlip');
  open.type = 'button';
  open.hidden = true;
  root.append(style, panel, open);
  close.addEventListener('click', () => {
    panel.hidden = true;
    open.hidden = false;
  });
  open.addEventListener('click', () => {
    panel.hidden = false;
    open.hidden = true;
  });

  let currentId = null;
  function pageListingId() {
    return location.pathname.match(/^\/items\/(\d{1,20})(?:-|\/|$)/)?.[1] ?? null;
  }
  function ensureCurrentListing(id) {
    if (!id || id !== currentId) return false;
    if (id === pageListingId()) return true;
    navigate();
    return false;
  }
  let generation = 0;
  let hunterGeneration = 0;
  const line = (target, text) => target.append(node('p', text));
  function displayValue(target, value) {
    if (!value) return line(target, 'Brak wiarygodnej wyceny.');
    line(target, 'Wycena: ' + money(value.estimate));
    line(target, 'Zakres: ' + money(value.low) + ' – ' + money(value.high));
    if (value.confidenceLabel) line(target, 'Pewność: ' + value.confidenceLabel);
    if (value.sold != null) line(target, 'Obserwowane sprzedaże: ' + value.sold);
    if (value.live != null) line(target, 'Oferty w wycenie: ' + value.live);
  }
  async function send(message) {
    try {
      return (
        (await chrome.runtime.sendMessage(message)) ?? {
          ok: false,
          error: 'Brak odpowiedzi rozszerzenia.',
        }
      );
    } catch {
      return { ok: false, error: 'Rozszerzenie wymaga odświeżenia karty.' };
    }
  }
  function firstVisibleText(selector) {
    for (const element of document.querySelectorAll(selector)) {
      if (isVisible(element) && element.innerText.trim()) return element.innerText.trim();
    }
    return '';
  }
  function pageEvidence() {
    const title = (firstVisibleText('main h1') || firstVisibleText('h1')).slice(0, 250);
    const description = firstVisibleText(
      '[data-testid="item-description"], [data-testid="item-description-text"], [itemprop="description"]',
    );
    const evidence = [
      ...description.matchAll(
        /\bISBN(?:-1[03])?\s*:?\s*[0-9Xx](?:[\s\-‐–—]?[0-9Xx]){9,12}(?![0-9Xx])/gi,
      ),
    ].map((match) => match[0]);
    const isbnText = evidence.join(' ; ');
    return { title, isbnText: isbnText.length <= 180 ? isbnText : '' };
  }
  async function suggest(id, run) {
    const evidence = pageEvidence();
    line(info, 'Szukam dopasowań w katalogu…');
    const result = await send({ type: 'bookflip:identify', id, ...evidence });
    if (run !== generation || !ensureCurrentListing(id)) return;
    if (!result.ok) return line(info, result.error);
    const data = result.data;
    const messages = {
      bundle: 'Możliwy zestaw – nie wyceniam jako pojedynczej książki.',
      isbn_review: 'ISBN wymaga sprawdzenia (niezgodność, konflikt lub niepewny odczyt).',
      isbn_evidence: 'Wydanie zgodne z ISBN podanym w ogłoszeniu – sprawdź egzemplarz.',
      isbn_unknown: 'ISBN spoza katalogu.',
      title_suggestion: 'Sugestia wydania na podstawie tytułu – niepotwierdzona.',
      ambiguous: 'Niejednoznaczne dopasowanie – porównaj wydania.',
      missing: 'Brak wiarygodnych dopasowań w lokalnym katalogu.',
      already_matched: 'Oferta ma już przypisanie w katalogu.',
    };
    line(info, messages[data.status] || 'Brak dopasowania.');
    if (data.isbn) {
      line(info, 'ISBN: ' + data.isbn);
      if (!isbn.value) isbn.value = data.isbn;
    }
    if (data.value) displayValue(info, data.value);
    for (const candidate of data.candidates || []) {
      info.append(node('hr'));
      line(info, candidate.title || 'Wydanie');
      if (candidate.authors?.length) line(info, candidate.authors.join(', '));
      const details = [candidate.publisher, candidate.publicationYear, candidate.language]
        .filter(Boolean)
        .join(' · ');
      if (details) line(info, details);
      if (candidate.value) displayValue(info, candidate.value);
    }
    if (data.more) line(info, 'Pozostałe podobne wydania: ' + data.more);
  }
  async function analyze() {
    const id = currentId;
    if (!ensureCurrentListing(id)) return;
    const run = ++generation;
    info.textContent = 'Sprawdzam lokalny BookFlip…';
    refresh.disabled = true;
    const result = await send({ type: 'bookflip:offer', id });
    if (run !== generation || !ensureCurrentListing(id)) return;
    refresh.disabled = false;
    info.replaceChildren();
    if (!result.ok) return line(info, result.error);
    if (result.missing) {
      line(info, 'Nie ma tej oferty w bazie.');
      return suggest(id, run);
    }
    const data = result.data;
    bookTitle = data.title ?? '';
    const estimate = data.worth?.estimate ?? null;
    if (estimate != null && !fields[3].value) {
      fields[3].value = (estimate / 100).toFixed(2);
      calculate();
    }
    line(info, data.title ?? 'Oferta zapisana w BookFlip');
    line(info, 'Cena zapisana w bazie: ' + money(data.storedPrice));
    if (Number.isFinite(data.lastSeenAt))
      line(info, 'Ostatnia obserwacja: ' + new Date(data.lastSeenAt).toLocaleString('pl-PL'));
    line(info, 'Dopasowanie w katalogu: ' + (data.matched ? 'tak' : 'brak'));
    displayValue(info, data.worth);
    for (const volume of data.collectionVolumes ?? []) {
      const status = {
        owned: 'na półce',
        ordered: 'w drodze',
        missing: 'brakuje',
        skipped: 'pominięty',
      }[volume.state];
      if (status) line(info, volume.collection + ' · tom ' + volume.number + ' · ' + status);
    }
    if (data.isbn && !isbn.value) isbn.value = data.isbn;
    if (!data.matched) await suggest(id, run);
  }
  refresh.addEventListener('click', analyze);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const id = currentId;
    if (!ensureCurrentListing(id)) return;
    const run = ++hunterGeneration;
    submit.disabled = true;
    hunterInfo.textContent = 'Sprawdzam ISBN…';
    const result = await send({ type: 'bookflip:isbn', id, isbn: isbn.value, price: price.value });
    if (!ensureCurrentListing(id) || run !== hunterGeneration) return;
    submit.disabled = false;
    hunterInfo.replaceChildren();
    if (!result.ok) return line(hunterInfo, result.error);
    const data = result.data;
    if (data.reason === 'invalid_isbn') return line(hunterInfo, 'Nieprawidłowy ISBN.');
    line(hunterInfo, 'Wycena wskazanego ISBN (nie potwierdza zgodności z ofertą).');
    if (data.title) line(hunterInfo, data.title);
    displayValue(hunterInfo, data.value);
    if (data.verdict) line(hunterInfo, data.verdict);
    if (data.target != null) line(hunterInfo, 'Kupuję do: ' + money(data.target));
    if (data.inStock != null) line(hunterInfo, 'Własny zapas: ' + data.inStock);
  });

  function navigate() {
    const id = pageListingId();
    if (id === currentId) {
      if (id) syncPrice();
      return;
    }
    currentId = id;
    generation++;
    hunterGeneration++;
    coverRun++;
    bookTitle = '';
    previousPrice = null;
    for (const input of fields) input.value = input.defaultValue;
    draft.value =
      conditionText.value =
      coverText.value =
      coverFile.value =
      coverResult.textContent =
        '';
    isbn.value = '';
    price.value = '';
    hunterInfo.replaceChildren();
    submit.disabled = false;
    if (!id) {
      host.remove();
      return;
    }
    if (!host.isConnected) document.documentElement.append(host);
    panel.hidden = false;
    open.hidden = true;
    syncPrice();
    calculate();
    analyze();
  }
  navigate();
  // Vinted can change the URL without reloading. No polling of either server.
  setInterval(navigate, 750);
})();
