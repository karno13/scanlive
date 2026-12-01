import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const scripts = await Promise.all(
  ['purchase.js', 'collection.js', 'content.js', 'cards.js'].map((file) =>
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
    const cards = Array.from(
      { length: 80 },
      (_, index) =>
        '<article data-testid="grid-item"><a href="/items/' +
        (123 + index) +
        '"><img alt="Mort"></a><span data-testid="grid--price">20,00 zł</span></article>',
    );
    const body = url.pathname.startsWith('/items')
      ? '<main><h1>Mort</h1><p data-testid="item-price">20,00 zł</p></main>'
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
  assert.equal(await page.locator('ol a').count(), 0);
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
  assert.deepEqual(errors, []);
  console.log('Extension smoke passed with 80 local cards and bounded batches.');
} finally {
  await browser.close();
}
