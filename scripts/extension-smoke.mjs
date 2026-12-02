import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require(
  require.resolve('playwright', {
    paths: [process.cwd(), fileURLToPath(new URL('../.smoke-tools/', import.meta.url))],
  }),
);

const scripts = await Promise.all(
  ['purchase.js', 'content.js', 'cards.js'].map((file) =>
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
        '"><img alt="Mort"></a><span data-testid="feed-item--price-text">20,00 zł</span><span data-testid="total-combined-price">23,00 zł</span></article>',
    );
    const body =
      url.pathname === '/items/903'
        ? '<main><h1 hidden>Inna książka</h1><h1>Mort</h1><p style="opacity:0" data-testid="item-price">2,00 zł</p><p data-testid="item-price">20,00 zł</p><div hidden data-testid="item-description">ISBN 9781234567897</div><div data-testid="item-description">ISBN 9780306406157<span hidden> ISBN 9781234567897</span></div></main>'
        : url.pathname.startsWith('/items')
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
          if (message.type === 'bookflip:offer') {
            if (message.id === '903') return { ok: true, missing: true };
            if (message.id === '901' && !globalThis.releaseFirstOffer)
              await new Promise((resolve) => {
                globalThis.releaseFirstOffer = resolve;
              });
            return {
              ok: true,
              data: {
                title: { 901: 'Pierwsza oferta', 902: 'Druga oferta' }[message.id] ?? 'Mort',
                matched: true,
                storedPrice: 2500,
                worth: { estimate: 4000 },
                collectionVolumes: [{ collection: 'Świat Dysku', number: 4, state: 'missing' }],
              },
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
              items: message.ids.map((id) => {
                const confidence = 'high';
                if (id === '124')
                  return { id, status: 'deal', price: 2000, estimate: 3500, confidence };
                if (id === '125')
                  return { id, status: 'fair', price: 2000, estimate: 2100, confidence };
                if (id === '126') return { id, status: 'missing' };
                if (id === '127')
                  return {
                    id,
                    status: 'stale',
                    active: true,
                    price: 3200,
                    estimate: 4000,
                    confidence: 'low',
                  };
                if (id === '128')
                  return {
                    id,
                    status: 'stale',
                    active: false,
                    price: 3200,
                    estimate: 4000,
                    confidence,
                  };
                return {
                  id,
                  status: 'stale',
                  active: true,
                  price: 3200,
                  estimate: 4000,
                  confidence,
                };
              }),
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
  await page.getByText('Świat Dysku · tom 4 · brakuje').waitFor();
  await page.getByText('Kalkulator i szkic ogłoszenia').click();
  await page.getByLabel('Dostawa i ochrona').fill('5');
  await page.getByText(/ROI: 60.0%/).waitFor();
  const targetProfit = page.getByLabel('Oczekiwany zysk (zł)');
  const purchaseLimit = page.getByText(/Maksymalna cena zakupu:/);
  assert.equal(await purchaseLimit.isVisible(), false);
  await targetProfit.fill('15,01');
  await page.getByText(/Maksymalna cena zakupu: 19,99\s*zł/).waitFor();
  await targetProfit.fill('35');
  await page.getByText(/Maksymalna cena zakupu: 0,00\s*zł/).waitFor();
  await targetProfit.fill('35,01');
  await page.getByText(/Nawet przy darmowym egzemplarzu/).waitFor();
  await targetProfit.fill('');
  assert.equal(await page.getByText(/Nawet przy darmowym egzemplarzu/).isVisible(), false);
  await page.getByRole('button', { name: 'Przygotuj szkic' }).click();
  assert.match(await page.getByLabel('Szkic ogłoszenia do skopiowania').inputValue(), /Mort/);
  await page.getByText('Odczytaj okładkę lub kod kreskowy').click();
  await page.getByLabel('Wklej tekst OCR lub ISBN z okładki').fill('Mort');
  await page.getByRole('button', { name: 'Szukaj w katalogu' }).click();
  await page.locator('details').last().getByText('Mort', { exact: true }).waitFor();
  await targetProfit.fill('15');
  await page.evaluate(() => history.pushState({}, '', '/items/902'));
  await page.getByText('Druga oferta', { exact: true }).waitFor();
  assert.equal(await targetProfit.inputValue(), '');
  assert.equal(await purchaseLimit.isVisible(), false);
  await open('/items/903');
  await page.waitForFunction(() =>
    globalThis.bookflipRequests.some((request) => request.type === 'bookflip:identify'),
  );
  const evidence = await page.evaluate(() =>
    globalThis.bookflipRequests.find((request) => request.type === 'bookflip:identify'),
  );
  assert.equal(evidence.title, 'Mort');
  assert.equal(evidence.isbnText, 'ISBN 9780306406157');
  assert.equal(await page.getByLabel('Cena oferty w zł (opcjonalna)').inputValue(), '20.00');
  await page.clock.install({ time: new Date('2026-01-01T12:00:00Z') });
  await page.clock.pauseAt(new Date('2026-01-01T12:01:00Z'));
  await open('/items/901');
  await page.getByText('Sprawdzam lokalny BookFlip…').evaluate((info) => {
    globalThis.staleOfferRendered = false;
    new MutationObserver((records) => {
      if (
        records.some((record) =>
          [...record.addedNodes].some((n) => n.textContent === 'Pierwsza oferta'),
        )
      )
        globalThis.staleOfferRendered = true;
    }).observe(info, { childList: true });
    history.pushState({}, '', '/items/902');
    globalThis.releaseFirstOffer();
  });
  await page.getByText('Druga oferta', { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => globalThis.staleOfferRendered), false);
  await page.evaluate(() => history.pushState({}, '', '/items/901'));
  await page.clock.runFor(750);
  await page.getByText('Pierwsza oferta', { exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Odśwież wycenę' }).isEnabled(), true);
  await page.clock.resume();
  await open('/');
  for (const level of ['diamond', 'deal', 'weak', 'neutral']) {
    await page
      .locator('article[data-bookflip-frame="' + level + '"]')
      .first()
      .waitFor();
  }
  await page.getByText('20,00 zł poniżej wyceny', { exact: true }).first().waitFor();
  await page
    .getByText(/Niska pewność/)
    .first()
    .waitFor();
  const firstCard = page.locator('article').first();
  await firstCard.getByText(/Cena na Vinted: 20,00 zł/).waitFor();
  const savedPriceCard = page.locator('article').nth(1);
  await savedPriceCard.locator('[data-testid="feed-item--price-text"]').evaluate((node) => {
    node.remove();
  });
  await savedPriceCard.getByText(/Dobra okazja · Cena zapisana w BookFlip: 20,00 zł/).waitFor();
  const missingPriceCard = page.locator('article').nth(3);
  await missingPriceCard.locator('[data-testid="feed-item--price-text"]').evaluate((node) => {
    node.remove();
  });
  await missingPriceCard.getByText(/Poza bazą · Brak ceny oferty/).waitFor();
  await firstCard.locator('[data-testid="feed-item--price-text"]').evaluate((node) => {
    const mobilePrice = node.cloneNode();
    mobilePrice.hidden = true;
    mobilePrice.textContent = '10,00 zł';
    node.before(mobilePrice);
    node.firstChild.data = '42,00 zł';
  });
  await page
    .locator('article')
    .first()
    .getByText(/Powyżej wyceny|powyżej wyceny/)
    .waitFor();
  assert.equal(await firstCard.getAttribute('data-bookflip-frame'), 'weak');
  await firstCard.locator('[hidden][data-testid="feed-item--price-text"]').evaluate((node) => {
    node.hidden = false;
  });
  await firstCard.getByText(/Różne ceny na karcie/).waitFor();
  assert.doesNotMatch(
    await firstCard.locator('[data-bookflip-badge]').innerText(),
    /Cena (na Vinted|zapisana)/,
  );
  assert.equal(await firstCard.getAttribute('data-bookflip-frame'), 'neutral');
  assert.equal(await firstCard.locator('[data-bookflip-difference]').isVisible(), false);
  assert.equal(await page.locator('ol a[href$="/items/123"]').count(), 0);
  await firstCard
    .locator('[data-testid="feed-item--price-text"]')
    .first()
    .evaluate((node) => {
      node.textContent = '42,00 zł';
    });
  await firstCard.getByText(/powyżej wyceny/).waitFor();
  await page.getByText('BookFlip', { exact: true }).click();
  assert.equal(await page.getByLabel('Cena do (zł)').isVisible(), false);
  await page.getByText('BookFlip', { exact: true }).click();
  await page.getByLabel('Cena do (zł)').fill('10');
  assert.equal(await page.locator('[data-bookflip-frame]').count(), 0);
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
  assert.deepEqual(errors, []);
  console.log('Extension smoke passed with 80 local cards and bounded batches.');
} finally {
  await browser.close();
}
