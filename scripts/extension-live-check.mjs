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

const [purchase, cards, content] = await Promise.all(
  ['purchase.js', 'cards.js', 'content.js'].map((name) =>
    readFile(new URL('../extension/' + name, import.meta.url), 'utf8'),
  ),
);

async function inject(session, script) {
  const { frameTree } = await session.send('Page.getFrameTree');
  const { executionContextId } = await session.send('Page.createIsolatedWorld', {
    frameId: frameTree.frame.id,
    worldName: 'bookflip-live-check',
  });
  const result = await session.send('Runtime.evaluate', {
    contextId: executionContextId,
    expression: script,
  });
  if (result.exceptionDetails)
    throw Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
}

function catalogMock() {
  globalThis.chrome = {
    runtime: {
      sendMessage: async ({ ids }) => ({
        ok: true,
        data: {
          items: ids.map((id) => ({
            id,
            status: 'fair',
            price: 2000,
            estimate: 2100,
            low: 1900,
            high: 2300,
            confidence: 'high',
          })),
        },
      }),
    },
  };
}

function offerMock() {
  globalThis.chrome = {
    runtime: {
      sendMessage: async (message) => {
        if (message.type === 'bookflip:offer') return { ok: true, missing: true };
        if (message.type === 'bookflip:identify')
          return {
            ok: true,
            data: {
              status: 'title_suggestion',
              candidates: [{ title: 'BookFlip fixture · ' + message.title }],
            },
          };
        throw Error('Unexpected offer request');
      },
    },
  };
}

for (const channel of ['chrome', 'msedge']) {
  const browser = await chromium.launch({ channel });
  try {
    const page = await browser.newPage();
    await page.goto('https://www.vinted.pl/catalog', { waitUntil: 'domcontentloaded' });
    const session = await page.context().newCDPSession(page);
    await inject(session, '(' + catalogMock.toString() + ')();\n' + purchase + '\n' + cards);
    const badges = page.locator('[data-bookflip-badge]').filter({ hasText: 'pewność wyceny' });
    await badges.first().waitFor();
    await badges.first().scrollIntoViewIfNeeded();
    console.log(channel + ': visible valuation on the public catalog');
    const href = await badges.evaluateAll((elements) => {
      for (const badge of elements) {
        const anchor = badge.previousElementSibling;
        if (!anchor?.matches('a[href]') || !anchor.checkVisibility()) continue;
        const rect = anchor.getBoundingClientRect();
        if (
          rect.bottom <= 0 ||
          rect.top >= globalThis.innerHeight ||
          rect.right <= 0 ||
          rect.left >= globalThis.innerWidth
        )
          continue;
        const url = new URL(anchor.href);
        if (
          url.origin === globalThis.location.origin &&
          /^\/items\/\d+(?:-|\/|$)/.test(url.pathname)
        )
          return url.href;
      }
      return null;
    });
    assert.ok(href, 'No visible annotated offer link in the catalog');
    await page.goto(href, { waitUntil: 'domcontentloaded' });
    const title = page.locator('h1:visible').first();
    await title.waitFor();
    const expected = (await title.innerText()).trim().slice(0, 250);
    assert.ok(expected, 'Missing public offer title');
    await inject(session, '(' + offerMock.toString() + ')();\n' + purchase + '\n' + content);
    // Chromium exposes accessible text even when the real panel uses a closed shadow root.
    const tree = await session.send('Accessibility.getFullAXTree');
    const names = new Set(tree.nodes.filter((n) => !n.ignored).map((n) => n.name?.value));
    assert.ok(names.has('Nie ma tej oferty w bazie.'), 'Missing public offer panel');
    assert.ok(
      names.has('BookFlip fixture · ' + expected),
      'Panel did not use the visible offer title',
    );
    console.log(channel + ': public offer panel identified the visible title using the local mock');
  } catch (error) {
    process.exitCode = 1;
    console.error(channel + ': ' + error.message);
  } finally {
    await browser.close();
  }
}
