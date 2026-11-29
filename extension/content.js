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
  panel.append(header, info, refresh, node('hr'), form);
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
  function pageEvidence() {
    const title = (
      document.querySelector('main h1')?.textContent ||
      document.querySelector('h1')?.textContent ||
      ''
    )
      .trim()
      .slice(0, 250);
    // Only ISBN-labelled fragments of the listing description, not other page text or seller data.
    const description =
      document.querySelector(
        '[data-testid="item-description"], [data-testid="item-description-text"], [itemprop="description"]',
      )?.textContent || '';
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
    if (run !== generation || currentId !== id) return;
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
    if (!id) return;
    const run = ++generation;
    info.textContent = 'Sprawdzam lokalny BookFlip…';
    refresh.disabled = true;
    const result = await send({ type: 'bookflip:offer', id });
    if (run !== generation || currentId !== id) return;
    refresh.disabled = false;
    info.replaceChildren();
    if (!result.ok) return line(info, result.error);
    if (result.missing) {
      line(info, 'Nie ma tej oferty w bazie.');
      return suggest(id, run);
    }
    const data = result.data;
    line(info, data.title ?? 'Oferta zapisana w BookFlip');
    line(info, 'Cena zapisana w bazie: ' + money(data.storedPrice));
    if (Number.isFinite(data.lastSeenAt))
      line(info, 'Ostatnia obserwacja: ' + new Date(data.lastSeenAt).toLocaleString('pl-PL'));
    line(info, 'Dopasowanie w katalogu: ' + (data.matched ? 'tak' : 'brak'));
    displayValue(info, data.worth);
    if (data.isbn && !isbn.value) isbn.value = data.isbn;
    if (!data.matched) await suggest(id, run);
  }
  refresh.addEventListener('click', analyze);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const id = currentId;
    if (!id) return;
    const run = ++hunterGeneration;
    submit.disabled = true;
    hunterInfo.textContent = 'Sprawdzam ISBN…';
    const result = await send({ type: 'bookflip:isbn', id, isbn: isbn.value, price: price.value });
    if (id !== currentId || run !== hunterGeneration) return;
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
    const id = location.pathname.match(/^\/items\/(\d{1,20})(?:-|\/|$)/)?.[1] ?? null;
    if (id === currentId) return;
    currentId = id;
    generation++;
    hunterGeneration++;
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
    analyze();
  }
  navigate();
  // Vinted can change the URL without reloading. No polling of either server.
  setInterval(navigate, 750);
})();
