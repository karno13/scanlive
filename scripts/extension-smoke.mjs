import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const scripts = await Promise.all(
  [
    'selectors.js',
    'page-check.js',
    'purchase.js',
    'collection.js',
    'card-state.js',
    'content.js',
    'cards.js',
  ].map((file) => readFile(new URL('../extension/' + file, import.meta.url), 'utf8')),
);
const browser = await chromium.launch({ channel: process.env.BOOKFLIP_SMOKE_CHANNEL || 'chrome' });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== 'https://www.vinted.pl') return route.abort();
    const count = Number(url.searchParams.get('n') || 80);
    const cards = Array.from({ length: count }, (_, index) => {
      const id = 123 + index;
      if (index % 2)
        return `<article data-testid="feed-grid-item">
            <img data-testid="product-item-id-${id}--image--img" alt="Mort">
            <a href="/items/${id}" style="display:block;height:16px" aria-label="Mort"></a>
            <span data-testid="product-item-id-${id}--price-text">20,00 zł</span>
            <span data-testid="total-combined-price">27,50 zł</span>
          </article>`;
      return `<article data-testid="grid-item"><a href="/items/${id}"><img alt="Mort"></a>
          <span data-testid="grid--price">20,00 zł</span></article>`;
    });
    // Same links without images and card markup: what a changed Vinted layout looks like to the parser.
    const changed = Array.from(
      { length: 6 },
      (_, index) => '<div><a href="/items/' + (500 + index) + '">Mort</a></div>',
    );
    const body = url.pathname.startsWith('/items')
      ? '<main><h1>Mort</h1><p data-testid="item-price">20,00 zł</p><div data-testid="item-seller-info"><a href="/member/456-ktos">Sprzedawca</a></div></main>'
      : url.pathname === '/favorites'
        ? changed.join('')
        : cards.join('');
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body });
  });
  await page.addInitScript(() => {
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function () {
      return attach.call(this, { mode: 'open' });
    };
    globalThis.bookflipRequests = [];
    const listeners = new Set();
    globalThis.bookflipCommand = (command) => {
      for (const listener of listeners)
        listener({ type: 'bookflip:command', command }, { id: 'smoke-extension' });
    };
    globalThis.chrome = {
      runtime: {
        id: 'smoke-extension',
        onMessage: {
          addListener: (listener) => listeners.add(listener),
          removeListener: (listener) => listeners.delete(listener),
        },
        sendMessage: async (message) => {
          globalThis.bookflipRequests.push(message);
          if (message.type === 'bookflip:offer')
            return {
              ok: true,
              data: { title: 'Mort', matched: true, storedPrice: 2500, worth: { estimate: 4000 } },
            };
          if (message.type === 'bookflip:collection')
            return {
              ok: true,
              data: {
                status: 'ok',
                basis: 'offer',
                suggestion: false,
                state: 'missing',
                offerCondition: 'good',
                volumes: [
                  { collection: 'Świat Dysku', number: 3, state: 'missing', maxPrice: null },
                ],
                more: 0,
              },
            };
          if (message.type === 'bookflip:paired')
            return { ok: true, paired: sessionStorage.getItem('paired') === '1' };
          if (message.type === 'bookflip:action') {
            const first = !globalThis.bookflipActed;
            globalThis.bookflipActed = true;
            await new Promise((resolve) => setTimeout(resolve, 150));
            return {
              ok: true,
              data: {
                action: message.action,
                changed: first ? 1 : 0,
                status: first ? 'done' : 'nothing',
                volumes: first ? [{ number: 3, collection: 'Świat Dysku' }] : [],
              },
            };
          }
          if (message.type === 'bookflip:edition-market')
            return {
              ok: true,
              data: {
                status: 'ok',
                storedPrice: 2500,
                cheapest: [
                  {
                    offerId: 'Dedalus:1',
                    source: 'Antykwariat',
                    url: 'https://antykwariat.example/oferta/1',
                    price: 1200,
                    ageHours: 3,
                  },
                  {
                    offerId: 'Vinted:9',
                    source: 'Vinted',
                    url: 'https://www.vinted.pl/items/9',
                    price: 1900,
                    ageHours: 60,
                  },
                  {
                    offerId: 'Vinted:8',
                    source: 'Vinted',
                    url: 'https://www.vinted.pl/items/8',
                    price: 2600,
                    ageHours: 5,
                  },
                ],
                spread: { days: 28, count: 7, min: 900, max: 3000, median: 1500 },
              },
            };
          if (message.type === 'bookflip:seller-gaps') {
            globalThis.bookflipGapAsks = [...(globalThis.bookflipGapAsks || []), message];
            return {
              ok: true,
              data: {
                status: 'ok',
                sellerId: '456',
                count: 2,
                totalPrice: 3000,
                inPrice: 1,
                more: 0,
                completes: [{ collection: 'Świat Dysku', count: 3, open: 1 }],
                bundle: { offerIds: ['123', '777', '778'], offers: 3, volumes: 3 },
                items: [
                  {
                    volumeTitle: 'Eryk',
                    number: 4,
                    collection: 'Świat Dysku',
                    price: 1000,
                    maxPrice: 1200,
                    inPrice: true,
                    url: 'https://www.vinted.pl/items/777-eryk',
                  },
                  {
                    volumeTitle: 'Blask',
                    number: 2,
                    collection: 'Świat Dysku',
                    price: 2000,
                    maxPrice: null,
                    inPrice: false,
                    url: 'https://www.vinted.pl/items/778-blask',
                  },
                ],
              },
            };
          }
          if (message.type === 'bookflip:bundle') {
            await new Promise((resolve) => setTimeout(resolve, 150));
            return {
              ok: true,
              data: { action: 'ordered_bundle', changed: 3, status: 'done', rejected: [] },
            };
          }
          if (message.type === 'bookflip:wardrobe')
            return {
              ok: true,
              data: {
                count: 1,
                offers: [],
                bundle: ['Vinted:123'],
                bundlePrice: 2000,
                bundleWorth: 4000,
              },
            };
          if (message.type === 'bookflip:identify')
            return { ok: true, data: { candidates: [{ title: 'Mort' }] } };
          return {
            ok: true,
            data: {
              items: message.ids.map((id) => ({
                id,
                status: 'deal',
                price: 2000,
                estimate: 4000,
                collection: 'missing',
                collectionMax: 2500,
                finishes: ['Świat Dysku'],
              })),
            },
          };
        },
      },
    };
  });
  async function open(path) {
    await page.goto('https://www.vinted.pl' + path);
    for (const content of scripts) await page.addScriptTag({ content });
  }

  await open('/items/123');
  await page.getByText(/Cena widoczna na Vinted/).waitFor();
  await page.getByText(/Cena zapisana w bazie/).waitFor();
  await page.getByText(/Brakuje Ci: tom 3 z «Świat Dysku»/).waitFor();
  await page.evaluate(() => globalThis.bookflipCommand('toggle-panel'));
  await page.getByText(/Cena widoczna na Vinted/).waitFor({ state: 'hidden' });
  await page.evaluate(() => globalThis.bookflipCommand('toggle-panel'));
  await page.getByText(/Cena widoczna na Vinted/).waitFor();
  // Quick actions: without a pairing token only the hint; paired, two buttons, one request per click.
  await page.getByText('Sparuj wtyczkę: npm run extension-token, wklej w opcjach').waitFor();
  assert.equal(await page.getByRole('button', { name: 'Kupione — w drodze' }).count(), 0);
  await page.evaluate(() => sessionStorage.setItem('paired', '1'));
  await open('/items/123');
  await page.getByRole('button', { name: /Ustaw Kupuję do 20,00/ }).waitFor();
  await page.getByRole('button', { name: 'Kupione — w drodze', exact: true }).dblclick();
  await page.getByText('Zapisano: tom 3 z «Świat Dysku»').waitFor();
  const acted = await page.evaluate(() =>
    globalThis.bookflipRequests.filter((message) => message.type === 'bookflip:action'),
  );
  assert.equal(acted.length, 1, 'a double click is one request');
  assert.deepEqual([acted[0].action, acted[0].price], ['ordered', undefined]);
  await page.getByText(/Brakuje Ci: tom 3 z «Świat Dysku»/).waitFor();
  // „Taniej u…” compares with the visible price (20,00 zł): two cheaper offers, the 26 zł one is left out.
  await page.getByText(/Taniej u…/).waitFor();
  await page.getByText(/Ceny w bazie: 7 ofert, 9,00\szł.30,00\szł, mediana 15,00\szł/).waitFor();
  const cheaper = await page
    .locator('a[href*="antykwariat.example"], a[href="https://www.vinted.pl/items/9"]')
    .evaluateAll((all) => all.map((a) => [a.href, a.target, a.rel, a.textContent]));
  assert.equal(cheaper.length, 2);
  assert.equal(cheaper[0][1], '_blank');
  assert.match(cheaper[0][3], /12,00.zł · Antykwariat · widziana 3 godz. temu/);
  assert.equal(await page.locator('a[href="https://www.vinted.pl/items/8"]').count(), 0);
  // „Ten sprzedawca ma jeszcze N Twoich braków”: the listing id and the one profile link of the page.
  await page.getByText(/Ten sprzedawca ma jeszcze 2 Twoje braki/).waitFor();
  const gapLinks = await page
    .locator(
      'a[href="https://www.vinted.pl/items/777-eryk"], a[href="https://www.vinted.pl/items/778-blask"]',
    )
    .evaluateAll((all) => all.map((a) => [a.target, a.textContent]));
  assert.equal(gapLinks.length, 2);
  assert.match(gapLinks[0][1], /Eryk · tom 4.*w Twojej cenie \(do 12,00.zł\)/);
  const asked = await page.evaluate(() => globalThis.bookflipGapAsks[0]);
  assert.deepEqual([asked.id, asked.seller], ['123', '456']);
  // The whole parcel: the first click only asks, the confirmation sends one request.
  await page
    .getByText(/Kupując ten i jeszcze 2 tomy u tego sprzedawcy kończysz «Świat Dysku»/)
    .waitFor();
  await page.getByRole('button', { name: 'Kupione — w drodze: cała paczka (3 tomy)' }).click();
  assert.equal(
    await page.evaluate(
      () => globalThis.bookflipRequests.filter((m) => m.type === 'bookflip:bundle').length,
    ),
    0,
    'the first click sends nothing',
  );
  await page.waitForTimeout(800); // a confirmation sooner than 700 ms after arming is ignored
  await page.getByRole('button', { name: /^Potwierdź: zapisać 3 tomy/ }).dblclick();
  await page.getByText('Zapisano 3 tomy w drodze.').waitFor();
  const bundles = await page.evaluate(() =>
    globalThis.bookflipRequests.filter((m) => m.type === 'bookflip:bundle'),
  );
  assert.equal(bundles.length, 1, 'a double click on the confirmation is one request');
  assert.deepEqual([bundles[0].sellerId, [...bundles[0].offerIds]], ['456', ['123', '777', '778']]);
  await page.getByText('Kalkulator i szkic ogłoszenia').click();
  await page.getByLabel('Dostawa i ochrona').fill('5');
  await page.getByText(/ROI: 60.0%/).waitFor();
  await page.getByRole('button', { name: 'Przygotuj szkic' }).click();
  assert.match(await page.getByLabel('Szkic ogłoszenia do skopiowania').inputValue(), /Mort/);
  await page.getByText('Odczytaj okładkę lub kod kreskowy').click();
  await page.getByLabel('Wklej tekst OCR lub ISBN z okładki').fill('Mort');
  await page.getByRole('button', { name: 'Szukaj w katalogu' }).click();
  await page.locator('details').last().getByText('Mort', { exact: true }).waitFor();
  await open('/member/456');
  await page.getByRole('button', { name: 'Analizuj szafę' }).click();
  await page.getByText(/Wycenione oferty w bazie: 1/).waitFor();
  await page.getByText(/2 Twoje braki u tego sprzedawcy/).waitFor();
  await page
    .getByText(/★ W Twojej cenie \(do 25,00 zł\)/)
    .first()
    .waitFor();
  await page
    .getByText(/kończy «Świat Dysku»/)
    .first()
    .waitFor();
  await page.getByRole('button', { name: /Kupione — w drodze: cała paczka/ }).waitFor();
  const maxPrice = page.getByLabel('Cena do (zł)');
  await page.evaluate(() => globalThis.bookflipCommand('toggle-panel'));
  await maxPrice.waitFor({ state: 'hidden' });
  await page.evaluate(() => globalThis.bookflipCommand('toggle-panel'));
  await maxPrice.waitFor();
  await page.evaluate(() => globalThis.bookflipCommand('next-wanted'));
  await page.getByText(/wśród sprawdzonych/).waitFor();
  await page.getByText('Ranking okazji').click();
  await page.locator('ol a').first().waitFor();
  await maxPrice.fill('10');
  // Filters are debounced (200 ms), so the ranking settles shortly after typing.
  await page.waitForFunction(
    () => {
      const host = [...document.documentElement.children].find((el) => el.shadowRoot);
      return host.shadowRoot.querySelectorAll('ol a').length === 0;
    },
    null,
    { timeout: 3000 },
  );
  const batches = await page.evaluate(() =>
    globalThis.bookflipRequests.filter((message) => message.type === 'bookflip:cards'),
  );
  assert.ok(batches.length > 0 && batches.every(({ ids }) => ids.length <= 8));
  assert.ok(
    await page
      .getByText(/brakuje w kolekcji/)
      .first()
      .isVisible(),
  );
  // Selector canary: offer links without recognisable cards.
  await open('/favorites');
  await page.getByText(/Wtyczka nie rozpoznaje kart/).waitFor({ timeout: 8000 });
  // Orphaned script: once the extension context is gone the bar disappears and stays gone.
  await open('/catalog');
  await page.getByText(/wycen · /).waitFor();
  // Frames: 40 zł valuation, 20 zł on the page — a diamond deal framed around the whole card.
  await page.waitForSelector('[data-bookflip-frame="diamond"]');
  await page.getByText('20,00 zł poniżej wyceny').first().waitFor();
  await page.evaluate(() => {
    delete globalThis.chrome.runtime.id;
  });
  await page.waitForFunction(() => !document.querySelector('[data-bookflip-frame]'), null, {
    timeout: 5000,
  });
  await page.waitForFunction(() => !document.body.innerText.includes('okazji z bazy'), null, {
    timeout: 5000,
  });
  await page.evaluate(() => {
    globalThis.chrome.runtime.id = 'smoke-extension';
  });
  // 600 cards: how long one update() takes on a large list (every card visible in the test viewport).
  await page.setViewportSize({ width: 1200, height: 900 });
  await open('/catalog?n=600');
  await page.getByText(/wycen · /).waitFor();
  await page.waitForFunction(
    // Two batches of 8: the cards near the viewport (a badge with the difference line is taller).
    () => globalThis.bookflipRequests.filter((m) => m.type === 'bookflip:cards').length >= 2,
  );
  const timing = await page.evaluate(async () => {
    const hosts = [...document.documentElement.children].filter((el) => el.shadowRoot);
    const input = hosts.at(-1).shadowRoot.querySelector('input[aria-label="Cena do (zł)"]');
    const longTasks = [];
    new globalThis.PerformanceObserver((list) => {
      for (const entry of list.getEntries()) longTasks.push(entry.duration);
    }).observe({ type: 'longtask', buffered: false });
    const samples = [];
    for (let i = 0; i < 5; i++) {
      input.value = String(10 + i);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      const start = performance.now();
      // Time of the first frame after the debounce: blocked main thread shows up as a delay.
      await new Promise((resolve) => setTimeout(resolve, 300));
      samples.push(performance.now() - start - 300);
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
    return { samples, longTasks, cards: document.querySelectorAll('a[href*="/items/"]').length };
  });
  console.log(
    '600 cards (' + timing.cards + ' links): timer delay after a filter change, ms:',
    timing.samples.map((n) => Math.round(n)).join(', '),
    '| long tasks (>50 ms), ms:',
    timing.longTasks.map((n) => Math.round(n)).join(', ') || 'none',
  );
  // The popup: a shopping list from a stubbed worker, Vinted search links built from title and author.
  const popup = await browser.newPage();
  const popupErrors = [];
  popup.on('pageerror', (error) => popupErrors.push(error.message));
  await popup.addInitScript(() => {
    // „W drodze”: two books (the older one late), a stub of the worker's answers.
    globalThis.transitMessages = [];
    let transit = [
      { copyIds: ['c1'], title: 'Mort', number: 2, collection: 'Dysk', also: [], days: 20 },
      {
        copyIds: ['c2', 'c3'],
        title: 'Eryk',
        number: 4,
        collection: 'Dysk',
        also: ['Pratchett'],
        days: 3,
      },
    ];
    globalThis.chrome = {
      runtime: {
        sendMessage: async (message) =>
          message.type === 'bookflip:paired'
            ? { ok: true, paired: true }
            : message.type === 'bookflip:in-transit'
              ? {
                  ok: true,
                  data: { total: transit.length, stale: 1, staleDays: 14, items: transit },
                }
              : message.type === 'bookflip:received'
                ? (globalThis.transitMessages.push(message),
                  (transit = transit.filter(
                    (item) => !item.copyIds.some((id) => message.copyIds.includes(id)),
                  )),
                  {
                    ok: true,
                    data: { status: 'done', changed: message.copyIds.length, rejected: [] },
                  })
                : message.type === 'bookflip:gap-sellers'
                  ? {
                      ok: true,
                      data: {
                        status: 'ok',
                        total: 1,
                        finish: [
                          { sellerId: '457', collection: 'Dysk', count: 2, totalPrice: 2500 },
                        ],
                        sellers: [
                          {
                            sellerId: '456',
                            count: 3,
                            totalPrice: 4000,
                            inPrice: 1,
                            volumes: ['Eryk (tom 4, Dysk)'],
                          },
                        ],
                      },
                    }
                  : {
                      ok: message.type === 'bookflip:shopping',
                      data: {
                        total: 12,
                        inPrice: 1,
                        items: [
                          {
                            title: 'Eryk',
                            number: 4,
                            collection: 'Dysk',
                            left: 2,
                            total: 4,
                            maxPrice: 2000,
                            offerPrice: 1500,
                            inPrice: true,
                            offerUrl: 'https://antykwariat.example/oferta/1',
                            offerSource: 'Antykwariat',
                            author: 'Pratchett, Terry',
                          },
                          {
                            title: 'Blask',
                            number: 2,
                            collection: 'Dysk',
                            left: 2,
                            total: 4,
                            maxPrice: null,
                            offerPrice: null,
                            inPrice: false,
                            author: null,
                          },
                        ],
                      },
                    },
      },
    };
  });
  await popup.route('https://www.vinted.pl/ext/*', async (route) => {
    const name = new URL(route.request().url()).pathname.slice(5);
    if (
      ![
        'popup.html',
        'popup.js',
        'popup.css',
        'shared.mjs',
        'collection.js',
        'transit.mjs',
      ].includes(name)
    )
      return route.abort();
    return route.fulfill({
      contentType: name.endsWith('.html')
        ? 'text/html; charset=utf-8'
        : name.endsWith('.css')
          ? 'text/css'
          : 'text/javascript',
      body: await readFile(new URL('../extension/' + name, import.meta.url), 'utf8'),
    });
  });
  await popup.goto('https://www.vinted.pl/ext/popup.html');
  await popup.getByText(/12 brakujących tomów, z ofertą w Twojej cenie: 1/).waitFor();
  await popup.getByText('W drodze (2)').waitFor();
  await popup.getByText('Najstarsza czeka od 20 dni — sprawdź przesyłkę.').waitFor();
  await popup.getByText('Dysk (też: Pratchett) · w drodze od 3 dni').waitFor();
  // One book: a click sends one message with its copy ids; the list shrinks.
  await popup.locator('#transit-list li').first().getByRole('button', { name: 'Dotarło' }).click();
  await popup.getByText('W drodze (1)').waitFor();
  assert.deepEqual(await popup.evaluate(() => globalThis.transitMessages.length), 1);
  await popup.getByText('Eryk · tom 4').first().waitFor();
  await popup.getByText(/Kupuję do 20,00 zł · w bazie od 15,00 zł/).waitFor();
  const links = await popup.locator('a').evaluateAll((all) => all.map((a) => [a.href, a.target]));
  // Per row: the title (opens BookFlip), the offer link of a row in price, the Vinted search.
  await popup.getByText(/3 Twoje braki · razem 40,00.zł · w Twojej cenie: 1/).waitFor();
  await popup.getByText(/Brakuje 2 tomy do końca «Dysk» · razem 25,00.zł/).waitFor();
  assert.equal(links.length, 7);
  assert.equal(links[0][0], 'http://127.0.0.1:4317/?view=mine');
  assert.equal(links[1][0], 'https://antykwariat.example/oferta/1');
  assert.equal(new URL(links[2][0]).searchParams.get('search_text'), 'Eryk Pratchett');
  assert.equal(links[5][0], 'https://www.vinted.pl/member/457');
  assert.equal(links[6][0], 'https://www.vinted.pl/member/456');
  assert.ok(links.every(([, target]) => target === '_blank'));
  // Notifications: notify.mjs (no imports) runs in the browser against a fake chrome.notifications.
  const notifyPage = await browser.newPage();
  const notifyErrors = [];
  notifyPage.on('pageerror', (error) => notifyErrors.push(error.message));
  await notifyPage.route('**/*', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>n</title>' }),
  );
  await notifyPage.goto('https://www.vinted.pl/ext/notify');
  const notified = await notifyPage.evaluate(
    async (source) => {
      const { runNotify, NOTIFICATION_ID } = await import(
        'data:text/javascript;base64,' + btoa(unescape(encodeURIComponent(source)))
      );
      const store = {};
      const created = [];
      const api = {
        storage: {
          local: {
            get: async (keys) => Object.fromEntries([keys].flat().map((key) => [key, store[key]])),
            set: async (values) => Object.assign(store, values),
          },
        },
        notifications: { create: async (id, options) => created.push({ id, options }) },
        runtime: { getURL: (path) => 'chrome-extension://smoke/' + path },
      };
      const deal = (n) => ({
        offerId: 'Vinted:' + n,
        title: 'Tom ' + n,
        price: 1800,
        url: 'https://www.vinted.pl/items/' + n,
      });
      const noon = new Date(2026, 11, 1, 12).getTime();
      const baseline = await runNotify({ api, data: { deals: [deal(1)] }, now: noon });
      const sent = await runNotify({
        api,
        data: { deals: [deal(1), deal(2)] },
        now: noon + 3_600_000,
      });
      return { baseline, sent, created, NOTIFICATION_ID };
    },
    await readFile(new URL('../extension/notify.mjs', import.meta.url), 'utf8'),
  );
  assert.equal(notified.baseline, 0);
  assert.equal(notified.sent, 1);
  assert.equal(notified.created.length, 1);
  assert.equal(notified.created[0].id, notified.NOTIFICATION_ID);
  assert.match(notified.created[0].options.message, /^Nowa oferta w Twojej cenie: «Tom 2»/);
  assert.deepEqual(notifyErrors, []);
  assert.deepEqual(popupErrors, []);
  assert.deepEqual(errors, []);
  console.log('Extension smoke passed with 80 and 600 local cards, canary and orphan teardown.');
} finally {
  await browser.close();
}
