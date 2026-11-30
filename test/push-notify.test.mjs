import assert from 'node:assert/strict';
import test from 'node:test';

import {
  MAX_FAILURES,
  dealMessage,
  pushDeals,
  pushStatus,
  pushTest,
  removePushSubscription,
  savePushSubscription,
  vapidKeys,
  VAPID_SUBJECT,
  DEALS_URL,
  MAX_PAYLOAD_BYTES,
  sourceDomains,
} from '../src/push-notify.mjs';
import { encryptPayload } from '../src/web-push.mjs';
import { dealFromSearch } from '../app/views/deals.js';
import { createLocalAppServer } from '../src/local-app.mjs';
import { viewFromSearch } from '../app/core/view-history.js';
import { SqliteCatalogRepository } from '../src/sqlite-catalog-repository.mjs';

const KEYS = {
  p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
};
const PHONE = { endpoint: 'https://fcm.googleapis.com/fcm/send/phone-1', keys: KEYS };
const ON = { BOOKFLIP_PUSH: '1' };

test('the VAPID key is made once and kept; the subject never carries an e-mail', () => {
  const repository = new SqliteCatalogRepository(':memory:');
  try {
    const first = vapidKeys(repository);
    assert.deepEqual(vapidKeys(repository), first);
    assert.equal(pushStatus(repository).publicKey.length, 87);
    assert.equal(VAPID_SUBJECT, 'https://bookflip.invalid', 'no e-mail, no Tailscale name');
    // A tap on the notification opens „Okazje”.
    assert.equal(viewFromSearch(new URL(DEALS_URL, 'https://x').search), 'deals');
  } finally {
    repository.close();
  }
});

test('a subscription is kept once per endpoint; unknown services and bad keys are refused', () => {
  const repository = new SqliteCatalogRepository(':memory:');
  try {
    assert.equal(savePushSubscription(repository, PHONE).subscriptions, 1);
    assert.equal(savePushSubscription(repository, PHONE).subscriptions, 1);
    assert.throws(
      () => savePushSubscription(repository, { ...PHONE, endpoint: 'https://evil.example/x' }),
      /UNKNOWN_PUSH_SERVICE/,
    );
    assert.throws(
      () => savePushSubscription(repository, { ...PHONE, keys: { p256dh: 'x', auth: KEYS.auth } }),
      /INVALID_PUSH_KEYS/,
    );
    assert.equal(removePushSubscription(repository, { endpoint: PHONE.endpoint }).subscriptions, 0);
  } finally {
    repository.close();
  }
});

test('one notification per batch of deals: the biggest saving named, the rest counted', () => {
  const deal = (offerId, saving, extra = {}) => ({
    offerId,
    title: 'oferta',
    workTitle: 'Mort',
    source: 'Vinted',
    price: 1500,
    worth: 1500 + saving,
    saving,
    ...extra,
  });
  const one = dealMessage([
    deal('a', 2000, {
      url: 'https://www.vinted.pl/items/1-mort',
      image: '/api/image?u=https%3A%2F%2Fimages.vinted.net%2Fa.jpg',
    }),
  ]);
  assert.deepEqual(one, {
    title: 'Okazja: Mort',
    body: 'za 15 zł · warta ~35 zł (−57%) · Vinted',
    url: '/?view=deals&deal=a',
    tag: 'bookflip-deal-a',
    actions: [
      { action: 'open', title: 'Otwórz ogłoszenie' },
      { action: 'deals', title: 'Pokaż w Okazjach' },
    ],
    icon: '/api/image?u=https%3A%2F%2Fimages.vinted.net%2Fa.jpg&thumb=1',
    offerUrl: 'https://www.vinted.pl/items/1-mort',
  });
  // The tap opens „Okazje” at the card, which the page reads back.
  assert.equal(dealFromSearch(new URL(one.url, 'https://x').search), 'a');
  assert.equal(viewFromSearch(new URL(one.url, 'https://x').search), 'deals');
  assert.equal(dealFromSearch('?view=deals'), null);

  const many = dealMessage([
    deal('a', 500),
    deal('b', 3000, { workTitle: 'Legion', url: 'https://www.vinted.pl/items/2' }),
    deal('c', 900),
  ]);
  assert.equal(many.title, '3 nowe okazje');
  assert.equal(many.body, 'Legion — 15 zł (−67%)\nMort — 15 zł (−38%)\nMort — 15 zł (−25%)');
  assert.equal(many.url, DEALS_URL, 'a summary opens the list');
  assert.equal(many.tag, 'bookflip-deals-b');
  assert.equal(many.actions[0].title, 'Otwórz najlepszą');
  assert.equal(many.offerUrl, 'https://www.vinted.pl/items/2');
  const six = dealMessage(Array.from({ length: 6 }, (_, i) => deal('d' + i, 100 + i)));
  assert.equal(six.body.split('\n').length, 5);
  assert.match(six.body, /i 2 więcej$/);
});

test('the notification never carries an unsafe listing address or an image from outside the app', () => {
  const base = {
    offerId: 'a',
    title: 't',
    source: 'Vinted',
    price: 1000,
    worth: 2000,
    saving: 1000,
  };
  for (const url of [
    'http://x.pl/a',
    'javascript:alert(1)',
    'https://u:p@x.pl/a',
    'https://x.pl:8080/a',
    '',
    undefined,
  ]) {
    const message = dealMessage([{ ...base, url, image: 'https://images.vinted.net/a.jpg' }]);
    assert.equal('offerUrl' in message, false, String(url));
    assert.deepEqual(message.actions, [{ action: 'deals', title: 'Pokaż w Okazjach' }]);
    assert.equal('icon' in message, false, "only the app's own /api/image address is an icon");
  }
});

test('long titles are cut and the payload always fits one Web Push record', () => {
  const longTitle = 'Bardzo długi tytuł książki '.repeat(40);
  const long = (id, extra = {}) => ({
    offerId: id,
    title: longTitle,
    source: 'Vinted',
    price: 1000,
    worth: 5000,
    saving: 4000,
    url: 'https://www.vinted.pl/items/' + 'x'.repeat(5000),
    image: '/api/image?u=' + 'y'.repeat(5000),
    ...extra,
  });
  const single = dealMessage([long('a')]);
  assert.ok(single.title.length <= 70 && single.title.endsWith('…'));
  assert.ok(Buffer.byteLength(JSON.stringify(single)) <= MAX_PAYLOAD_BYTES);
  assert.equal('icon' in single, false, 'an oversized cover is dropped first');
  assert.equal('offerUrl' in single, false);
  const group = dealMessage(
    Array.from({ length: 30 }, (_, i) => long('b' + i, { saving: 100 + i })),
  );
  assert.ok(Buffer.byteLength(JSON.stringify(group)) <= MAX_PAYLOAD_BYTES);
  assert.equal(group.title, '30 nowe okazje');
  const huge = dealMessage([long('c'.repeat(9000), { url: undefined, image: undefined })]);
  assert.ok(Buffer.byteLength(JSON.stringify(huge)) <= MAX_PAYLOAD_BYTES);
  // Encrypted for a phone it still fits (no PUSH_PAYLOAD_TOO_LONG).
  assert.ok(encryptPayload(KEYS, JSON.stringify(group)).length < 4200);
});

test('sending: success clears failures, a dropped subscription is deleted, errors count up to the limit', async () => {
  const repository = new SqliteCatalogRepository(':memory:');
  try {
    savePushSubscription(repository, PHONE);
    savePushSubscription(repository, { ...PHONE, endpoint: 'https://web.push.apple.com/phone-2' });
    savePushSubscription(repository, {
      ...PHONE,
      endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/phone-3',
    });
    const statuses = {
      'fcm.googleapis.com': 201,
      'web.push.apple.com': 410,
      'updates.push.services.mozilla.com': 503,
    };
    const posted = [];
    const fetcher = async (url, init) => {
      posted.push({ url, init });
      return { status: statuses[new URL(url).hostname] };
    };
    const deals = [
      {
        offerId: 'a',
        title: 't',
        workTitle: 'Mort',
        source: 'Vinted',
        price: 1000,
        worth: 3000,
        saving: 2000,
      },
    ];
    assert.deepEqual(await pushDeals(repository, deals, { fetcher, env: ON }), {
      sent: 1,
      failed: 1,
      removed: 1,
    });
    assert.equal(posted.length, 3);
    assert.ok(Buffer.isBuffer(posted[0].init.body));
    const rows = repository.database
      .prepare(
        'SELECT endpoint, failures, last_error, last_sent_at FROM push_subscriptions ORDER BY endpoint',
      )
      .all();
    assert.equal(rows.length, 2);
    assert.equal(rows[0].failures, 0);
    assert.ok(rows[0].last_sent_at);
    assert.equal(rows[1].failures, 1);
    assert.match(String(rows[1].last_error), /HTTP_503/);
    // A subscription failing MAX_FAILURES times in a row goes.
    repository.database
      .prepare('UPDATE push_subscriptions SET failures=? WHERE endpoint LIKE ?')
      .run(MAX_FAILURES - 1, '%mozilla%');
    assert.deepEqual(await pushTest(repository, { fetcher, env: ON }), {
      sent: 1,
      failed: 0,
      removed: 1,
    });
    // Nothing to send, or sending switched off: no request at all.
    posted.length = 0;
    assert.deepEqual(await pushDeals(repository, [], { fetcher, env: ON }), {
      sent: 0,
      failed: 0,
      removed: 0,
    });
    assert.deepEqual(await pushTest(repository, { fetcher, env: { BOOKFLIP_PUSH: '0' } }), {
      sent: 0,
      failed: 0,
      removed: 0,
    });
    assert.equal(posted.length, 0);
    // A network error never throws out of the sending.
    const report = await pushTest(repository, {
      fetcher: async () => {
        throw new TypeError('offline');
      },
      env: ON,
    });
    assert.deepEqual(report, { sent: 0, failed: 1, removed: 0 });
  } finally {
    repository.close();
  }
});

test('the push routes subscribe and unsubscribe over HTTP', async () => {
  const repository = new SqliteCatalogRepository(':memory:');
  const server = createLocalAppServer({ catalogProvider: () => ({ repository }) });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(null)));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const post = (path, body) =>
      fetch(base + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: base },
        body: JSON.stringify(body),
      });
    const status = await (await fetch(base + '/api/push')).json();
    assert.equal(status.subscriptions, 0);
    assert.equal(status.sending, false, 'tests run with BOOKFLIP_PUSH=0');
    assert.equal((await (await post('/api/push/subscribe', PHONE)).json()).subscriptions, 1);
    const refused = await post('/api/push/subscribe', {
      ...PHONE,
      endpoint: 'https://evil.example/x',
    });
    assert.equal(refused.status, 400);
    assert.equal((await (await post('/api/push/test', {})).json()).sent, 0);
    assert.equal(
      (await (await post('/api/push/unsubscribe', { endpoint: PHONE.endpoint })).json())
        .subscriptions,
      0,
    );
  } finally {
    await new Promise((resolve) => server.close(() => resolve(null)));
    repository.close();
  }
});

test('the listing action opens only addresses of the scanned sources (server and service worker agree)', async () => {
  const base = {
    offerId: 'a',
    title: 't',
    source: 'Vinted',
    price: 1000,
    worth: 2000,
    saving: 1000,
  };
  for (const url of [
    'https://evil.example/items/1',
    'https://vinted.pl.evil.example/x',
    'https://notvinted.pl/x',
  ]) {
    const message = dealMessage([{ ...base, url }]);
    assert.equal('offerUrl' in message, false, url);
    assert.deepEqual(message.actions, [{ action: 'deals', title: 'Pokaż w Okazjach' }]);
  }
  for (const url of [
    'https://www.vinted.pl/items/1',
    'https://vinted.pl/items/1',
    'https://sklep.insignis.pl/a',
  ])
    assert.equal(dealMessage([{ ...base, url }]).offerUrl, url);
  // The worker cannot import server modules: its constant list must equal the sources' hosts.
  const { readFile } = await import('node:fs/promises');
  const worker = await readFile(new URL('../app/sw.js', import.meta.url), 'utf8');
  const listed = JSON.parse(/const SOURCE_DOMAINS = (\[.*?\]);/s.exec(worker)[1]);
  assert.deepEqual([...listed].sort(), sourceDomains().sort());
});

test('titles are cut by characters, never through an emoji or a multi-byte letter', () => {
  const emoji = '📚'.repeat(80);
  const message = dealMessage([
    { offerId: 'a', title: emoji, source: 'Vinted', price: 1000, worth: 2000, saving: 1000 },
  ]);
  const title = message.title.replace('Okazja: ', '');
  assert.ok(
    !/[\ud800-\udfff]/.test(title.replace(/[\ud800-\udbff][\udc00-\udfff]/g, '')),
    'no lone surrogate',
  );
  assert.ok(Array.from(title).length <= 60 && title.endsWith('…'));
  const polish = dealMessage([
    {
      offerId: 'b',
      title: 'Żółć gęślą jaźń '.repeat(20),
      source: 'Vinted',
      price: 1000,
      worth: 2000,
      saving: 1000,
    },
  ]);
  assert.ok(polish.title.endsWith('…') && Array.from(polish.title).length <= 70);
});

test('a title keeps its letter „s” and its spacing: the clip trims white space, not the letter', () => {
  const deal = (title) => ({
    offerId: 'o',
    title,
    source: 'Vinted',
    price: 2000,
    worth: 4000,
    saving: 2000,
  });
  assert.equal(dealMessage([deal('Nemezis   Horus')]).title, 'Okazja: Nemezis Horus');
  // A long title cut on a word edge does not lose a final „s”.
  const long = dealMessage([
    deal('Ksiegi Krwi tomy wszystkie razem jako zestaw kolekcjonerski dla fanów horroru Barkers'),
  ]).title;
  assert.match(long, /…$/);
  assert.doesNotMatch(long, / {2}/);
  assert.ok(!/ …$/.test(long));
});
