(() => {
  "use strict";

  // Avoid injecting twice when Vinted performs client-side navigation.
  if (window.__bookflipVintedPrototypeLoaded) return;
  window.__bookflipVintedPrototypeLoaded = true;

  const HOST_ID = "bookflip-vinted-prototype";
  const ITEM_PATH = /\/items\/(\d+)/;
  let lastUrl = location.href;
  let refreshTimer;

  const text = (value) => String(value ?? "").replace(/\\s+/g, " ").trim();

  function getMeta(selector) {
    return document.querySelector(selector)?.getAttribute("content")?.trim() || "";
  }

  function findPrice() {
    const metaPrice = getMeta('meta[property="product:price:amount"]');
    if (metaPrice && Number.isFinite(Number(metaPrice))) {
      const currency = getMeta('meta[property="product:price:currency"]') || "PLN";
      return { value: Number(metaPrice), currency, source: "meta product:price" };
    }

    const jsonLd = [...document.querySelectorAll('script[type="application/ld+json"]')];
    for (const script of jsonLd) {
      try {
        const parsed = JSON.parse(script.textContent || "null");
        const nodes = Array.isArray(parsed) ? parsed : [parsed];
        for (const node of nodes) {
          const offers = node?.offers ? (Array.isArray(node.offers) ? node.offers : [node.offers]) : [];
          for (const offer of offers) {
            const price = Number(offer?.price ?? offer?.lowPrice);
            if (Number.isFinite(price) && price > 0) {
              return { value: price, currency: offer.priceCurrency || "PLN", source: "JSON-LD" };
            }
          }
        }
      } catch {
        // Ignore malformed or non-product JSON-LD blocks.
      }
    }

    const candidates = [
      '[data-testid*="item-price"]',
      '[class*="Price_price"]',
      '[class*="price"]'
    ];
    for (const selector of candidates) {
      for (const element of document.querySelectorAll(selector)) {
        const value = text(element.textContent);
        const match = value.match(/(\\d[\\d\\s.,]*)\\s*(zł|PLN)/i);
        if (match) {
          const amount = Number(match[1].replace(/\\s/g, "").replace(",", "."));
          if (Number.isFinite(amount)) return { value: amount, currency: "PLN", source: "page text" };
        }
      }
    }
    return null;
  }

  function extractOffer() {
    const match = location.pathname.match(ITEM_PATH);
    if (!match) return null;

    const title =
      text(document.querySelector("main h1")?.textContent) ||
      text(document.querySelector("h1")?.textContent) ||
      getMeta('meta[property="og:title"]') ||
      document.title;

    const image =
      getMeta('meta[property="og:image"]') ||
      document.querySelector('main img[src]')?.src ||
      "";

    const description =
      getMeta('meta[property="og:description"]') ||
      text(document.querySelector('meta[name="description"]')?.content);

    return {
      id: match[1],
      url: location.href,
      title: title.replace(/\\s*[|—-]\\s*Vinted.*$/i, "").trim(),
      price: findPrice(),
      image,
      description,
      pageTitle: document.title
    };
  }

  function createPanel() {
    if (document.getElementById(HOST_ID)) return document.getElementById(HOST_ID);
    const host = document.createElement("div");
    host.id = HOST_ID;
    host.style.cssText = "all:initial;position:fixed;z-index:2147483647;right:18px;bottom:18px;";
    const shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `
      <style>
        :host { all: initial; }
        .panel { width: 320px; max-width: calc(100vw - 36px); color: #17211d; background: #fff;
          border: 1px solid #dce5df; border-radius: 14px; box-shadow: 0 12px 40px #10251c33;
          font: 13px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; overflow: hidden; }
        .head { display:flex; align-items:center; justify-content:space-between; padding:12px 14px;
          color:#fff; background:#183d2d; }
        .brand { font-weight:700; letter-spacing:.2px; }
        .tag { font-size:10px; padding:3px 7px; border:1px solid #ffffff55; border-radius:20px; }
        .body { padding:13px 14px 14px; }
        .muted { color:#68766f; font-size:11px; }
        .title { font-size:14px; font-weight:650; margin:5px 0 10px; overflow-wrap:anywhere; }
        .grid { display:grid; grid-template-columns:1fr 1fr; gap:8px; margin:10px 0; }
        .cell { background:#f3f6f4; border-radius:8px; padding:8px; min-width:0; }
        .label { display:block; color:#68766f; font-size:10px; margin-bottom:3px; }
        .value { font-weight:650; overflow-wrap:anywhere; }
        .status { border-top:1px solid #e8eeea; margin-top:10px; padding-top:9px; color:#53645a; font-size:11px; }
        .actions { display:flex; gap:8px; margin-top:12px; }
        button { border:0; border-radius:8px; padding:8px 10px; cursor:pointer; font:600 11px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif; }
        .refresh { background:#e8f1eb; color:#183d2d; }
        .close { background:#f1f3f2; color:#53645a; }
        .error { color:#9b3b32; }
        .valuation { margin-top:10px; padding-top:9px; border-top:1px solid #e8eeea; }
        .match { padding:7px 8px; margin-top:6px; border-radius:8px; background:#f3f6f4; }
        .match-title { font-weight:650; }
        .match-meta { color:#68766f; font-size:10px; }
        .value-button { background:#183d2d; color:#fff; }
      </style>
      <section class="panel" aria-label="BookFlip prototype">
        <header class="head"><span class="brand">BOOKFLIP</span><span class="tag">PROTOTYP 0.1</span></header>
        <div class="body">
          <div class="muted" id="bf-state">Wykrywanie oferty…</div>
          <div class="title" id="bf-title">Odczytuję dane strony</div>
          <div class="grid">
            <div class="cell"><span class="label">ID oferty</span><span class="value" id="bf-id">—</span></div>
            <div class="cell"><span class="label">Cena</span><span class="value" id="bf-price">Nie wykryto</span></div>
          </div>
          <div class="muted" id="bf-source">Dane odczytywane lokalnie ze strony.</div>
          <div class="status" id="bf-status">BookFlip API: gotowe do połączenia.</div>
          <div class="valuation" id="bf-valuation" aria-live="polite"></div>
          <div class="actions">
            <button class="value-button" id="bf-value" type="button">Wyceń w BookFlip</button>
            <button class="refresh" id="bf-refresh" type="button">Skanuj ponownie</button>
            <button class="close" id="bf-close" type="button">Ukryj panel</button>
          </div>
        </div>
      </section>`;

    shadow.getElementById("bf-refresh").addEventListener("click", render);
    shadow.getElementById("bf-value").addEventListener("click", runValuation);
    shadow.getElementById("bf-close").addEventListener("click", () => host.remove());
    document.documentElement.appendChild(host);
    return host;
  }

  function render() {
    const offer = extractOffer();
    const host = document.getElementById(HOST_ID);
    if (!offer) {
      if (host) host.remove();
      return;
    }

    const panel = createPanel();
    const root = panel.shadowRoot;
    root.getElementById("bf-state").textContent = "Wykryto stronę oferty Vinted";
    root.getElementById("bf-title").textContent = offer.title || "Nie udało się odczytać tytułu";
    root.getElementById("bf-id").textContent = offer.id;
    root.getElementById("bf-price").textContent = offer.price
      ? new Intl.NumberFormat("pl-PL", { style: "currency", currency: offer.price.currency }).format(offer.price.value)
      : "Nie wykryto";
    root.getElementById("bf-source").textContent = offer.price
      ? "Źródło ceny: " + offer.price.source
      : "Cena nie została rozpoznana — selektory strony mogą wymagać korekty.";
    root.getElementById("bf-status").textContent =
      "Połączenie z lokalnym BookFlip API: użyj przycisku „Wyceń”.";
  }

  function runValuation() {
    const offer = extractOffer();
    const host = document.getElementById(HOST_ID);
    if (!offer || !host) return;
    const root = host.shadowRoot;
    const status = root.getElementById("bf-status");
    const results = root.getElementById("bf-valuation");
    const button = root.getElementById("bf-value");
    status.textContent = "Wyszukiwanie książki w katalogu BookFlip…";
    results.replaceChildren();
    button.disabled = true;
    chrome.runtime.sendMessage(
      { type: "BOOKFLIP_VALUATION", title: offer.title },
      (reply) => {
        button.disabled = false;
        if (chrome.runtime.lastError || !reply?.ok) {
          status.textContent = "Nie udało się połączyć z BookFlip. Sprawdź, czy lokalny serwer działa i czy skonfigurowano ID rozszerzenia.";
          return;
        }
        const matches = reply.data?.matches || [];
        if (!matches.length) {
          status.textContent = "Nie znaleziono pasujących wydań w katalogu BookFlip.";
          return;
        }
        status.textContent = "Wyniki katalogu — sprawdź wydanie przed użyciem wyceny.";
        for (const match of matches.slice(0, 8)) {
          const card = document.createElement("div");
          card.className = "match";
          const heading = document.createElement("div");
          heading.className = "match-title";
          heading.textContent = match.workTitle || match.editionTitle || "Nieznany tytuł";
          const meta = document.createElement("div");
          meta.className = "match-meta";
          meta.textContent = [match.authors?.join(", "), match.editionTitle, match.publisher, match.publicationYear].filter(Boolean).join(" · ");
          const value = document.createElement("div");
          value.className = "value";
          const v = match.valuation;
          value.textContent = v?.estimate != null
            ? Math.round(v.low / 100) + "–" + Math.round(v.high / 100) + " zł · orientacyjnie " + Math.round(v.estimate / 100) + " zł"
            : "Brak danych cenowych";
          const confidence = document.createElement("div");
          confidence.className = "match-meta";
          confidence.textContent = v
            ? "Wiarygodność: " + (v.confidenceLabel || "nieznana") + " · ofert: " + (v.live || 0) + " · oznaczone jako sprzedane: " + (v.sold || 0)
            : "";
          card.append(heading, meta, value, confidence);
          results.appendChild(card);
        }
      }
    );
  }

  function scheduleRender() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(render, 350);
  }

  // Vinted is a single-page app; URL changes may not trigger a full reload.
  const originalPushState = history.pushState;
  history.pushState = function (...args) {
    originalPushState.apply(this, args);
    scheduleRender();
  };
  window.addEventListener("popstate", scheduleRender);
  new MutationObserver(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      scheduleRender();
    }
  }).observe(document.documentElement, { childList: true, subtree: true });

  render();
})(); 
