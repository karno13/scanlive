import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const scripts = await Promise.all(
  ['page-check.js', 'purchase.js', 'collection.js', 'content.js', 'cards.js'].map((file) =>
    readFile(new URL('../extension/' + file, import.meta.url), 'utf8'),
  ),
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
    const cards = Array.from(
      { length: count },
      (_, index) =>
        '<article data-testid="grid-item"><a href="/items/' +
        (123 + index) +
        '"><img alt="Mort"></a><span data-testid="grid--price">20,00 zł</span></article>',
    );
    // Same links without images and card markup: what a changed Vinted layout looks like to the parser.
    const changed = Array.from(
      { length: 6 },
      (_, index) => '<div><a href="/items/' + (500 + index) + '">Mort</a></div>',
    );
    const body = url.pathname.startsWith('/items')
      ? '<main><h1>Mort</h1><p data-testid="item-price">20,00 zł</p></main>'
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
    globalThis.chrome = {
      runtime: {
        id: 'smoke-extension',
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
                  { collection: 'Świat Dysku', number: 3, state: 'missing', maxPrice: 2500 },
                ],
                more: 0,
              },
            };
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
  await page.getByText(/ta cena mieści się w limicie/).waitFor();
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
  await page.getByText('Ranking okazji').click();
  await page.locator('ol a').first().waitFor();
  await page.getByLabel('Cena do (zł)').fill('10');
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
  await page.evaluate(() => {
    delete globalThis.chrome.runtime.id;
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
    () => globalThis.bookflipRequests.filter((m) => m.type === 'bookflip:cards').length > 2,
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
  assert.deepEqual(errors, []);
  console.log('Extension smoke passed with 80 and 600 local cards, canary and orphan teardown.');
} finally {
  await browser.close();
}
