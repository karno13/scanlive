/* global chrome, document */
import { TOKEN_KEY, tokenShape } from './shared.mjs';

// Writes the pairing token to chrome.storage.local; only background.js ever reads it back. The page
// asks the worker whether a token is stored, so the token itself is never shown again.
const input = document.getElementById('token');
const status = document.getElementById('status');

async function refresh() {
  try {
    const answer = await chrome.runtime.sendMessage({ type: 'bookflip:paired' });
    status.textContent = answer?.paired
      ? 'Wtyczka jest sparowana (token zapisany).'
      : 'Wtyczka nie jest sparowana.';
  } catch {
    status.textContent = 'Nie udało się sprawdzić stanu parowania.';
  }
}

document.getElementById('form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const token = input.value.trim();
  if (!tokenShape(token)) {
    status.textContent = 'To nie wygląda na token z „npm run extension-token”.';
    return;
  }
  await chrome.storage.local.set({ [TOKEN_KEY]: token });
  input.value = '';
  await refresh();
});
document.getElementById('clear').addEventListener('click', async () => {
  await chrome.storage.local.remove(TOKEN_KEY);
  input.value = '';
  await refresh();
});
refresh();
