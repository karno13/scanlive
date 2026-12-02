/* global chrome */
import { requestPath, summarizeHunter, summarizeOffer } from './shared.mjs';

const BASE = 'http://127.0.0.1:4317';

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || sender.frameId !== 0) return false;
  const path = requestPath(message, sender.url);
  if (!path) {
    respond({ ok: false, error: 'Nieprawidłowe dane ogłoszenia lub ISBN.' });
    return false;
  }
  (async () => {
    const signal = AbortSignal.timeout(10000);
    try {
      const response = await fetch(BASE + path, {
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
        signal,
      });
      if (response.status === 404 && message.type === 'bookflip:offer')
        return respond({ ok: true, missing: true });
      if (response.status === 403)
        return respond({
          ok: false,
          error: 'BookFlip odrzucił dostęp. Sprawdź instrukcję parowania.',
        });
      if (!response.ok) return respond({ ok: false, error: 'BookFlip: HTTP ' + response.status });
      let data;
      try {
        data = await response.json();
      } catch (error) {
        if (signal.aborted || error.name !== 'SyntaxError') throw error;
        return respond({
          ok: false,
          error: 'Nieczytelna odpowiedź BookFlip. Sprawdź wersję serwera.',
        });
      }
      respond({
        ok: true,
        data: ['bookflip:cards', 'bookflip:identify', 'bookflip:wardrobe'].includes(message.type)
          ? data
          : message.type === 'bookflip:offer'
            ? summarizeOffer(data)
            : summarizeHunter(data),
      });
    } catch (error) {
      respond({
        ok: false,
        error:
          signal.aborted || error.name === 'TimeoutError'
            ? 'BookFlip nie odpowiedział w ciągu 10 s. Ponów próbę.'
            : 'Brak połączenia. Uruchom lokalny BookFlip (127.0.0.1:4317).',
      });
    }
  })();
  return true;
});
