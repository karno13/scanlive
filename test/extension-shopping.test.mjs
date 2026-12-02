import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { createProductionCatalog } from '../src/catalog-production.mjs';
import { addCopy, createCollection, linkWork, updateVolume } from '../src/collector.mjs';
import { collectionCards, collectionContext } from '../src/extension-collection.mjs';
import { extensionShopping } from '../src/extension-shopping.mjs';
import { createLocalAppServer } from '../src/local-app.mjs';
import { validateBookflipRequest } from '../src/tailscale-access.mjs';
import { badgeFor, requestPath, searchPhrase, vintedSearchUrl } from '../extension/shared.mjs';

const AT = Date.parse('2026-11-30T12:00:00Z');
const load = (...names) => {
  const scope = {};
  for (const name of names)
    runInNewContext(readFileSync(new URL('../extension/' + name, import.meta.url), 'utf8'), scope);
  return scope;
};

/** Three books; collection "Dysk" has 4 volumes, "Mały cykl" has 2 (Mort is a volume of both). */
function fixture() {
  const catalog = createProductionCatalog({ databasePath: ':memory:' });
  const repository = catalog.repository;
  const isbns = { mort: '9788373196032', eryk: '9788373197107', omni: '9788324056309' };
  const offers = [];
  for (const [id, title] of [
    ['mort', 'Mort'],
    ['eryk', 'Eryk'],
    ['omni', 'Omnibus'],
  ]) {
    repository.createWork({ id, title, authors: ['Pratchett, Terry'] });
    const edition = repository.createEditionForISBN({
      workId: id,
      isbn: isbns[id],
      title,
      publisher: 'Prószyński',
    });
    const offerId = 'Vinted:' + (100 + offers.length);
    repository.upsertOffer({
      id: offerId,
      source: 'Vinted',
      normalizedUrl: `https://www.vinted.pl/items/${offerId.slice(7)}-x`,
      originalTitle: title,
      currentPrice: 1500,
      currency: 'PLN',
      conditionClass: 'good',
      availability: 'available',
      lastSeenAt: new Date(AT).toISOString(),
    });
    repository.assignOfferToEdition(offerId, edition.id, {
      id: 'match-' + offerId,
      method: 'manual',
      status: 'active',
    });
    offers.push({ id, offerId, editionId: edition.id });
  }
  const volumeOf = (collectionId, number) =>
    repository.database
      .prepare('SELECT id FROM collector_volumes WHERE series_id=? AND number=?')
      .get(collectionId, number).id;
  const dysk = createCollection(repository, {
    name: 'Dysk',
    text: '1. Kolor magii\n2. Blask\n3. Mort\n4. Eryk',
  });
  const maly = createCollection(repository, { name: 'Mały cykl', text: '1. Mort bis\n2. Inny' });
  linkWork(repository, volumeOf(dysk.id, 3), { workId: 'mort' });
  linkWork(repository, volumeOf(dysk.id, 4), { workId: 'eryk' });
  linkWork(repository, volumeOf(maly.id, 1), { workId: 'mort' });
  return { catalog, repository, dysk, maly, volumeOf, offers };
}

test('the shopping list: closest to complete first, a shared book once, limit and offer in price', () => {
  const { catalog, repository, dysk, maly, volumeOf } = fixture();
  try {
    updateVolume(repository, volumeOf(dysk.id, 4), { maxPrice: 2000 });
    const list = extensionShopping(repository, { at: AT });
    // "Mały cykl" misses 2, "Dysk" 4: its rows come first; Mort (in both) is listed once.
    assert.equal(list.items[0].collection, 'Mały cykl');
    assert.equal(list.items.filter((item) => item.title.startsWith('Mort')).length, 1);
    assert.equal(list.total, list.items.length);
    const eryk = list.items.find((item) => item.title === 'Eryk');
    assert.deepEqual([eryk.maxPrice, eryk.offerPrice, eryk.inPrice], [2000, 1500, true]);
    assert.equal(eryk.author, 'Pratchett, Terry');
    assert.equal(list.inPrice, 1);
    // A book the owner already has in one collection is not wanted in the other.
    addCopy(repository, volumeOf(maly.id, 1), { status: 'owned', condition: 'good' });
    const after = extensionShopping(repository, { at: AT });
    assert.equal(
      after.items.some((item) => item.title.startsWith('Mort')),
      false,
    );
    assert.equal(extensionShopping(repository, { at: AT, limit: 1 }).items.length, 1);
  } finally {
    catalog.close?.();
  }
});

test('the shopping list links the offer; a cheaper foreign-language offer is no „w Twojej cenie”', () => {
  const { catalog, repository, dysk, volumeOf } = fixture();
  try {
    updateVolume(repository, volumeOf(dysk.id, 4), { maxPrice: 2000 });
    const eryk = () =>
      extensionShopping(repository, { at: AT }).items.find((i) => i.title === 'Eryk');
    assert.equal(eryk().offerUrl, 'https://www.vinted.pl/items/101-x');
    assert.equal(eryk().offerSource, 'Vinted');
    repository.database.prepare("UPDATE editions SET language='en' WHERE work_id='eryk'").run();
    assert.equal(eryk().offerPrice, null);
    assert.equal(eryk().inPrice, false);
  } finally {
    catalog.close?.();
  }
});

test('the shopping list carries offer ids and a separate list of every in-price offer', () => {
  const { catalog, repository, dysk, volumeOf, offers } = fixture();
  try {
    updateVolume(repository, volumeOf(dysk.id, 4), { maxPrice: 2000 });
    updateVolume(repository, volumeOf(dysk.id, 3), { maxPrice: 1000 });
    const list = extensionShopping(repository, { at: AT, limit: 1 });
    assert.equal(list.items.length, 1, 'the visible rows are limited');
    const eryk = offers.find((o) => o.id === 'eryk').offerId;
    assert.deepEqual(
      list.deals.map((d) => [d.offerId, d.title, d.price, d.url]),
      [[eryk, 'Eryk', 1500, 'https://www.vinted.pl/items/101-x']],
      'only offers in the owner’s price, not limited to the visible rows',
    );
    const all = extensionShopping(repository, { at: AT });
    assert.ok(all.items.every((item) => typeof item.offerId === 'string' || item.offerId === null));
    assert.equal(all.items.find((item) => item.title === 'Eryk').offerId, eryk);
  } finally {
    catalog.close?.();
  }
});

test('GET /api/extension/shopping reads only and is open to the paired extension', async () => {
  const { catalog, repository } = fixture();
  const server = createLocalAppServer({ catalogProvider: () => catalog });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const count = () =>
      repository.database.prepare('SELECT count(*) AS n FROM collector_volumes').get().n;
    const before = count();
    const response = await fetch(
      `http://127.0.0.1:${server.address().port}/api/extension/shopping`,
    );
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.ok(Array.isArray(body.items) && Number.isInteger(body.total));
    assert.equal(count(), before);
    const request = (url) => ({
      method: 'GET',
      url,
      headers: {
        host: '127.0.0.1:4317',
        origin: 'chrome-extension://cgdopfjjkbcgiaekpmgediafpakiplaf',
      },
      socket: { localPort: 4317, remoteAddress: '127.0.0.1' },
    });
    assert.equal(validateBookflipRequest(request('/api/extension/shopping')), null);
    assert.equal(
      validateBookflipRequest(request('/api/extension/shoppingx')).error,
      'INVALID_ORIGIN',
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
    catalog.close?.();
  }
});

test('a card carries „Kupuję do” only for a missing book; a foreign edition is no missing volume', () => {
  const { catalog, repository, dysk, volumeOf, offers } = fixture();
  try {
    updateVolume(repository, volumeOf(dysk.id, 4), { maxPrice: 2000 });
    const eryk = offers.find((o) => o.id === 'eryk').offerId;
    const mort = offers.find((o) => o.id === 'mort').offerId;
    const cards = collectionCards(repository, [eryk, mort]);
    assert.deepEqual(cards.get(eryk), { state: 'missing', maxPrice: 2000 });
    assert.deepEqual(cards.get(mort), { state: 'missing', maxPrice: null });
    repository.database.prepare("UPDATE editions SET language='en' WHERE work_id='eryk'").run();
    assert.equal(collectionCards(repository, [eryk]).size, 0, 'no badge for an English edition');
    const context = collectionContext(
      repository,
      { id: eryk.slice(7), title: 'Eryk', isbnText: '' },
      AT,
    );
    assert.equal(context.foreign, 'en');
    assert.equal(context.volumes[0].maxPrice, null);
    const { lines } = load('collection.js').bookflipCollection;
    const text = lines(context, 1500).map((line) => line.text);
    assert.match(text[0], /^Inne wydanie \(język: en\) — tom 4 z «Dysk»\.$/);
    assert.equal(
      text.some((line) => /Brakuje|limit/.test(line)),
      false,
    );
  } finally {
    catalog.close?.();
  }
});

test('an omnibus with some of its volumes owned is „partial”, never „owned”', () => {
  const { catalog, repository, dysk, volumeOf, offers } = fixture();
  try {
    linkWork(repository, volumeOf(dysk.id, 1), { workId: 'omni' });
    // linkWork moves a book between volumes; an automatic match may fill several, so insert directly.
    repository.database
      .prepare(
        "INSERT INTO collector_volume_works(volume_id, work_id, match_by, created_at) VALUES (?, 'omni', 'isbn', ?)",
      )
      .run(volumeOf(dysk.id, 2), new Date(AT).toISOString());
    addCopy(repository, volumeOf(dysk.id, 1), { status: 'owned', condition: 'good' });
    const omni = offers.find((o) => o.id === 'omni').offerId;
    assert.equal(collectionCards(repository, [omni]).get(omni).state, 'partial');
    assert.equal(load('collection.js').bookflipCollection.badge('partial'), 'masz część tomów');
  } finally {
    catalog.close?.();
  }
});

test('search link: title plus the author surname, no ISBN, encoded; only the popup may ask', () => {
  assert.equal(searchPhrase('Mort', 'Pratchett, Terry'), 'Mort Pratchett');
  assert.equal(searchPhrase('Terry Pratchett: Mort', 'Terry Pratchett'), 'Terry Pratchett: Mort');
  assert.equal(searchPhrase('...Eryk', null), 'Eryk');
  assert.equal(searchPhrase('', 'X'), '');
  // Regression (0.6.0): a lost backslash turned every „s” into a space.
  assert.equal(
    searchPhrase('Ostatnie życzenie', 'Sapkowski, Andrzej'),
    'Ostatnie życzenie Sapkowski',
  );
  assert.equal(searchPhrase('Sen nocy', 'Andrzej Sapkowski'), 'Sen nocy Sapkowski');
  assert.equal(searchPhrase('  Sen   nocy  ', 'Andrzej Sapkowski'), 'Sen nocy Sapkowski');
  assert.equal(searchPhrase('…Sen nocy', null), 'Sen nocy');
  const url = new URL(vintedSearchUrl('Żółty miecz & co', 'Kowalski, Jan'));
  assert.equal(url.origin + url.pathname, 'https://www.vinted.pl/catalog');
  assert.equal(url.searchParams.get('search_text'), 'Żółty miecz & co Kowalski');
  assert.equal(vintedSearchUrl('', null), null);
  const popup = 'chrome-extension://cgdopfjjkbcgiaekpmgediafpakiplaf/popup.html';
  assert.equal(requestPath({ type: 'bookflip:shopping' }, popup), '/api/extension/shopping');
  assert.equal(requestPath({ type: 'bookflip:shopping' }, 'https://www.vinted.pl/catalog'), null);
  assert.equal(requestPath({ type: 'bookflip:shopping' }, undefined), null);
  assert.deepEqual(badgeFor({ inPrice: 3 }), { text: '3' });
  assert.deepEqual(badgeFor({ inPrice: 150 }), { text: '99+' });
  assert.deepEqual(badgeFor({ inPrice: 0 }), { text: '' });
  assert.deepEqual(badgeFor(null), { text: '' });
});

test('card state: deal needs a matching visible price, „w Twojej cenie” a visible price, ranking order', () => {
  const { bookflipCardState: state } = load('collection.js', 'card-state.js');
  const now = 1_000_000;
  const options = { now, ttl: 120000 };
  const item = { id: '1', status: 'deal', price: 1000, estimate: 3000 };
  const evaluate = (pagePrice, extra = {}) =>
    state.evaluate({ id: '1', pagePrice }, { item: { ...item, ...extra }, at: now }, options);
  assert.equal(evaluate(1000).state, 'deal');
  assert.equal(evaluate(2500).state, 'fair', 'the visible price is judged, not the stored one');
  assert.equal(evaluate(3500).state, 'expensive');
  assert.equal(evaluate(null).state, 'check', 'no visible price: not a deal');
  assert.equal(
    state.evaluate({ id: '1', pagePrice: 1000 }, { item, at: now - 10 * 86_400_000 }, options)
      .state,
    'deal',
    'no age criterion: old cached data with a visible price is still judged',
  );
  assert.equal(
    evaluate(900, { status: 'fair', price: 2800 }).state,
    'deal',
    'a stored price above the deal line, but the page shows less: a deal',
  );
  assert.equal(
    evaluate(900, { status: 'stale' }).state,
    'deal',
    'visible on Vinted: on sale even if the database saw it sold',
  );
  assert.equal(evaluate(900, { status: 'uncertain' }).state, 'uncertain');
  const gains = [
    [1000, 3000],
    [1000, 5000],
    [1000, 1500],
  ]
    .map(([price, estimate]) => state.rankRow(evaluate(price, { price, estimate }), () => true))
    .filter(Boolean)
    .map((row) => row.gain)
    .sort((a, b) => b - a);
  // 10 zł against a 15 zł valuation is not a deal by the visible price (under 10 zł difference).
  assert.deepEqual(gains, [4000, 2000]);
  // Missing volume at or under „Kupuję do”: the lead marker; a changed stored price repaints.
  const mine = { id: '2', status: 'fair', price: 1500, collection: 'missing', collectionMax: 2000 };
  const view = (pagePrice, extra = {}, filter) =>
    state.view(
      state.evaluate({ id: '2', pagePrice }, { item: { ...mine, ...extra }, at: now }, options),
      filter,
    );
  assert.match(view(1900).text, /^BF: ★ W Twojej cenie \(do 20,00 zł\)/);
  assert.equal(view(1900).bold, true);
  assert.doesNotMatch(view(2100).text, /W Twojej cenie/);
  assert.doesNotMatch(view(null).text, /W Twojej cenie/);
  assert.match(view(2100).text, /brakuje w kolekcji/);
  assert.notEqual(view(null).key, view(null, { price: 1600 }).key, 'a new stored price repaints');
  assert.notEqual(view(1900, { lastSeenAt: 'a' }).key, view(1900, { lastSeenAt: 'b' }).key);
  const outline = (mode) => view(1900, {}, { mode, active: true, meets: true }).outline;
  assert.notEqual(outline('missing'), 'none');
  assert.equal(outline('deal'), 'none');
});

test('a malformed BOOKFLIP_EXTENSION_ID warns once and pairs nothing; "off" is silent', () => {
  const previous = process.env.BOOKFLIP_EXTENSION_ID;
  const warn = console.warn;
  const logged = [];
  console.warn = (line) => logged.push(String(line));
  const request = {
    method: 'GET',
    url: '/api/extension/shopping',
    headers: {
      host: '127.0.0.1:4317',
      origin: 'chrome-extension://cgdopfjjkbcgiaekpmgediafpakiplaf',
    },
    socket: { localPort: 4317, remoteAddress: '127.0.0.1' },
  };
  try {
    process.env.BOOKFLIP_EXTENSION_ID = 'oops-not-an-id';
    assert.equal(validateBookflipRequest(request).error, 'INVALID_ORIGIN');
    validateBookflipRequest(request);
    assert.equal(logged.filter((line) => /32 litery/.test(line)).length, 1);
    process.env.BOOKFLIP_EXTENSION_ID = 'off';
    assert.equal(validateBookflipRequest(request).error, 'INVALID_ORIGIN');
    assert.equal(
      logged.filter((line) => /32 litery/.test(line)).length,
      1,
      '"off" is not a mistake',
    );
  } finally {
    console.warn = warn;
    if (previous == null) delete process.env.BOOKFLIP_EXTENSION_ID;
    else process.env.BOOKFLIP_EXTENSION_ID = previous;
  }
});

test('card frames: diamond, good and weak deals by the visible price; filters hide the frame', () => {
  const { bookflipCardState: state } = load('collection.js', 'card-state.js');
  const now = 1_000_000;
  const shown = (pagePrice, extra = {}, filter) =>
    state.view(
      state.evaluate(
        { id: '1', pagePrice },
        { item: { id: '1', status: 'deal', price: 1000, estimate: 3000, ...extra }, at: now },
        { now, ttl: 120000 },
      ),
      filter,
    );
  // 30 zł valuation, 8 zł on the page: 22 zł and more than half below it.
  const diamond = shown(800);
  assert.equal(diamond.frame, 'diamond');
  assert.match(diamond.text, /◆ Diamentowa okazja/);
  assert.equal(diamond.differenceText, '22,00 zł poniżej wyceny');
  // 20 zł on the page: 10 zł below, not half of the valuation — a good deal.
  const good = shown(2000);
  assert.equal(good.frame, 'deal');
  assert.match(good.text, /BF: Okazja/);
  assert.equal(good.differenceText, '10,00 zł poniżej wyceny');
  assert.equal(shown(2800).frame, 'weak', 'near the valuation');
  assert.equal(shown(3500).frame, 'weak', 'above the valuation');
  assert.equal(shown(null).frame, 'neutral', 'no visible price: no verdict');
  assert.equal(shown(null).differenceText, '');
  // A price filter the card does not pass takes the frame and the difference away.
  const filtered = shown(2000, {}, { mode: 'all', active: true, meets: false });
  assert.equal(filtered.frame, '');
  assert.equal(filtered.differenceText, '');
  assert.equal(shown(2800, {}, { mode: 'deal', active: true, meets: true }).frame, '');
  assert.notEqual(shown(800).key, shown(2000).key);
});

test('card pages include the home page feed; page type of the home page stays „inna”', () => {
  const { bookflipSelectors: sel } = load('selectors.js');
  assert.deepEqual(
    ['/', '/catalog', '/member/5-ala', '/favorites', '/items/12-x', '/help'].map(sel.cardPage),
    [true, true, true, true, false, false],
  );
  assert.equal(sel.pageType('/'), 'inna');
});
