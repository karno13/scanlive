import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { appStyleRules } from '../src/app-styles.mjs';

// Stage 1 of the 11.2026 review: Dziś takes the scan form's place; "Nowy skan" on Dziś opens it.
test('mobile bottom navigation reaches every BookFlip view', async () => {
  const html = await readFile(new URL('../app/index.html', import.meta.url), 'utf8');
  const app = await readFile(new URL('../app/app.js', import.meta.url), 'utf8');
  const nav = html.match(/<nav class="mobile-bottom-nav"[\s\S]*?<\/nav>/)?.[0];
  assert.ok(nav);
  // Stage 2: one "Kolejka" entry; sets are a tab inside it.
  // Five places (2026-11-21): Dziś, Okazje, Łowca, Kolejka and "Więcej", which opens Książki, Skan
  // and Ustawienia; Oferty and Frazy are tabs of Książki and Skan.
  for (const view of ['today', 'deals', 'hunter', 'queue'])
    assert.match(nav, new RegExp('data-view="' + view + '"'));
  // Tryb „Mój” (2026-11-28): „Moje serie” sits on the bar too; each mode shows at most five places.
  assert.equal(nav.match(/<button/g).length, 6);
  assert.match(nav, /data-view="mine" type="button" hidden/);
  assert.match(nav, /data-more[^>]*aria-controls="mobileMore"/);
  const more = html.match(/<div class="mobile-more" id="mobileMore"[\s\S]*?<\/div>/)?.[0];
  assert.ok(more);
  for (const view of ['catalog', 'scanner', 'settings'])
    assert.match(more, new RegExp('data-view="' + view + '"'));
  assert.match(html, /id="todayScan">Nowy skan</);
  assert.match(nav, /class="mobile-nav-item active" data-view="today"/);
  assert.match(app, /\.nav-item, \.mobile-nav-item/);
  assert.match(nav, /aria-label="Nawigacja mobilna"/);
  assert.doesNotMatch(nav, /data-view="(?:review|sets)"/);
  assert.match(app, /if \(name === 'settings'\)/);
});
// Layout and visible focus are checked in the browser (scripts/browser-smoke.mjs); the safe area of
// a notched phone cannot be emulated there, so this rule is checked on the parsed stylesheets.
test('mobile navigation keeps clear of the safe area at the bottom of the screen', async () => {
  const rules = await appStyleRules();
  assert.ok(
    rules.some(
      (rule) =>
        rule.selectors.some((selector) => /\.mobile-bottom-nav$/.test(selector)) &&
        rule.declarations.some(({ value }) => value.includes('env(safe-area-inset-bottom')),
    ),
  );
});
