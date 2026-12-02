import assert from 'node:assert/strict';
import test from 'node:test';

test('extension worker distinguishes failures while reading the BookFlip response', async (t) => {
  const sender = { id: 'test-extension', frameId: 0, url: 'https://www.vinted.pl/items/123' };
  let listener;
  globalThis.chrome = {
    runtime: {
      id: sender.id,
      onMessage: {
        addListener(callback) {
          listener = callback;
        },
      },
    },
  };
  t.after(() => delete globalThis.chrome);
  await import('../extension/background.js');
  const request = () =>
    new Promise((resolve) => {
      assert.equal(listener({ type: 'bookflip:offer', id: '123' }, sender, resolve), true);
    });

  await t.test('deadline expires after headers arrive', async (t) => {
    const controller = new AbortController();
    t.mock.method(AbortSignal, 'timeout', () => controller.signal);
    t.mock.method(globalThis, 'fetch', async (_url, { signal }) => {
      assert.equal(signal, controller.signal);
      return {
        ok: true,
        async json() {
          controller.abort(new DOMException('Deadline reached', 'TimeoutError'));
          throw new DOMException('Body aborted', 'AbortError');
        },
      };
    });
    assert.deepEqual(await request(), {
      ok: false,
      error: 'BookFlip nie odpowiedział w ciągu 10 s. Ponów próbę.',
    });
  });

  await t.test('complete body contains malformed JSON', async (t) => {
    t.mock.method(globalThis, 'fetch', async () => new Response('{'));
    assert.deepEqual(await request(), {
      ok: false,
      error: 'Nieczytelna odpowiedź BookFlip. Sprawdź wersję serwera.',
    });
  });

  await t.test('connection closes during body transfer', async (t) => {
    t.mock.method(globalThis, 'fetch', async () => ({
      ok: true,
      async json() {
        throw new TypeError('Connection closed');
      },
    }));
    assert.deepEqual(await request(), {
      ok: false,
      error: 'Brak połączenia. Uruchom lokalny BookFlip (127.0.0.1:4317).',
    });
  });
});
